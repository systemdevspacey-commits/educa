import { z } from 'zod';
import { currentMember, sameOrigin } from '../../../lib/auth';
import { query, transaction } from '../../../db/postgres';
import { sections, type Section } from '../../portal-data';
export const runtime='nodejs';
export const dynamic='force-dynamic';
const reply=(data:unknown,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}});
export async function GET() {
  try {
    const user=await currentMember();
    if(!user)return reply({error:'Entre na sua conta.'},401);
    if(user.must_change_password)return reply({error:'Defina sua senha pessoal.'},403);
    const materials=(await query(`SELECT m.id,m.title,m.description,m.category,m.resource,m.name,m.size,m.owner,m.created_at,COALESCE(r.page,1) AS page FROM portal_materials m LEFT JOIN portal_reading r ON r.material_id=m.id AND r.user_id=$1 ORDER BY m.created_at DESC`,[user.user_id])).rows;
    const posts=(await query(`SELECT p.*,m.name FROM portal_posts p JOIN members m ON m.user_id=p.user_id WHERE p.channel='mural' OR $1 ORDER BY p.created_at DESC`,[user.role!=='student'])).rows;
    let position:{section:string;materialId:string|null;page:number}|null=(await query<{section:string;materialId:string|null;page:number}>('SELECT section,material_id AS "materialId",page FROM portal_positions WHERE user_id=$1',[user.user_id])).rows[0]||null;
    if(position && (!Object.hasOwn(sections,position.section)||position.section==='usuarios'&&user.role!=='admin'||position.section==='forum'&&user.role==='student'))position=null;
    return reply({user,materials,posts,position});
  }catch(e){console.error('Portal read failed',e);return reply({error:'Não foi possível carregar a plataforma.'},500);}
}
export async function POST(request:Request) {
  if(!sameOrigin(request))return reply({error:'Origem não permitida.'},403);
  try {
    const user=await currentMember();
    if(!user)return reply({error:'Entre na sua conta.'},401);
    if(user.must_change_password)return reply({error:'Defina sua senha pessoal.'},403);
    if(Number(request.headers.get('content-length'))>30000)return reply({error:'Conteúdo muito grande.'},413);
    const body=z.object({action:z.string()}).passthrough().parse(await request.json());
    if(body.action==='savePosition') {
      const input=z.object({section:z.custom<Section>(v=>typeof v==='string'&&Object.hasOwn(sections,v)),materialId:z.string().uuid().nullable(),page:z.number().int().min(1).max(100000),visitedAt:z.string().datetime().optional()}).parse(body);
      const visitedAt=input.visitedAt&&Date.parse(input.visitedAt)<=Date.now()+60000?input.visitedAt:new Date().toISOString();
      if(input.section==='usuarios'&&user.role!=='admin'||input.section==='forum'&&user.role==='student')return reply({error:'Acesso negado.'},403);
      return await transaction(async()=>{
        if(input.materialId){
          const material=(await query('SELECT category FROM portal_materials WHERE id=$1 FOR SHARE',[input.materialId])).rows[0];
          if(!material||material.category!==input.section)return reply({error:'Material indisponível nesta seção.'},404);
          await query('INSERT INTO portal_reading(user_id,material_id,page,updated_at) VALUES($1,$2,$3,$4) ON CONFLICT(user_id,material_id) DO UPDATE SET page=EXCLUDED.page,updated_at=EXCLUDED.updated_at WHERE portal_reading.updated_at<=EXCLUDED.updated_at',[user.user_id,input.materialId,input.page,visitedAt]);
        }
        await query('INSERT INTO portal_positions(user_id,section,material_id,page,updated_at) VALUES($1,$2,$3,$4,$5) ON CONFLICT(user_id) DO UPDATE SET section=EXCLUDED.section,material_id=EXCLUDED.material_id,page=EXCLUDED.page,updated_at=EXCLUDED.updated_at WHERE portal_positions.updated_at<=EXCLUDED.updated_at',[user.user_id,input.section,input.materialId,input.materialId?input.page:1,visitedAt]);
        return reply({ok:true});
      });
    }
    if(body.action==='post') {
      const input=z.object({channel:z.enum(['forum','mural']),content:z.string().trim().min(1).max(5000),parentId:z.string().uuid().nullable().default(null),materialId:z.string().uuid().nullable().default(null)}).parse(body);
      if(input.channel==='forum'&&user.role==='student')return reply({error:'O fórum é exclusivo dos professores e administradores.'},403);
      if(input.parentId&&!(await query('SELECT 1 FROM portal_posts WHERE id=$1 AND channel=$2 AND parent_id IS NULL',[input.parentId,input.channel])).rowCount)return reply({error:'Publicação não encontrada.'},404);
      if(input.materialId&&(input.channel!=='mural'||!(await query("SELECT 1 FROM portal_materials WHERE id=$1 AND category='mural'",[input.materialId])).rowCount))return reply({error:'Material não encontrado.'},404);
      await query('INSERT INTO portal_posts(id,channel,user_id,content,parent_id,material_id) VALUES($1,$2,$3,$4,$5,$6)',[crypto.randomUUID(),input.channel,user.user_id,input.content,input.parentId,input.materialId]);
      return reply({ok:true});
    }
    if(body.action==='deletePost') {
      const id=z.string().uuid().parse(body.id);
      const result=await query('DELETE FROM portal_posts WHERE id=$1 AND (user_id=$2 OR $3)',[id,user.user_id,user.role==='admin']);
      return result.rowCount?reply({ok:true}):reply({error:'Publicação indisponível.'},404);
    }
    return reply({error:'Função indisponível.'},400);
  }catch(e){if(e instanceof z.ZodError)return reply({error:'Confira os dados informados.'},400);console.error('Portal update failed',e);return reply({error:'Não foi possível salvar.'},500);}
}
