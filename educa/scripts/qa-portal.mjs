import assert from 'node:assert/strict';
import { randomBytes, randomUUID, scryptSync, createHash } from 'node:crypto';
import pg from 'pg';
import { runBrowser } from './qa-portal-browser.mjs';
const pool=new pg.Pool({connectionString:process.env.DATABASE_URL});
const base='http://127.0.0.1:5174',stamp=Date.now(),password=randomBytes(20).toString('base64url');
const admin={id:randomUUID(),email:`portal-admin-${stamp}@qa.educa.test`,password,cookie:''};
const teacher={email:`portal-teacher-${stamp}@qa.educa.test`,password,cookie:''};
const student={email:`portal-user-${stamp}@qa.educa.test`,password,cookie:''};
const ids=[admin.id],materials=[],checks=[];
function check(name){checks.push(name);console.log('OK: '+name);}
async function request(user,path,body,expected=200){
 const r=await fetch(base+path,{method:body?'POST':'GET',headers:{...(body?{'Content-Type':'application/json'}:{}),...(user?.cookie?{Cookie:user.cookie}:{}),Origin:base},body:body?JSON.stringify(body):undefined});
 if(user)for(const c of r.headers.getSetCookie())if(c.startsWith('educa_session='))user.cookie=c.split(';')[0];
 const data=await r.json();assert.equal(r.status,expected,JSON.stringify(data));return data;
}
async function login(user){return request(user,'/api/auth',{action:'login',email:user.email,password:user.password});}
function pdf(){
 const objs=['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 >>','<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 5 0 R >> >> /Contents 6 0 R >>','<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 5 0 R >> >> /Contents 7 0 R >>','<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'];
 for(let i=1;i<=2;i++){const s=`BT /F1 24 Tf 50 760 Td (EDUCA - PDF de teste - pagina ${i}) Tj ET`;objs.push(`<< /Length ${s.length} >>\nstream\n${s}\nendstream`);}
 let out='%PDF-1.4\n',offsets=[0];objs.forEach((s,i)=>{offsets.push(out.length);out+=`${i+1} 0 obj\n${s}\nendobj\n`;});const xref=out.length;out+=`xref\n0 ${objs.length+1}\n0000000000 65535 f \n`;for(const o of offsets.slice(1))out+=`${String(o).padStart(10,'0')} 00000 n \n`;out+=`trailer\n<< /Size ${objs.length+1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;return out;
}
async function upload(user,category,expected=200,content=pdf()){
 const f=new FormData();f.set('title',`QA ${stamp} ${category}`);f.set('description','Material temporário para validar a leitura e o retorno à página.');f.set('resource',category==='recursos'?'Espaço Oceano':'');f.set('category',category);f.set('file',new Blob([content],{type:'application/pdf'}),'teste.pdf');
 const r=await fetch(base+'/api/files',{method:'POST',headers:{Cookie:user.cookie,Origin:base},body:f});const d=await r.json();assert.equal(r.status,expected,JSON.stringify(d));if(d.id)materials.push(d.id);return d.id;
}
try {
 const salt=randomBytes(16).toString('hex'),hash=`scrypt:${salt}:${scryptSync(password,salt,64).toString('hex')}`;
 await pool.query("INSERT INTO members(email,user_id,name,role,password_hash,created_at) VALUES($1,$2,$3,'admin',$4,$5)",[admin.email,admin.id,`QA Portal ${stamp}`,hash,new Date().toISOString()]);
 await request(null,'/api/campus',undefined,401);await request(null,'/api/auth',{action:'register'},403);check('anonymous access and invitation registration blocked');
 await login(admin);await request(admin,'/api/manage',{action:'createInvite'},400);
 for(const [user,role] of [[teacher,'teacher'],[student,'student']]){
  const d=await request(admin,'/api/manage',{action:'createMember',name:`QA ${role} ${stamp}`,email:user.email,role,password});user.id=d.id;ids.push(d.id);
  assert.equal((await login(user)).mustChangePassword,true);await request(user,'/api/campus',undefined,403);
  await request(user,'/api/auth',{action:'changePassword',currentPassword:password,password:password+'New'});user.password=password+'New';
 }
 check('admin creates users; temporary password must be changed');
 await request(teacher,'/api/manage',undefined,403);await request(student,'/api/manage',{action:'createMember'},403);await request(teacher,'/api/manage',{action:'createMember'},403);check('only administrators can manage accounts');
 await upload(teacher,'apostila',403);await upload(admin,'apostila',400,'invalid pdf');
 let apostila;for(const category of ['referencial','recursos','atividades','apostila']){const id=await upload(admin,category);if(category==='apostila')apostila=id;}
 const file=await fetch(base+'/api/files?id='+apostila,{headers:{Cookie:teacher.cookie}});assert.equal(file.status,200);assert.equal(file.headers.get('content-type'),'application/pdf');assert.match(file.headers.get('content-disposition'),/^inline/);assert.equal(await file.text(),pdf());
 assert.equal((await fetch(base+'/api/files?id='+apostila)).status,401);check('PDF-only uploads, correct categories and authenticated inline delivery');
 await request(teacher,'/api/campus',{action:'savePosition',section:'apostila',materialId:apostila,page:2});
 await request(teacher,'/api/auth',{action:'logout'});await login(teacher);
 assert.deepEqual((await request(teacher,'/api/campus')).position,{section:'apostila',materialId:apostila,page:2});
 assert.equal((await request(student,'/api/campus')).position,null);
 await request(teacher,'/api/campus',{action:'savePosition',section:'apostila',materialId:apostila,page:1,visitedAt:'2000-01-01T00:00:00.000Z'});
 assert.equal((await request(teacher,'/api/campus')).position.page,2);
 await request(teacher,'/api/campus',{action:'savePosition',section:'atividades',materialId:apostila,page:2},404);
 await request(student,'/api/campus',{action:'savePosition',section:'forum',materialId:null,page:1},403);check('resume survives login, stays private and rejects stale or invalid positions');
 await request(teacher,'/api/campus',{action:'post',channel:'forum',content:'Discussão de teste'});
 const discussion=(await request(teacher,'/api/campus')).posts.find(p=>p.user_id===teacher.id&&p.channel==='forum');
 await request(admin,'/api/campus',{action:'post',channel:'forum',content:'Resposta de teste',parentId:discussion.id});
 await request(student,'/api/campus',{action:'post',channel:'forum',content:'Teste'},403);
 assert(!(await request(student,'/api/campus')).posts.some(p=>p.channel==='forum'));
 const shared=await upload(student,'mural');await request(student,'/api/campus',{action:'post',channel:'mural',content:'Compartilhamento de teste',materialId:shared});
 const post=(await request(teacher,'/api/campus')).posts.find(p=>p.user_id===student.id);
 await request(teacher,'/api/campus',{action:'deletePost',id:post.id},404);check('teacher forum, replies and shared mural respect permissions');
 for(const action of ['saveCourse','createTask','startAssessment','saveLive','issueCertificate'])await request(admin,'/api/campus',{action},400);check('removed features and legacy actions unavailable');
 if(process.argv.includes('--browser'))await runBrowser({admin,teacher,student,stamp,apostila,base});
 await request(admin,'/api/manage',{action:'updateMember',id:student.id,name:'QA Suspenso',role:'student',active:0});await request(student,'/api/campus',undefined,401);check('suspending an account revokes its sessions');
 console.log(JSON.stringify({ok:true,checks},null,2));
}finally{
 // Delete only fixtures from this run; preserve all real accounts and learning records.
 await pool.query('DELETE FROM portal_posts WHERE user_id=ANY($1::text[])',[ids]);
 await pool.query('DELETE FROM portal_materials WHERE owner=ANY($1::text[])',[ids]);
 await pool.query('DELETE FROM password_resets WHERE user_id=ANY($1::text[])',[ids]);
 await pool.query('DELETE FROM audit_log WHERE actor_id=ANY($1::text[])',[ids]);
 const hashes=[admin,teacher,student].flatMap(u=>['login:','reset:'].map(p=>createHash('sha256').update(p+u.email).digest('hex')));
 await pool.query('DELETE FROM auth_limits WHERE key=ANY($1::text[])',[hashes]);
 await pool.query('DELETE FROM members WHERE user_id=ANY($1::text[])',[ids]);await pool.end();
}
