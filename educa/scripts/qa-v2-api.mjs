import assert from 'node:assert/strict';
import http from 'node:http';
const base='http://127.0.0.1:8791';
const stamp=Date.now(), cid=`qa-v2-${stamp}`;
const student={id:`qa-v2-student-${stamp}`,email:`aluno-${stamp}@example.test`};
const teacher={id:`qa-v2-teacher-${stamp}`,email:`professor-${stamp}@example.test`};
const admin={id:'local_seedy',email:'seedy@sites.test'};
function api(u,body){
  const headers={Connection:'close'};
  if(u){headers['oai-authenticated-user-id']=u.id;headers['oai-authenticated-user-email']=u.email;}
  const payload=body?JSON.stringify(body):undefined;
  if(payload){headers['Content-Type']='application/json';headers['Content-Length']=Buffer.byteLength(payload);}
  return new Promise((resolve,reject)=>{
    const req=http.request(base+'/api/campus',{method:body?'POST':'GET',headers,agent:false},res=>{
      let raw='';res.setEncoding('utf8');res.on('data',chunk=>raw+=chunk);
      res.on('end',()=>{try{resolve({status:res.statusCode,data:JSON.parse(raw)});}catch(e){reject(e);}});
    });
    req.setTimeout(30000,()=>req.destroy(new Error('API timeout')));req.on('error',reject);req.end(payload);
  });
}
for(const [u,role] of [[student,'student'],[teacher,'teacher']]) assert.equal((await api(admin,{action:'member',member:{email:u.email,name:`QA ${role}`,role,active:1}})).status,200);
const course={id:cid,title:'Curso de teste de permissões V2',category:'Tecnologia',teacher:'Professor QA',description:'Teste local automatizado.',color:'blue',level:'Iniciante',published:true,
  lessons:[{id:cid+'-l',title:'Uma aula de teste',module:'01 · Teste',type:'text',minutes:10,content:'Conteúdo para teste local de permissões.',video:'',slides:[]}],
  assessments:[{id:cid+'-a',title:'Teste com limite',type:'Teste',minutes:1,passing:60,maxAttempts:1,timed:true,questions:[{id:'q',text:'Qual é a resposta correta?',options:['Correta','Incorreta'],correct:0,explanation:'A primeira alternativa está correta.'}]}]};
assert.equal((await api(teacher,{action:'saveCourse',course})).status,200);
assert.equal((await api(student,{action:'saveCourse',course})).status,403);
for(let i=0;i<2;i++) assert.equal((await api(student,{action:'enroll',courseId:cid})).status,200);
let campus=(await api(student)).data;
assert.equal(campus.enrollments.filter(e=>e.course_id===cid).length,1);
assert(!('correct' in campus.courses.find(c=>c.id===cid).assessments[0].questions[0]));
assert.equal((await api(student,{action:'task',task:{id:cid+'-task',title:'Planejamento privado',courseId:cid,dueDate:'2026-11-10',minutes:30}})).status,200);
await api(teacher,{action:'taskDone',id:cid+'-task',done:true});
assert.equal((await api(student)).data.tasks.find(t=>t.id===cid+'-task').done,0);
assert(!(await api(teacher)).data.tasks.some(t=>t.id===cid+'-task'));
assert.equal((await api(student,{action:'discussion',courseId:cid,content:'Uma dúvida sobre esta aula.'})).status,200);
const thread=(await api(student)).data.discussions.find(d=>d.course_id===cid);
assert.equal((await api(teacher,{action:'discussion',courseId:cid,parentId:thread.id,content:'Resposta do professor para a dúvida.'})).status,200);
assert.equal((await api(teacher,{action:'resolveDiscussion',courseId:cid,id:thread.id,resolved:true})).status,200);
assert.equal((await api(student)).data.discussions.find(d=>d.id===thread.id).resolved,1);
const start={action:'beginAssessment',courseId:cid,assessmentId:cid+'-a'};
const concurrent=await Promise.all([api(student,start),api(student,start)]);
const attempt=concurrent.find(r=>r.status===200)?.data;assert(attempt);
assert(concurrent.every(r=>r.status===409 || r.data.attemptId===attempt.attemptId));
assert.equal((await api(student,start)).data.attemptId,attempt.attemptId);
assert(attempt.deadline);assert(!('correct' in attempt.assessment.questions[0]));
const submit={action:'submit',courseId:cid,assessmentId:cid+'-a',attemptId:attempt.attemptId,answers:{q:0}};
assert.equal((await api(teacher,submit)).status,400);
assert.equal((await api(student,{...submit,answers:{}})).status,400);
console.log('Permissões, privacidade, matrícula e concorrência OK. Aguardando expiração do cronômetro…');
await new Promise(r=>setTimeout(r,Math.max(0,new Date(attempt.deadline).getTime()-Date.now()+1500)));
const expired=await api(student,submit);
assert.equal(expired.status,200);assert.equal(expired.data.expired,true);assert.equal(expired.data.score,0);
assert.equal((await api(student,start)).status,409);
assert.equal((await api(student,submit)).status,409);
assert.equal((await api(null,{action:'enroll',courseId:cid})).status,401);
console.log(JSON.stringify({ok:true,courseId:cid,checks:['role-permissions','idempotent-enrollment','hidden-answers','private-planner','task-ownership','discussions','teacher-resolution','concurrent-start','attempt-resumption','server-deadline','attempt-ownership','incomplete-rejected','expired-score-zero','attempt-limit','duplicate-rejected','anonymous-denied']},null,2));
