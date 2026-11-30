import { z } from 'zod';
import { currentMember, sameOrigin, audit } from '../../../lib/auth';
import { query, transaction } from '../../../db/postgres';
import { createCertificatePdf, validIssueDate } from '../../../lib/certificate-pdf';
export const runtime='nodejs';
export const dynamic='force-dynamic';
const reply=(data:unknown,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}});
const pdfReply=(bytes:Buffer,download=false)=>new Response(new Uint8Array(bytes),{headers:{'Content-Type':'application/pdf','Content-Disposition':`${download?'attachment':'inline'}; filename="certificado-neuroverso.pdf"`,'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
export async function GET(request:Request){
 try{
  const user=await currentMember();if(!user)return reply({error:'Entre na sua conta.'},401);
  if(user.must_change_password)return reply({error:'Defina sua senha pessoal.'},403);
  const params=new URL(request.url).searchParams,id=params.get('id');
  if(id){
   const row=(await query<{pdf:Buffer|null}>(`SELECT r.pdf FROM portal_certificate_requests r JOIN portal_exams e ON e.id=r.exam_id WHERE r.id=$1 AND ($2 OR ($3 AND e.owner=$4) OR r.user_id=$4)`,[id,user.role==='admin',user.role==='teacher',user.user_id])).rows[0];
   return row?.pdf?pdfReply(row.pdf,params.get('download')==='1'):reply({error:'Certificado indisponível.'},404);
  }
  const requests=(await query(`SELECT r.id,r.exam_id,r.user_id,r.requested_at,r.issued_at,r.participant_name,to_char(r.issue_date,'YYYY-MM-DD') issue_date,m.name student_name,m.email student_email,e.title exam_title,t.name teacher_name,a.score,a.snapshot->'passing_score' passing_score FROM portal_certificate_requests r JOIN portal_exams e ON e.id=r.exam_id JOIN members m ON m.user_id=r.user_id JOIN members t ON t.user_id=e.owner JOIN portal_exam_attempts a ON a.id=r.attempt_id WHERE $1 OR ($2 AND e.owner=$3) OR r.user_id=$3 ORDER BY (r.issued_at IS NULL) DESC,r.requested_at DESC`,[user.role==='admin',user.role==='teacher',user.user_id])).rows;
  return reply({requests});
 }catch(e){console.error('Certificate read failed',e);return reply({error:'Não foi possível carregar os certificados.'},500);}
}
export async function POST(request:Request){
 if(!sameOrigin(request))return reply({error:'Origem não permitida.'},403);
 try{
  if(Number(request.headers.get('content-length'))>10000)return reply({error:'Conteúdo muito grande.'},413);
  const body=z.object({action:z.string()}).passthrough().parse(await request.json());
  return await transaction(async()=>{
   const user=await currentMember();if(!user)return reply({error:'Entre na sua conta.'},401);
   if(user.must_change_password)return reply({error:'Defina sua senha pessoal.'},403);
   if(body.action==='request'){
    if(user.role!=='student')return reply({error:'Somente alunos solicitam certificados.'},403);
    const examId=z.string().uuid().parse(body.examId);
    const attempt=(await query('SELECT id FROM portal_exam_attempts WHERE user_id=$1 AND exam_id=$2 AND submitted_at IS NOT NULL AND eligible=true ORDER BY submitted_at DESC LIMIT 1',[user.user_id,examId])).rows[0];
    if(!attempt)return reply({error:'Conclua a prova atendendo à regra definida pelo professor antes de solicitar.'},403);
    const result=await query('INSERT INTO portal_certificate_requests(id,exam_id,user_id,attempt_id) VALUES($1,$2,$3,$4) ON CONFLICT(exam_id,user_id) DO NOTHING RETURNING id',[crypto.randomUUID(),examId,user.user_id,attempt.id]);
    if(result.rowCount)await audit(user,'certificate_requested',examId);
    return reply({ok:true});
   }
   if(body.action==='preview'||body.action==='issue'){
    if(user.role==='student')return reply({error:'Somente o professor responsável pode emitir o certificado.'},403);
    const input=z.object({requestId:z.string().uuid(),participantName:z.string().trim().min(2).max(150).regex(/^[^\u0000-\u001f\u007f]+$/,'Nome inválido.'),issueDate:z.string().refine(validIssueDate,'Informe uma data válida.')}).parse(body);
    const row=(await query(`SELECT r.*,a.eligible,a.submitted_at FROM portal_certificate_requests r JOIN portal_exams e ON e.id=r.exam_id JOIN portal_exam_attempts a ON a.id=r.attempt_id WHERE r.id=$1 AND ($2 OR e.owner=$3) FOR UPDATE OF r`,[input.requestId,user.role==='admin',user.user_id])).rows[0];
    if(!row)return reply({error:'Solicitação não encontrada.'},404);
    if(row.issued_at)return reply({error:'Este certificado já foi emitido.'},409);
    if(!row.eligible||!row.submitted_at)return reply({error:'A prova não atende à regra de certificação.'},403);
    let pdf:Buffer;
    try{pdf=await createCertificatePdf(input.participantName,input.issueDate);}catch(e){console.error('Certificate generation failed',e);return reply({error:'Não foi possível preencher o modelo. Confira o nome e a data; use caracteres disponíveis na fonte do certificado.'},422);}
    if(body.action==='preview')return pdfReply(pdf);
    await query('UPDATE portal_certificate_requests SET participant_name=$1,issue_date=$2,pdf=$3,issued_by=$4,issued_at=now() WHERE id=$5',[input.participantName.normalize('NFC').replace(/\s+/g,' '),input.issueDate,pdf,user.user_id,input.requestId]);
    await audit(user,'certificate_issued',input.requestId,`Data de emissão: ${input.issueDate}`);
    return reply({ok:true});
   }
   return reply({error:'Ação inválida.'},400);
  });
 }catch(e){if(e instanceof z.ZodError)return reply({error:e.issues[0].message},400);console.error('Certificate update failed',e);return reply({error:'Não foi possível processar a solicitação.'},500);}
}
