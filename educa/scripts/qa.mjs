import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
const base = "http://127.0.0.1:5174";
const out = path.resolve("outputs"); mkdirSync(out, {recursive:true});
const browser = spawn("C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe", ["--headless=new","--disable-gpu","--no-first-run","--no-default-browser-check","--remote-debugging-port=9237",`--user-data-dir=${path.join(out,"qa-browser")}`,"about:blank"], {windowsHide:true,stdio:"ignore"});
const sleep = ms => new Promise(r=>setTimeout(r,ms));
let ws; let counter=0; const waiting=new Map(); const errors=[];
async function cdp(method,params={}) {const id=++counter; return new Promise((resolve,reject)=>{const timeout=setTimeout(()=>{waiting.delete(id);reject(new Error(`CDP timeout: ${method}`));},25000); waiting.set(id,{resolve,reject,timeout}); ws.send(JSON.stringify({id,method,params}));});}
async function evaluate(expression) {const r=await cdp("Runtime.evaluate",{expression,returnByValue:true,awaitPromise:true}); if(r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails)); return r.result.value;}
async function until(expression,label) {for(let i=0;i<70;i++){if(await evaluate(`Boolean(${expression})`)) return; await sleep(300);} throw new Error(`Timed out: ${label}`);}
async function click(text,selector="button") {await evaluate(`(()=>{const el=[...document.querySelectorAll(${JSON.stringify(selector)})].find(e=>{const c=e.cloneNode(true);c.querySelectorAll('small,.nav-count').forEach(n=>n.remove());return c.textContent.trim()===${JSON.stringify(text)}});if(!el)throw new Error('Button missing: '+${JSON.stringify(text)});el.click();})()`);await sleep(250);}
async function screenshot(name,width=1440,height=1100) {await cdp("Emulation.setDeviceMetricsOverride",{width,height,deviceScaleFactor:1,mobile:width<760});await sleep(400);const image=await cdp("Page.captureScreenshot",{format:"png",captureBeyondViewport:false});writeFileSync(path.join(out,name),Buffer.from(image.data,"base64"));}
async function request(body){return evaluate(`fetch('/api/campus',${body ? JSON.stringify({method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)}) : "{}"}).then(async r=>({status:r.status,data:await r.json()}))`);}
try {
  let targets;for(let i=0;i<60;i++){try{targets=await (await fetch("http://127.0.0.1:9237/json")).json();if(targets.length)break;}catch{}await sleep(250);}
  assert(targets?.length,"Chrome debugging ready");ws=new WebSocket(targets[0].webSocketDebuggerUrl);await new Promise((r,j)=>{ws.onopen=r;ws.onerror=j;});
  ws.onmessage=e=>{const m=JSON.parse(e.data);if(m.id){const p=waiting.get(m.id);if(p){clearTimeout(p.timeout);waiting.delete(m.id);m.error?p.reject(new Error(JSON.stringify(m.error))):p.resolve(m.result);}}if(m.method==="Runtime.exceptionThrown")errors.push(m.params.exceptionDetails);};
  await cdp("Page.enable");await cdp("Runtime.enable");await cdp("Emulation.setDeviceMetricsOverride",{width:1440,height:1100,deviceScaleFactor:1,mobile:false});
  await cdp("Network.clearBrowserCookies");await cdp("Page.navigate",{url:base});await until("document.querySelector('.academy-card')","dashboard");
  await evaluate("localStorage.setItem('educa-theme','dark');document.documentElement.dataset.theme='dark'");
  await screenshot("v2-dashboard-dark.png");
  assert.equal((await request({action:"enroll",courseId:"design"})).status,401);
  await cdp("Page.navigate",{url:base+"/signin-with-chatgpt?return_to=/"});await until("document.querySelector('.profile-btn')","login");
  let r=await request();assert.equal(r.data.user.role,"admin");
  await click("Explorar cursos");await until("document.querySelector('.catalog-toolbar')","catalog");await screenshot("v2-catalog.png");
  await evaluate("document.querySelector('.course-title').click()");await until("document.querySelector('.course-detail')","detail");
  await screenshot("v2-course-detail.png");
  await evaluate("document.querySelector('.detail-actions button').click()");await until("document.querySelector('.course-outline')","classroom");
  r=await request();assert(r.data.enrollments.some(e=>e.course_id==="design"&&e.user_id===r.data.user.id));
  await click("Explorar cursos");await evaluate("document.querySelector('.bookmark-btn').click()");await sleep(500);
  r=await request();assert(Array.isArray(r.data.favorites));
  await request({action:"favorite",courseId:"design",enabled:true});
  await cdp("Page.navigate",{url:base});await until("document.querySelector('.profile-btn')","refresh");await click("Favoritos");await until("document.querySelector('.academy-card')","saved course");
  const taskId="qa-v2-study";assert.equal((await request({action:"task",task:{id:taskId,title:"Revisar fundamentos de interfaces",courseId:"design",dueDate:"2026-11-09",minutes:30}})).status,200);
  await cdp("Page.navigate",{url:base});await until("document.querySelector('.profile-btn')","refresh tasks");await click("Plano de estudos");await until("document.querySelector('.all-tasks .study-task')","planner");
  await screenshot("v2-planner.png");await evaluate("document.querySelector('.all-tasks .task-check').click()");await sleep(500);r=await request();assert(r.data.tasks.find(t=>t.id===taskId).done===1);
  await request({action:"taskDone",id:taskId,done:false});
  const content="Como aplicar hierarquia visual em uma tela com muitas informações?";assert.equal((await request({action:"discussion",courseId:"design",content,parentId:null})).status,200);
  r=await request();const thread=r.data.discussions.find(d=>d.content===content&&!d.parent_id);assert(thread);
  assert.equal((await request({action:"discussion",courseId:"design",content:"Comece priorizando a ação principal e agrupando informações relacionadas.",parentId:thread.id})).status,200);
  await cdp("Page.navigate",{url:base});await until("document.querySelector('.profile-btn')","refresh discussions");await click("Comunidade");await until("document.querySelector('.thread-card')","community");await evaluate("document.querySelector('.thread-card').click()");await until("document.querySelector('.thread-detail')","conversation");
  await screenshot("v2-community.png");await click("Marcar como resolvida");await sleep(500);r=await request();assert(r.data.discussions.find(d=>d.id===thread.id).resolved===1);await evaluate("document.querySelector('dialog header button').click()");
  await click("Avaliações");await evaluate("document.querySelector('.assessment-card button').click()");await until("document.querySelector('.exam-intro')","exam intro");await click("Iniciar avaliação");await until("document.querySelector('.quiz-question')","exam session");
  for(let i=0;i<3;i++){await evaluate(`document.querySelectorAll('.quiz-question input')[${[1,2,0][i]}].click()`);await sleep(100);if(i<2)await click("Próxima questão");}
  await screenshot("v2-exam.png");await click("Finalizar avaliação");await until("document.querySelector('.exam-result.passed')","correct score");assert((await evaluate("document.querySelector('.exam-result').textContent")).includes("100"));await click("Concluir revisão");
  const begin=await request({action:"beginAssessment",courseId:"design",assessmentId:"design-test"});assert.equal(begin.status,200);assert(begin.data.assessment.questions.every(q=>!('correct' in q)));
  const resume=await request({action:"beginAssessment",courseId:"design",assessmentId:"design-test"});assert.equal(resume.data.attemptId,begin.data.attemptId);
  assert.equal((await request({action:"submit",courseId:"design",assessmentId:"design-test",attemptId:begin.data.attemptId,answers:{dq1:1}})).status,400);
  assert.equal((await request({action:"submit",courseId:"design",assessmentId:"design-test",attemptId:begin.data.attemptId,answers:{dq1:1,dq2:2,dq3:0}})).data.score,100);
  assert.equal((await request({action:"submit",courseId:"design",assessmentId:"design-test",attemptId:begin.data.attemptId,answers:{dq1:1,dq2:2,dq3:0}})).status,409);
  await evaluate(`(()=>{const e=document.querySelector('select[aria-label="Área da plataforma"]');e.value='admin';e.dispatchEvent(new Event('change',{bubbles:true}));})()`);await until("document.querySelector('.management-feature')","admin dashboard");await screenshot("v2-admin.png");
  await click("Gerenciar cursos");await until("document.querySelector('.management-table')","course management");await evaluate("document.querySelector('.table-actions button').click()");await until("document.querySelector('.editor-layout')","editor");
  await evaluate("[...document.querySelectorAll('.editor-nav button')].find(b=>b.textContent.startsWith('Avaliações')).click()");await evaluate("document.querySelector('.expand-item').click()");await until("document.querySelector('.assessment-settings')","exam configuration");await screenshot("v2-editor.png");
  await click("Visão geral");await until("document.querySelector('.management-feature')","admin overview");
  await evaluate("document.querySelector('button[aria-label=\"Alternar tema\"]').click()");await screenshot("v2-light.png");
  await cdp("Emulation.setDeviceMetricsOverride",{width:390,height:844,deviceScaleFactor:1,mobile:true});await sleep(200);assert(await evaluate("document.documentElement.scrollWidth<=innerWidth"));await screenshot("v2-mobile-light.png",390,844);
  await evaluate("document.querySelector('button[aria-label=\"Alternar tema\"]').click()");await screenshot("v2-mobile-dark.png",390,844);
  await evaluate(`(()=>{const e=document.querySelector('select[aria-label="Área da plataforma"]');e.value='student';e.dispatchEvent(new Event('change',{bubbles:true}));})()`);await until("document.querySelector('.continue-feature')","student mobile");assert(await evaluate("document.documentElement.scrollWidth<=innerWidth"));await screenshot("v2-mobile-student.png",390,844);
  assert.equal(errors.length,0,JSON.stringify(errors));
  console.log(JSON.stringify({ok:true,checks:["visitor-write-denied","login","catalog-detail","enrollment","favorites","planner","task-completion","discussion","reply","resolution","exam-navigation","grading","attempt-resumption","hidden-answers","incomplete-rejected","duplicate-rejected","admin-dashboard","course-management","exam-editor","light-dark","mobile-layout","no-browser-errors"]},null,2));

} catch(e) {if(ws?.readyState===1){console.error(await evaluate("document.body.innerText.slice(0,4000)"));console.error(JSON.stringify(errors));await screenshot("qa-failure.png").catch(()=>{});}throw e;} finally {if(ws?.readyState===1){try{await cdp("Browser.close");}catch{}ws.close();}browser.kill();}
