import pg from 'pg';
import {readFileSync,existsSync,readdirSync} from 'node:fs';
import {resolve} from 'node:path';
const pool=new pg.Pool({connectionString:process.env.DATABASE_URL});
const client=await pool.connect();
try{
 await client.query('BEGIN');
 await client.query("SELECT pg_advisory_xact_lock(hashtext('educa-schema'))");
 await client.query(readFileSync('db/migrations/001_postgresql.sql','utf8'));
 const imported=await client.query("SELECT 1 FROM schema_migrations WHERE name='legacy-local-import'");
 if(!imported.rowCount){
  const folder='.wrangler/state/v3/d1/miniflare-D1DatabaseObject';
  const files=existsSync(folder)?readdirSync(folder).filter(f=>f.endsWith('.sqlite')&&f!=='metadata.sqlite'):[];
  if(files.length===1){
   const {DatabaseSync}=await import('node:sqlite');const old=new DatabaseSync(resolve(folder,files[0]),{readOnly:true});
   for(const table of ['courses','progress','notes','submissions','lives','enrollments','favorites','study_tasks','discussions','exam_attempts']){
    const has=old.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(table);if(!has)continue;
    for(const row of old.prepare(`SELECT * FROM ${table}`).all()){
     if(String(row.id||row.user_id||'').startsWith('qa')||String(row.course_id||'').startsWith('qa'))continue;
     const cols=Object.keys(row);await client.query(`INSERT INTO ${table}(${cols.join(',')}) VALUES(${cols.map((_,i)=>'$'+(i+1)).join(',')}) ON CONFLICT DO NOTHING`,Object.values(row));
    }
   }
   // Old attachments remain in the original R2 directory. Import their bytes when present.
   const r2Root='.wrangler/state/v3/r2';
   const walk=p=>existsSync(p)?readdirSync(p,{withFileTypes:true}).flatMap(e=>e.isDirectory()?walk(resolve(p,e.name)):[resolve(p,e.name)]):[];
   const r2Files=walk(r2Root),r2Db=r2Files.filter(p=>p.endsWith('.sqlite'));
   for(const row of old.prepare('SELECT * FROM assets').all()){
    if(String(row.course_id).startsWith('qa'))continue;
    let bytes=null;
    for(const file of r2Db){try{const store=new DatabaseSync(file,{readOnly:true});const blob=store.prepare('SELECT blob_id FROM _mf_objects WHERE key=?').get(row.id);store.close();if(blob){const p=r2Files.find(p=>p.endsWith(String(blob.blob_id)));if(p)bytes=readFileSync(p);}}catch{}}
    if(bytes)await client.query('INSERT INTO assets(id,course_id,name,mime,size,content) VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT DO NOTHING',[row.id,row.course_id,row.name,row.mime,row.size,bytes]);
   }
   old.close();console.log('Conteúdo local anterior importado; banco original preservado.');
  }
  await client.query("INSERT INTO schema_migrations(name) VALUES('legacy-local-import')");
 }
 await client.query(readFileSync('db/migrations/002_portal.sql','utf8'));
 await client.query(readFileSync('db/migrations/003_certificates.sql','utf8'));
 await client.query('UPDATE invitations SET revoked=true WHERE revoked=false');
 const members=await client.query("SELECT 1 FROM members WHERE role='admin' AND active=1");
 if(!members.rowCount)console.log('Crie o primeiro administrador: node --env-file=.env.local scripts/create-admin.mjs');
 await client.query('COMMIT');console.log('PostgreSQL preparado.');
}catch(e){await client.query('ROLLBACK');throw e;}finally{client.release();await pool.end();}
