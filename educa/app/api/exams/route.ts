import { z } from 'zod';
import { currentMember, sameOrigin, audit } from '../../../lib/auth';
import { query, transaction } from '../../../db/postgres';
import type { ExamQuestion } from '../../exam-types';
export const runtime='nodejs';
export const dynamic='force-dynamic';
const reply=(data:unknown,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}});
const question=z.object({id:z.string().uuid(),text:z.string().trim().min(3).max(2000),options:z.array(z.string().trim().min(1).max(1000)).min(2).max(6),correct:z.number().int().min(0)}).refine(q=>q.correct<q.options.length,'Escolha uma alternativa correta.');
const publicQuestions=(questions:ExamQuestion[])=>questions.map(({id,text,options})=>({id,text,options}));
export async function GET(){
 try{
  const user=await currentMember();if(!user)return reply({error:'Entre na sua conta.'},401);
  if(user.must_change_password)return reply({error:'Defina sua senha pessoal.'},403);
  const rows=(await query(`SELECT e.*,m.name teacher_name,jsonb_array_length(e.questions) question_count FROM portal_exams e JOIN members m ON m.user_id=e.owner WHERE $1 OR e.owner=$2 OR ($3 AND (e.published OR EXISTS(SELECT 1 FROM portal_exam_attempts a WHERE a.exam_id=e.id AND a.user_id=$2))) ORDER BY e.created_at DESC`,[user.role==='admin',user.user_id,user.role==='student'])).rows;
  const exams=rows.map(e=>({...e,questions:user.role==='student'?[]:e.questions}));
  const attempts=(await query('SELECT * FROM portal_exam_attempts WHERE user_id=$1 ORDER BY updated_at DESC',[user.user_id])).rows.map(a=>{const snapshot=a.snapshot as {questions:ExamQuestion[]};return {...a,snapshot:{...snapshot,questions:publicQuestions(snapshot.questions)}};});
  return reply({exams,attempts});
 }catch(e){console.error('Exams read failed',e);return reply({error:'Não foi possível carregar as provas.'},500);}
}
export async function POST(request:Request){
 if(!sameOrigin(request))return reply({error:'Origem não permitida.'},403);
 try{
  if(Number(request.headers.get('content-length'))>300000)return reply({error:'Conteúdo muito grande.'},413);
  const body=z.object({action:z.string()}).passthrough().parse(await request.json());
  return await transaction(async()=>{
   const user=await currentMember();if(!user)return reply({error:'Entre na sua conta.'},401);
   if(user.must_change_password)return reply({error:'Defina sua senha pessoal.'},403);
   if(body.action==='create'){
    if(user.role==='student')return reply({error:'Somente professores e administradores cadastram provas.'},403);
    const input=z.object({title:z.string().trim().min(3).max(160),description:z.string().trim().max(3000).default(''),passingScore:z.number().int().min(0).max(100).nullable(),questions:z.array(question).min(1).max(50)}).parse(body);
    if(new Set(input.questions.map(q=>q.id)).size!==input.questions.length)return reply({error:'Questões duplicadas.'},400);
    const id=crypto.randomUUID();
    await query('INSERT INTO portal_exams(id,owner,title,description,questions,passing_score) VALUES($1,$2,$3,$4,$5,$6)',[id,user.user_id,input.title,input.description,JSON.stringify(input.questions),input.passingScore]);
    await audit(user,'exam_created',input.title);return reply({ok:true,id});
   }
   if(body.action==='setPublished'){
    const input=z.object({id:z.string().uuid(),published:z.boolean()}).parse(body);
    if(user.role==='student')return reply({error:'Acesso negado.'},403);
    const result=await query('UPDATE portal_exams SET published=$1 WHERE id=$2 AND (owner=$3 OR $4)',[input.published,input.id,user.user_id,user.role==='admin']);
    return result.rowCount?reply({ok:true}):reply({error:'Prova não encontrada.'},404);
   }
   if(user.role!=='student')return reply({error:'A realização da prova é destinada aos alunos.'},403);
   if(body.action==='begin'){
    const examId=z.string().uuid().parse(body.examId);
    await query('SELECT pg_advisory_xact_lock(hashtext($1))',[user.user_id+':'+examId]);
    const exam=(await query('SELECT * FROM portal_exams WHERE id=$1 AND published=true FOR SHARE',[examId])).rows[0];
    if(!exam)return reply({error:'Esta prova não está disponível.'},404);
    if((await query('SELECT 1 FROM portal_exam_attempts WHERE user_id=$1 AND exam_id=$2 AND eligible=true',[user.user_id,examId])).rowCount)return reply({error:'Você já concluiu a prova e pode solicitar o certificado.'},409);
    let attempt=(await query('SELECT * FROM portal_exam_attempts WHERE user_id=$1 AND exam_id=$2 AND submitted_at IS NULL',[user.user_id,examId])).rows[0];
    if(!attempt)attempt=(await query('INSERT INTO portal_exam_attempts(id,exam_id,user_id,snapshot) VALUES($1,$2,$3,$4) RETURNING *',[crypto.randomUUID(),examId,user.user_id,JSON.stringify({title:exam.title,questions:exam.questions,passing_score:exam.passing_score})])).rows[0];
    const snapshot=attempt.snapshot as {questions:ExamQuestion[]};
    return reply({attempt:{...attempt,snapshot:{...snapshot,questions:publicQuestions(snapshot.questions)}}});
   }
   if(body.action==='saveAnswers'||body.action==='submit'){
    const input=z.object({attemptId:z.string().uuid(),answers:z.record(z.number().int().min(0).max(5))}).parse(body);
    const attempt=(await query('SELECT * FROM portal_exam_attempts WHERE id=$1 AND user_id=$2 FOR UPDATE',[input.attemptId,user.user_id])).rows[0];
    if(!attempt)return reply({error:'Tentativa não encontrada.'},404);
    if(attempt.submitted_at)return body.action==='submit'?reply({ok:true,score:attempt.score,eligible:attempt.eligible}):reply({error:'Esta prova já foi finalizada.'},409);
    const snapshot=attempt.snapshot as {questions:Required<ExamQuestion>[];passing_score:number|null};
    if(Object.entries(input.answers).some(([id,value])=>{const q=snapshot.questions.find(q=>q.id===id);return !q||value>=q.options.length;}))return reply({error:'Respostas inválidas.'},400);
    if(body.action==='saveAnswers'){
     await query('UPDATE portal_exam_attempts SET answers=$1,updated_at=now() WHERE id=$2',[JSON.stringify(input.answers),input.attemptId]);return reply({ok:true});
    }
    if(snapshot.questions.some(q=>input.answers[q.id]===undefined))return reply({error:'Responda todas as questões antes de finalizar.'},400);
    const correct=snapshot.questions.filter(q=>input.answers[q.id]===q.correct).length;
    const score=Math.floor(correct/snapshot.questions.length*100),eligible=snapshot.passing_score===null||correct*100>=snapshot.passing_score*snapshot.questions.length;
    await query('UPDATE portal_exam_attempts SET answers=$1,score=$2,eligible=$3,submitted_at=now(),updated_at=now() WHERE id=$4',[JSON.stringify(input.answers),score,eligible,input.attemptId]);
    return reply({ok:true,score,eligible});
   }
   return reply({error:'Ação inválida.'},400);
  });
 }catch(e){if(e instanceof z.ZodError)return reply({error:e.issues[0].message},400);console.error('Exam update failed',e);return reply({error:'Não foi possível salvar a prova.'},500);}
}
