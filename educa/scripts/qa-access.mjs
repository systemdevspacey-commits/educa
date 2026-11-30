import assert from 'node:assert/strict';
import {randomBytes,scryptSync,randomUUID} from 'node:crypto';
import {writeFileSync,mkdirSync} from 'node:fs';
import pg from 'pg';
const pool=new pg.Pool({connectionString:process.env.DATABASE_URL});
const stamp=Date.now(),prefix=`qa-access-${stamp}`,password=randomBytes(18).toString('base64url')+'Aa1!';
const base='http://127.0.0.1:5174',checks=[];
const admin={email:`admin-${stamp}@qa.educa.test`,password,cookie:'',id:randomUUID()};
const teacher={email:`teacher-${stamp}@qa.educa.test`,password,cookie:''};
const student={email:`student-${stamp}@qa.educa.test`,password,cookie:''};
async function request(client,path='/api/campus',body,extra={}){
 const r=await fetch(base+path,{method:body?'POST':'GET',redirect:'manual',headers:{...(body?{'Content-Type':'application/json'}:{}),...(client?.cookie?{Cookie:client.cookie}:{}),...extra},body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(45000)});
 if(client)for(const c of r.headers.getSetCookie()){if(c.startsWith('educa_session='))client.cookie=c.split(';')[0];}
 const text=await r.text();let data;try{data=JSON.parse(text);}catch{data=text;}
 return {status:r.status,data,headers:r.headers};
}
async function manage(client,body){return request(client,'/api/manage',body);}
async function login(client){const r=await request(client,'/api/auth',{action:'login',email:client.email,password:client.password});assert.equal(r.status,200,JSON.stringify(r.data));return r;}
async function invite(client,role,extra={}){const r=await manage(client,{action:'createInvite',label:`QA ${stamp} ${role}`,role,days:7,maxUses:1,email:'',...extra});assert.equal(r.status,200,JSON.stringify(r.data));return r.data;}
async function register(client,code,extra={}){return request(client,'/api/auth',{action:'register',name:`QA ${stamp} ${client.email.split('@')[0]}`,email:client.email,password:client.password,code,...extra});}
try{
 const salt=randomBytes(16).toString('hex'),hash=`scrypt:${salt}:${scryptSync(password,salt,64).toString('hex')}`;
 await pool.query('INSERT INTO members(email,user_id,name,role,password_hash,created_at) VALUES($1,$2,$3,\'admin\',$4,$5)',[admin.email,admin.id,`QA ${stamp} Administração`,hash,new Date().toISOString()]);
 assert.equal((await request(null,'/')).status,307);assert.equal((await request(null)).status,401);checks.push('login-before-campus');
 assert.equal((await request(null,'/api/campus',undefined,{'oai-authenticated-user-id':'local_seedy','oai-authenticated-user-email':'seedy@sites.test'})).status,401);checks.push('mock-auth-removed');
 assert.equal((await request(null,'/api/auth',{action:'login',email:admin.email,password:'incorrect-password'})).status,401);
 const auth=await login(admin);assert(auth.headers.getSetCookie().some(c=>/HttpOnly/i.test(c)&&/SameSite=lax/i.test(c)));checks.push('password-login-httpOnly-session');
 assert.equal((await request(admin,'/api/manage',{action:'createInvite'}, {Origin:'https://other.example'})).status,403);checks.push('cross-origin-blocked');
 const ti=await invite(admin,'teacher');assert.equal((await register(teacher,ti.code)).status,200);
 const teacherData=(await request(teacher)).data;assert.equal(teacherData.user.role,'teacher');teacher.id=teacherData.user.id;checks.push('admin-invites-teacher');
 const ai=await invite(admin,'admin');const otherAdmin={email:`other-admin-${stamp}@qa.educa.test`,password,cookie:''};assert.equal((await register(otherAdmin,ai.code)).status,200);assert.equal((await request(otherAdmin)).data.user.role,'admin');checks.push('admin-invites-admin');
 const noInvite={email:`no-invite-${stamp}@qa.educa.test`,password,cookie:''};assert.equal((await register(noInvite,'INVALID-CODE')).status,400);checks.push('registration-requires-valid-code');
 assert.equal((await manage(teacher,{action:'createInvite',label:'QA admin abuse',role:'admin',days:7,maxUses:1})).status,403);
 assert.equal((await manage(teacher,{action:'createMember',name:'QA role abuse',email:`abuse-${stamp}@qa.educa.test`,role:'teacher',password,phone:'',bio:''})).status,403);checks.push('teacher-cannot-escalate-role');
 const course={id:prefix,title:`QA ${stamp} Curso de testes`,teacher:'Professor QA',category:'Tecnologia',description:'Teste automatizado do banco PostgreSQL.',color:'blue',level:'Iniciante',published:true,lessons:[{id:prefix+'-l',title:'Aula de teste',module:'Primeiro módulo',type:'text',minutes:10,content:'Conteúdo para teste de aula.',video:'',slides:[]}],assessments:[{id:prefix+'-a',title:'Avaliação de teste',type:'Teste',minutes:1,passing:60,timed:true,maxAttempts:1,questions:[{id:'q',text:'Qual resposta está correta?',options:['A correta','A incorreta'],correct:0,explanation:'A primeira.'}]}]};
 assert.equal((await request(teacher,'/api/campus',{action:'saveCourse',course})).status,200);
 const si=await invite(teacher,'student',{courseId:prefix});assert.equal((await register(student,si.code,{role:'admin'})).status,200);
 const sd=(await request(student)).data;student.id=sd.user.id;assert.equal(sd.user.role,'student');assert(sd.enrollments.some(e=>e.course_id===prefix));assert(!('correct' in sd.courses.find(c=>c.id===prefix).assessments[0].questions[0]));checks.push('teacher-invites-student-with-enrollment','role-from-invite-only','answers-hidden');
 const managed=(await manage(teacher)).data;assert(managed.members.some(m=>m.user_id===student.id));assert(!managed.members.some(m=>m.role!=='student'));assert(!JSON.stringify(managed).includes(hash));checks.push('teacher-sees-assigned-students');
 assert.equal((await manage(student)).status,403);assert.equal((await request(student,'/api/campus',{action:'saveCourse',course})).status,403);checks.push('student-management-denied');
 const exhausted={email:`exhausted-${stamp}@qa.educa.test`,password,cookie:''};assert.equal((await register(exhausted,si.code)).status,400);checks.push('invite-use-limit');
 const concurrent=await invite(teacher,'student');const racers=[1,2].map(n=>({email:`race${n}-${stamp}@qa.educa.test`,password,cookie:''}));const races=await Promise.all(racers.map(r=>register(r,concurrent.code)));assert.equal(races.filter(r=>r.status===200).length,1);checks.push('concurrent-invite-redemption');
 const expired=await invite(teacher,'student');await pool.query("UPDATE invitations SET expires_at=now()-interval '1 minute' WHERE id=$1",[expired.id]);assert.equal((await register(exhausted,expired.code)).status,400);checks.push('expired-invite-denied');
 const restricted=await invite(teacher,'student',{email:`intended-${stamp}@qa.educa.test`});assert.equal((await register(exhausted,restricted.code)).status,400);checks.push('invite-email-restriction');
 const revoked=await invite(teacher,'student');assert.equal((await manage(teacher,{action:'revokeInvite',id:revoked.id})).status,200);assert.equal((await register(exhausted,revoked.code)).status,400);checks.push('revoked-invite-denied');
 const outsiderInvite=await invite(admin,'student'),outsider={email:`outsider-${stamp}@qa.educa.test`,password,cookie:''};assert.equal((await register(outsider,outsiderInvite.code)).status,200);const outsiderId=(await request(outsider)).data.user.id;
 assert.equal((await manage(teacher,{action:'updateMember',id:outsiderId,name:'Not allowed',role:'student',active:1,phone:'',bio:''})).status,403);checks.push('teacher-cross-student-denied');
 const direct={email:`direct-${stamp}@qa.educa.test`,password,cookie:''};assert.equal((await manage(teacher,{action:'createMember',name:`QA ${stamp} Cadastro direto`,email:direct.email,role:'student',password,phone:'',bio:'',courseId:prefix})).status,200);assert.equal((await login(direct)).data.mustChangePassword,true);assert.equal((await request(direct)).status,403);
 const fresh=password+'New';assert.equal((await request(direct,'/api/auth',{action:'changePassword',currentPassword:password,password:fresh})).status,200);assert.equal((await request(direct)).status,200);checks.push('teacher-direct-registration','mandatory-first-password-change');
 assert.equal((await request(student,'/api/campus',{action:'progress',courseId:prefix,lessonId:prefix+'-l',completed:true})).status,200);assert.equal((await request(student,'/api/campus',{action:'note',courseId:prefix,lessonId:prefix+'-l',content:'Anotação privada QA'})).status,200);assert(!(await request(teacher)).data.notes.some(n=>n.content==='Anotação privada QA'));checks.push('learning-progress-private-notes');
 const begin={action:'beginAssessment',courseId:prefix,assessmentId:prefix+'-a'};const attempts=await Promise.all([request(student,'/api/campus',begin),request(student,'/api/campus',begin)]);assert.equal(attempts[0].status,200);assert.equal(attempts[0].data.attemptId,attempts[1].data.attemptId);checks.push('postgres-concurrent-exam-start');
 const attemptId=attempts[0].data.attemptId;await pool.query("UPDATE exam_attempts SET deadline=$1 WHERE id=$2",[new Date(Date.now()-1000).toISOString(),attemptId]);const submit={action:'submit',courseId:prefix,assessmentId:prefix+'-a',attemptId,answers:{q:0}};assert.equal((await request(student,'/api/campus',submit)).data.score,0);assert.equal((await request(student,'/api/campus',submit)).status,409);checks.push('server-exam-deadline','duplicate-exam-submit-denied');
 const form=new FormData();form.set('courseId',prefix);form.set('file',new File(['Material de estudo QA'],'qa.txt',{type:'text/plain'}));const upload=await fetch(base+'/api/files',{method:'POST',headers:{Cookie:teacher.cookie},body:form});assert.equal(upload.status,200);const asset=(await request(student)).data.assets.find(a=>a.course_id===prefix);assert(asset);const file=await fetch(base+'/api/files?id='+asset.id,{headers:{Cookie:student.cookie}});assert.equal(await file.text(),'Material de estudo QA');checks.push('postgres-attachment-upload-download');
 const reset=await manage(teacher,{action:'resetAccess',id:student.id});assert.equal(reset.status,200);const newPassword=password+'Reset';assert.equal((await request(null,'/api/auth',{action:'resetPassword',email:student.email,code:reset.data.code,password:newPassword})).status,200);assert.equal((await request(student)).status,401);student.password=newPassword;await login(student);assert.equal((await request(null,'/api/auth',{action:'resetPassword',email:student.email,code:reset.data.code,password:newPassword})).status,400);checks.push('password-reset-single-use-session-revocation');
 assert.equal((await manage(admin,{action:'updateMember',id:student.id,name:`QA ${stamp} Aluno`,role:'student',active:0,phone:'',bio:''})).status,200);assert.equal((await request(student)).status,401);assert.equal((await request(student,'/api/auth',{action:'login',email:student.email,password:student.password})).status,401);
 assert.equal((await manage(admin,{action:'updateMember',id:student.id,name:`QA ${stamp} Aluno`,role:'student',active:1,phone:'',bio:''})).status,200);await login(student);checks.push('suspension-invalidates-access');
 const oldCookie=student.cookie;await request(student,'/api/auth',{action:'logout'});assert.equal((await request({cookie:oldCookie})).status,401);checks.push('logout-revokes-session');
 assert((await manage(admin)).data.events.some(e=>e.action==='invite_created'));checks.push('administrative-audit');
 mkdirSync('.local',{recursive:true});writeFileSync('.local/qa-browser.json',JSON.stringify({stamp,prefix,admin:{email:admin.email,password:admin.password},teacher:{email:teacher.email,password:teacher.password},student:{email:student.email,password:student.password}}));
 console.log(JSON.stringify({ok:true,checks,count:checks.length},null,2));
}finally{await pool.end();}
