import { z } from 'zod';
import { currentMember, sameOrigin } from '../../../lib/auth';
import { query } from '../../../db/postgres';
export const runtime='nodejs';
export const dynamic='force-dynamic';
const reply=(error:string,status:number)=>Response.json({error},{status});
export async function POST(request:Request) {
  if(!sameOrigin(request))return reply('Origem inválida.',403);
  try {
    const user=await currentMember();if(!user||user.must_change_password)return reply('Entre com sua senha pessoal.',401);
    if(Number(request.headers.get('content-length'))>21*1024*1024)return reply('O limite é 20 MB.',413);
    const form=await request.formData();
    const input=z.object({title:z.string().trim().min(2).max(160),description:z.string().trim().max(2000),category:z.enum(['referencial','recursos','atividades','apostila','mural']),resource:z.string().trim().max(120)}).parse(Object.fromEntries(['title','description','category','resource'].map(k=>[k,form.get(k)||''])));
    if(user.role!=='admin'&&input.category!=='mural')return reply('Somente o administrador pode publicar nesta seção.',403);
    const file=form.get('file');
    if(!(file instanceof File)||!file.size||file.size>20*1024*1024||!file.name.toLowerCase().endsWith('.pdf'))return reply('Selecione um PDF de até 20 MB.',400);
    const bytes=Buffer.from(await file.arrayBuffer());
    if(!bytes.subarray(0,1024).includes(Buffer.from('%PDF-')))return reply('O arquivo não é um PDF válido.',400);
    const id=crypto.randomUUID();
    await query('INSERT INTO portal_materials(id,title,description,category,resource,name,size,content,owner) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)',[id,input.title,input.description,input.category,input.resource,file.name.slice(0,240),file.size,bytes,user.user_id]);
    return Response.json({ok:true,id});
  }catch(e){if(e instanceof z.ZodError)return reply('Confira o título e a categoria do material.',400);console.error('PDF upload failed',e);return reply('Não foi possível enviar o PDF.',500);}
}
export async function GET(request:Request) {
  const user=await currentMember();if(!user||user.must_change_password)return reply('Entre com sua senha pessoal.',401);
  const file=(await query<{name:string;content:Buffer}>('SELECT name,content FROM portal_materials WHERE id=$1',[new URL(request.url).searchParams.get('id')||''])).rows[0];
  if(!file)return reply('Material não encontrado.',404);
  return new Response(new Uint8Array(file.content),{headers:{'Content-Type':'application/pdf','Content-Disposition':`inline; filename*=UTF-8''${encodeURIComponent(file.name)}`,'Content-Length':String(file.content.length),'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
}
export async function DELETE(request:Request) {
  if(!sameOrigin(request))return reply('Origem inválida.',403);
  const user=await currentMember();if(!user||user.must_change_password)return reply('Entre com sua senha pessoal.',401);
  const result=await query("DELETE FROM portal_materials WHERE id=$1 AND ($2 OR (category='mural' AND owner=$3))",[new URL(request.url).searchParams.get('id')||'',user.role==='admin',user.user_id]);
  return result.rowCount?Response.json({ok:true}):reply('Material indisponível.',404);
}
