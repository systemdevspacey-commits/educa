import { z } from 'zod';
import { query, transaction } from '../../../db/postgres';
import { currentMember, hashPassword, verifyPassword, createSession, logout, sameOrigin, digest, normalizeCode, rateLimit, audit } from '../../../lib/auth';
export const runtime='nodejs';
export const dynamic='force-dynamic';
const password=z.string().min(10,'Use uma senha com pelo menos 10 caracteres.').max(128);
const reply=(data:unknown,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}});
export async function GET() {
  try { return reply({user:await currentMember()}); }
  catch { return reply({error:'Não foi possível conectar ao PostgreSQL. Inicie a Educa pelo arquivo INICIAR-EDUCA.cmd.'},503); }
}
export async function POST(request:Request) {
  if(!sameOrigin(request))return reply({error:'Origem não permitida.'},403);
  if(!request.headers.get('content-type')?.includes('application/json'))return reply({error:'Use o formulário de acesso com JavaScript habilitado.'},415);
  try {
    if(Number(request.headers.get('content-length'))>10000)return reply({error:'Requisição muito grande.'},413);
    const body=z.object({action:z.string()}).passthrough().parse(await request.json());
    if(body.action==='logout'){await logout();return reply({ok:true});}
    if(body.action==='login') {
      const input=z.object({email:z.string().trim().email().max(254),password:z.string().min(1).max(128)}).parse(body);
      const email=input.email.toLowerCase();
      if(!await rateLimit('login:'+email))return reply({error:'Muitas tentativas. Aguarde 15 minutos e tente novamente.'},429);
      const row=(await query('SELECT * FROM members WHERE email=$1',[email])).rows[0];
      if(!await verifyPassword(input.password,row?.password_hash as string|null) || !row?.active)return reply({error:'E-mail ou senha inválidos, ou conta suspensa.'},401);
      await logout();await createSession(String(row.user_id));
      await query('UPDATE members SET last_login=$1 WHERE user_id=$2',[new Date().toISOString(),row.user_id]);
      await query('DELETE FROM auth_limits WHERE key=$1',[digest('login:'+email)]);
      return reply({ok:true,mustChangePassword:row.must_change_password===1});
    }
    if(body.action==='register')return reply({error:'Solicite seu acesso ao administrador.'},403);
    if(body.action==='resetPassword') {
      const input=z.object({email:z.string().trim().email(),code:z.string().min(5).max(100),password}).parse(body);
      if(!await rateLimit('reset:'+input.email.toLowerCase(),10))return reply({error:'Aguarde 15 minutos antes de tentar novamente.'},429);
      const hashed=await hashPassword(input.password);
      return await transaction(async()=>{
        const reset=(await query(`SELECT r.*,m.email,m.active FROM password_resets r JOIN members m ON m.user_id=r.user_id WHERE r.token_hash=$1 FOR UPDATE OF r`,[digest(normalizeCode(input.code))])).rows[0];
        if(!reset || reset.used || !reset.active || reset.email!==input.email.toLowerCase() || new Date(String(reset.expires_at)).getTime()<Date.now())return reply({error:'Código inválido ou expirado.'},400);
        await query('UPDATE members SET password_hash=$1,must_change_password=0 WHERE user_id=$2',[hashed,reset.user_id]);
        await query('UPDATE password_resets SET used=true WHERE user_id=$1',[reset.user_id]);
        await query('DELETE FROM sessions WHERE user_id=$1',[reset.user_id]);
        await audit(null,'password_recovered',String(reset.email));return reply({ok:true});
      });
    }
    const member=await currentMember();if(!member)return reply({error:'Entre na sua conta.'},401);
    if(body.action==='changePassword') {
      const input=z.object({currentPassword:z.string().max(128),password}).parse(body);
      const row=(await query('SELECT password_hash FROM members WHERE user_id=$1',[member.user_id])).rows[0];
      if(!await verifyPassword(input.currentPassword,row.password_hash as string))return reply({error:'A senha atual não confere.'},400);
      await query('UPDATE members SET password_hash=$1,must_change_password=0 WHERE user_id=$2',[await hashPassword(input.password),member.user_id]);
      await query('DELETE FROM sessions WHERE user_id=$1',[member.user_id]);await createSession(member.user_id);
      await audit(member,'password_changed',member.name);return reply({ok:true});
    }
    return reply({error:'Ação inválida.'},400);
  } catch(e) {
    if(e instanceof z.ZodError)return reply({error:e.issues[0].message},400);
    if((e as {code?:string}).code==='23505')return reply({error:'Este cadastro já existe.'},409);
    console.error('Auth operation failed',e instanceof Error ? e.message : 'Unknown error');
    return reply({error:'Não foi possível concluir. Verifique se o banco local está em execução.'},500);
  }
}
