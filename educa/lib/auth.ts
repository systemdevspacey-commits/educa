import { cookies } from 'next/headers';
import { randomBytes, createHash, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { query } from '../db/postgres';
const scrypt = promisify(scryptCallback);
export const cookieName = 'educa_session';
export type AuthMember = {user_id:string;email:string;name:string;role:'admin'|'teacher'|'student';active:number;must_change_password:number};
export const digest = (value:string) => createHash('sha256').update(value).digest('hex');
export const normalizeCode = (value:string) => value.trim().toUpperCase().replace(/[\s-]/g,'');
export const createCode = () => randomBytes(15).toString('hex').toUpperCase().match(/.{1,6}/g)!.join('-');
export async function hashPassword(password:string) {
  const salt = randomBytes(16).toString('hex');
  const key = await scrypt(password,salt,64) as Buffer;
  return `scrypt:${salt}:${key.toString('hex')}`;
}
export async function verifyPassword(password:string,stored:string|null) {
  const [,salt,key] = (stored || '').split(':');
  const computed = await scrypt(password,salt || 'educa-dummy-salt',64) as Buffer;
  return !!key && Buffer.from(key,'hex').length===computed.length && timingSafeEqual(computed,Buffer.from(key,'hex'));
}
export async function currentMember():Promise<AuthMember|null> {
  const token=(await cookies()).get(cookieName)?.value;
  if(!token) return null;
  const result=await query<AuthMember>(`SELECT m.user_id,m.email,m.name,m.role,m.active,m.must_change_password FROM sessions s JOIN members m ON m.user_id=s.user_id WHERE s.token_hash=$1 AND s.expires_at>now() AND m.active=1`,[digest(token)]);
  return result.rows[0] || null;
}
export async function createSession(userId:string) {
  const token=randomBytes(32).toString('base64url');
  await query('INSERT INTO sessions(token_hash,user_id,expires_at) VALUES($1,$2,now()+interval \'8 hours\')',[digest(token),userId]);
  const jar=await cookies();
  jar.set(cookieName,token,{httpOnly:true,sameSite:'lax',secure:process.env.APP_URL?.startsWith('https://') || false,path:'/',maxAge:28800});
}
export async function logout() {
  const jar=await cookies(),token=jar.get(cookieName)?.value;
  if(token) await query('DELETE FROM sessions WHERE token_hash=$1',[digest(token)]);
  jar.delete(cookieName);
}
export function sameOrigin(request:Request) {
  const origin=request.headers.get('origin');
  return !origin || origin===(process.env.APP_URL || new URL(request.url).origin);
}
export async function audit(actor:AuthMember|null,action:string,target:string,detail='') {
  await query('INSERT INTO audit_log(id,actor_id,actor_name,action,target,detail) VALUES($1,$2,$3,$4,$5,$6)',[crypto.randomUUID(),actor?.user_id || null,actor?.name || 'Recuperação de acesso',action,target,detail]);
}
export async function rateLimit(key:string,max=12) {
  const result=await query<{attempts:number}>(`INSERT INTO auth_limits(key,attempts,window_start) VALUES($1,1,now()) ON CONFLICT(key) DO UPDATE SET attempts=CASE WHEN auth_limits.window_start<now()-interval '15 minutes' THEN 1 ELSE auth_limits.attempts+1 END,window_start=CASE WHEN auth_limits.window_start<now()-interval '15 minutes' THEN now() ELSE auth_limits.window_start END RETURNING attempts`,[digest(key)]);
  return result.rows[0].attempts<=max;
}
