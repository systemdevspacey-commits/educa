import assert from 'node:assert/strict';
import {randomBytes,randomUUID,scryptSync,createHash} from 'node:crypto';
import {writeFileSync} from 'node:fs';
import pg from 'pg';
import {PDFDocument} from 'pdf-lib';
import {DOMMatrix,ImageData,Path2D} from '@napi-rs/canvas';
import {runCertificateBrowser} from './qa-certificates-browser.mjs';
Object.assign(globalThis,{DOMMatrix,ImageData,Path2D});
const {getDocument}=await import('pdfjs-dist/legacy/build/pdf.mjs');
const base='http://127.0.0.1:5174',stamp=Date.now(),pool=new pg.Pool({connectionString:process.env.DATABASE_URL}),checks=[];
const members=['admin','teacher','teacher','student','student'].map((role,i)=>({role,id:randomUUID(),email:`cert-${stamp}-${i}@qa.educa.test`,password:randomBytes(18).toString('base64url'),cookie:''}));
const [admin,teacher,otherTeacher,student,otherStudent]=members;
async function request(user,path,body,expected=200){
 const r=await fetch(base+path,{method:body?'POST':'GET',headers:{Origin:base,...(user?{Cookie:user.cookie}:{}),...(body?{'Content-Type':'application/json'}:{})},body:body?JSON.stringify(body):undefined});
 if(user)for(const c of r.headers.getSetCookie())if(c.startsWith('educa_session='))user.cookie=c.split(';')[0];
 if(r.headers.get('content-type')?.includes('application/pdf')){assert.equal(r.status,expected);return Buffer.from(await r.arrayBuffer());}
 const data=await r.json();if(Array.isArray(expected))assert(expected.includes(r.status),JSON.stringify(data));else assert.equal(r.status,expected,JSON.stringify(data));return data;
}
const check=name=>{checks.push(name);console.log('OK: '+name);};
async function create(passingScore){const questions=[{id:randomUUID(),text:'Qual alternativa representa a resposta correta?',options:['Correta','Incorreta','Outra','Nenhuma'],correct:0},{id:randomUUID(),text:'Selecione a primeira alternativa.',options:['Correta','Incorreta','Outra','Nenhuma'],correct:0}];const result=await request(teacher,'/api/exams',{action:'create',title:`Formação QA ${stamp} ${passingScore??'conclusão'}`,description:'Prova temporária de teste',passingScore,questions});return {id:result.id,questions};}
try{
 for(const m of members){const salt=randomBytes(16).toString('hex');await pool.query('INSERT INTO members(email,user_id,name,role,password_hash,created_at) VALUES($1,$2,$3,$4,$5,$6)',[m.email,m.id,`QA ${m.role} ${stamp}`,m.role,`scrypt:${salt}:${scryptSync(m.password,salt,64).toString('hex')}`,new Date().toISOString()]);await request(m,'/api/auth',{action:'login',email:m.email,password:m.password});}
 await request(null,'/api/exams',undefined,401);await request(null,'/api/certificates',undefined,401);
 await request(student,'/api/exams',{action:'create'},403);
 const completion=await create(null),graded=await create(70);
 await request(otherTeacher,'/api/exams',{action:'setPublished',id:graded.id,published:false},404);
 assert(!(await request(otherTeacher,'/api/exams')).exams.some(e=>e.id===graded.id));
 const studentExams=await request(student,'/api/exams');assert(studentExams.exams.every(e=>e.questions.length===0));
 await request(student,'/api/certificates',{action:'request',examId:graded.id},403);check('exam authoring and request eligibility are enforced on the server');
 const [a,b]=await Promise.all([request(student,'/api/exams',{action:'begin',examId:graded.id}),request(student,'/api/exams',{action:'begin',examId:graded.id})]);assert.equal(a.attempt.id,b.attempt.id);assert(a.attempt.snapshot.questions.every(q=>!Object.hasOwn(q,'correct')));
 const answers=Object.fromEntries(graded.questions.map((q,i)=>[q.id,i]));
 await request(student,'/api/exams',{action:'saveAnswers',attemptId:a.attempt.id,answers});
 assert.deepEqual((await request(student,'/api/exams')).attempts[0].answers,answers);
 await request(otherStudent,'/api/exams',{action:'submit',attemptId:a.attempt.id,answers},404);
 await request(student,'/api/exams',{action:'submit',attemptId:a.attempt.id,answers:{}},400);
 await request(student,'/api/exams',{action:'submit',attemptId:a.attempt.id,answers:{...answers,bad:0}},400);
 const failed=await request(student,'/api/exams',{action:'submit',attemptId:a.attempt.id,answers});assert.equal(failed.score,50);assert.equal(failed.eligible,false);
 await request(student,'/api/certificates',{action:'request',examId:graded.id},403);
 const again=await request(student,'/api/exams',{action:'submit',attemptId:a.attempt.id,answers:Object.fromEntries(graded.questions.map(q=>[q.id,0]))});assert.equal(again.score,50);
 const retry=await request(student,'/api/exams',{action:'begin',examId:graded.id});
 const passed=await request(student,'/api/exams',{action:'submit',attemptId:retry.attempt.id,answers:Object.fromEntries(graded.questions.map(q=>[q.id,0]))});assert.equal(passed.eligible,true);check('drafts resume; incomplete submissions, tampering and insufficient grades cannot qualify');
 const completed=await request(student,'/api/exams',{action:'begin',examId:completion.id});const completeResult=await request(student,'/api/exams',{action:'submit',attemptId:completed.attempt.id,answers:Object.fromEntries(completion.questions.map(q=>[q.id,1]))});assert.equal(completeResult.score,0);assert.equal(completeResult.eligible,true);check('completion-only rule allows certificates independently of the score');
 const boundaryQuestions=[...graded.questions,{...graded.questions[0],id:randomUUID()}];
 const boundary=await request(teacher,'/api/exams',{action:'create',title:'Limite de nota QA',passingScore:67,questions:boundaryQuestions});
 const boundaryAttempt=await request(student,'/api/exams',{action:'begin',examId:boundary.id});
 const boundaryResult=await request(student,'/api/exams',{action:'submit',attemptId:boundaryAttempt.attempt.id,answers:Object.fromEntries(boundaryQuestions.map((q,i)=>[q.id,i===2?1:0]))});assert.equal(boundaryResult.score,66);assert.equal(boundaryResult.eligible,false);
 await Promise.all([request(student,'/api/certificates',{action:'request',examId:graded.id}),request(student,'/api/certificates',{action:'request',examId:graded.id})]);
 const requests=(await request(teacher,'/api/certificates')).requests.filter(r=>r.user_id===student.id);assert.equal(requests.length,1);const cert=requests[0];
 assert(!(await request(otherTeacher,'/api/certificates')).requests.some(r=>r.id===cert.id));assert(!(await request(otherStudent,'/api/certificates')).requests.some(r=>r.id===cert.id));
 const fill={requestId:cert.id,participantName:'Maria da Conceição Gonçalves',issueDate:'2027-03-24'};
 await request(student,'/api/certificates',{action:'issue',...fill},403);await request(otherTeacher,'/api/certificates',{action:'issue',...fill},404);
 await request(teacher,'/api/certificates',{action:'preview',...fill,issueDate:'2027-02-30'},400);
 const preview=await request(teacher,'/api/certificates',{action:'preview',...fill});assert(Buffer.isBuffer(preview));
 assert.equal((await request(student,'/api/certificates')).requests.find(r=>r.id===cert.id).issued_at,null);check('requests are unique and private; only the responsible teacher can preview or issue');
 const previewDoc=await PDFDocument.load(preview);assert.equal(previewDoc.getPageCount(),1);assert.equal(previewDoc.getForm().getFields().length,0);
 const pdfTask=getDocument({data:new Uint8Array(preview),standardFontDataUrl:process.cwd()+'/node_modules/pdfjs-dist/standard_fonts/'});const parsed=await pdfTask.promise;const page=await parsed.getPage(1);const text=(await page.getTextContent()).items.filter(i=>'str'in i);assert(text.some(t=>t.str===fill.participantName));assert(text.some(t=>t.str==='Rio das Ostras, 24 de março de 2027.'));assert(!text.some(t=>t.str==='Rio das Ostras, 19 de fevereiro de 2027.'));assert(text.some(t=>t.str.includes('15 a 19 de fevereiro de 2027')));await pdfTask.destroy();
 const longName='Maria da Conceição '.repeat(6).trim();const longPdf=await request(teacher,'/api/certificates',{action:'preview',...fill,participantName:longName});assert(Buffer.isBuffer(longPdf));
 const results=await Promise.all([request(teacher,'/api/certificates',{action:'issue',...fill},[200,409]),request(teacher,'/api/certificates',{action:'issue',...fill},[200,409])]);
 assert.equal(results.filter(r=>r.ok).length,1);
 const stored=(await request(student,'/api/certificates')).requests.find(r=>r.id===cert.id);assert(stored.issued_at);assert.equal(stored.participant_name,fill.participantName);assert.equal(stored.issue_date,fill.issueDate);
 const bytes=await request(student,'/api/certificates?id='+cert.id);assert(Buffer.isBuffer(bytes));writeFileSync('outputs/certificado-validado.pdf',bytes);
 await request(otherStudent,'/api/certificates?id='+cert.id,undefined,404);await request(otherTeacher,'/api/certificates?id='+cert.id,undefined,404);await request(null,'/api/certificates?id='+cert.id,undefined,401);
 const download=await fetch(base+'/api/certificates?id='+cert.id+'&download=1',{headers:{Cookie:student.cookie}});assert.match(download.headers.get('content-disposition'),/^attachment/);check('PDF preserves the template, fits names, replaces the issue date and remains private after issuance');
 if(process.argv.includes('--browser'))await runCertificateBrowser({teacher,student,base,stamp});
 console.log(JSON.stringify({ok:true,checks},null,2));
}finally{
 const ids=members.map(m=>m.id);
 await pool.query('DELETE FROM portal_certificate_requests WHERE user_id=ANY($1::text[]) OR exam_id IN (SELECT id FROM portal_exams WHERE owner=ANY($1::text[]))',[ids]);
 await pool.query('DELETE FROM portal_exam_attempts WHERE user_id=ANY($1::text[]) OR exam_id IN (SELECT id FROM portal_exams WHERE owner=ANY($1::text[]))',[ids]);
 await pool.query('DELETE FROM portal_exams WHERE owner=ANY($1::text[])',[ids]);await pool.query('DELETE FROM audit_log WHERE actor_id=ANY($1::text[])',[ids]);
 await pool.query('DELETE FROM auth_limits WHERE key=ANY($1::text[])',[members.map(m=>createHash('sha256').update('login:'+m.email).digest('hex'))]);await pool.query('DELETE FROM members WHERE user_id=ANY($1::text[])',[ids]);await pool.end();
}
