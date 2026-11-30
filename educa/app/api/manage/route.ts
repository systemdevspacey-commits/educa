import { z } from 'zod';
import { query, transaction } from '../../../db/postgres';
import { currentMember, sameOrigin, createCode, digest, normalizeCode, hashPassword, audit } from '../../../lib/auth';
export const runtime='nodejs';
export const dynamic='force-dynamic';
const reply=(data:unknown,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}});
const fields='user_id,email,name,role,active,last_login';
export async function GET() {
  const actor=await currentMember();
  if(!actor)return reply({error:'Entre na sua conta.'},401);
  if(actor.role!=='admin'||actor.must_change_password)return reply({error:'Acesso exclusivo do administrador.'},403);
  return reply({members:(await query(`SELECT ${fields} FROM members ORDER BY name`)).rows});
}
export async function POST(request:Request) {
  if(!sameOrigin(request))return reply({error:'Origem não permitida.'},403);
  try {
    if(Number(request.headers.get('content-length'))>20000)return reply({error:'Conteúdo muito grande.'},413);
    const body=z.object({action:z.string()}).passthrough().parse(await request.json());
    return await transaction(async()=>{
      await query("SELECT pg_advisory_xact_lock(hashtext('educa-management'))");
      const actor=await currentMember();
      if(!actor)return reply({error:'Entre na sua conta.'},401);
      if(actor.role!=='admin'||actor.must_change_password)return reply({error:'Acesso exclusivo do administrador.'},403);
      if(body.action==='createMember') {
        const input=z.object({name:z.string().trim().min(2).max(100),email:z.string().trim().email().max(254),role:z.enum(['admin','teacher','student']),password:z.string().min(10).max(128)}).parse(body);
        const id=crypto.randomUUID();
        await query('INSERT INTO members(email,user_id,name,role,password_hash,created_by,created_at,must_change_password) VALUES($1,$2,$3,$4,$5,$6,$7,1)',[input.email.toLowerCase(),id,input.name,input.role,await hashPassword(input.password),actor.user_id,new Date().toISOString()]);
        await audit(actor,'member_created',input.name);return reply({ok:true,id});
      }
      if(body.action==='updateMember') {
        const input=z.object({id:z.string(),name:z.string().trim().min(2).max(100),role:z.enum(['admin','teacher','student']),active:z.number().int().min(0).max(1)}).parse(body);
        const target=(await query('SELECT * FROM members WHERE user_id=$1',[input.id])).rows[0];
        if(!target)return reply({error:'Usuário não encontrado.'},404);
        if(input.id===actor.user_id&&(input.role!=='admin'||!input.active))return reply({error:'Você não pode retirar seu próprio acesso administrativo.'},400);
        if(target.role==='admin'&&(input.role!=='admin'||!input.active)&&Number((await query("SELECT count(*)::int n FROM members WHERE role='admin' AND active=1")).rows[0].n)<=1)return reply({error:'Mantenha um administrador ativo.'},400);
        await query('UPDATE members SET name=$1,role=$2,active=$3 WHERE user_id=$4',[input.name,input.role,input.active,input.id]);
        if(input.role!==target.role||!input.active)await query('DELETE FROM sessions WHERE user_id=$1',[input.id]);
        await audit(actor,'member_updated',input.name);return reply({ok:true});
      }
      if(body.action==='resetAccess') {
        const id=z.string().parse(body.id);
        const target=(await query('SELECT name FROM members WHERE user_id=$1',[id])).rows[0];
        if(!target)return reply({error:'Usuário não encontrado.'},404);
        const code=createCode();
        await query('UPDATE password_resets SET used=true WHERE user_id=$1',[id]);
        await query("INSERT INTO password_resets(id,token_hash,user_id,expires_at) VALUES($1,$2,$3,now()+interval '1 day')",[crypto.randomUUID(),digest(normalizeCode(code)),id]);
        await audit(actor,'password_reset_issued',String(target.name));return reply({ok:true,code});
      }
      return reply({error:'Função indisponível.'},400);
    });
  }catch(e){if(e instanceof z.ZodError)return reply({error:'Confira os dados; a senha deve ter pelo menos 10 caracteres.'},400);if((e as {code?:string}).code==='23505')return reply({error:'Este e-mail já está cadastrado.'},409);console.error('Manage failed',e);return reply({error:'Não foi possível salvar.'},500);}
}
