import pg from 'pg';
import {existsSync,unlinkSync} from 'node:fs';
import {createHash} from 'node:crypto';
const pool=new pg.Pool({connectionString:process.env.DATABASE_URL});const client=await pool.connect();
try{
 await client.query('BEGIN');
 const peopleRows=(await client.query("SELECT user_id,name,email FROM members WHERE email LIKE '%@qa.educa.test' AND name LIKE 'QA %'")).rows;
 const people=peopleRows.map(r=>r.user_id);
 const courses=(await client.query("SELECT id FROM courses WHERE id LIKE 'qa-access-%' AND data LIKE '%QA %'")).rows.map(r=>r.id);
 const inviteRows=(await client.query('SELECT id,label,code_hash FROM invitations WHERE created_by=ANY($1::text[])',[people])).rows;
 const invites=inviteRows.map(r=>r.id);
 await client.query('DELETE FROM invitation_uses WHERE user_id=ANY($1::text[]) OR invitation_id=ANY($2::text[])',[people,invites]);
 await client.query('DELETE FROM invitations WHERE id=ANY($1::text[])',[invites]);
 await client.query('DELETE FROM teacher_students WHERE teacher_id=ANY($1::text[]) OR student_id=ANY($1::text[])',[people]);
 await client.query('DELETE FROM password_resets WHERE user_id=ANY($1::text[])',[people]);
 for(const table of ['progress','submissions','enrollments','favorites','study_tasks','discussions','exam_attempts'])await client.query(`DELETE FROM ${table} WHERE user_id=ANY($1::text[]) OR course_id=ANY($2::text[])`,[people,courses]);
 await client.query('DELETE FROM notes WHERE user_id=ANY($1::text[])',[people]);
 for(const table of ['assets','lives'])await client.query(`DELETE FROM ${table} WHERE course_id=ANY($1::text[])`,[courses]);
 await client.query('DELETE FROM courses WHERE id=ANY($1::text[])',[courses]);
 await client.query('DELETE FROM audit_log WHERE actor_id=ANY($1::text[]) OR target=ANY($2::text[])',[people,[...peopleRows.flatMap(r=>[r.name,r.email]),...inviteRows.map(r=>r.label)]]);
 const stamps=[...new Set(peopleRows.map(r=>r.email.match(/-(\d{13})@qa\.educa\.test$/)?.[1]).filter(Boolean))];
 for(const stamp of stamps)await client.query("DELETE FROM audit_log WHERE actor_id IS NULL AND action='account_registered' AND target LIKE $1",[`QA ${stamp} %`]);
 const keys=[...peopleRows.flatMap(r=>['login:','register:','reset:'].map(prefix=>prefix+r.email)),...inviteRows.map(r=>'code:'+r.code_hash)].map(s=>createHash('sha256').update(s).digest('hex'));
 await client.query('DELETE FROM auth_limits WHERE key=ANY($1::text[])',[keys]);
 await client.query('DELETE FROM members WHERE user_id=ANY($1::text[])',[people]);
 await client.query('COMMIT');if(existsSync('.local/qa-browser.json'))unlinkSync('.local/qa-browser.json');
 console.log(`Removidos ${people.length} usuários e ${courses.length} cursos criados pelos testes. Convite inicial e dados reais preservados.`);
}catch(e){await client.query('ROLLBACK');throw e;}finally{client.release();await pool.end();}
