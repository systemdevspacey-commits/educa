import {spawnSync} from 'node:child_process';
import {existsSync,mkdirSync,writeFileSync,readFileSync,appendFileSync,unlinkSync} from 'node:fs';
import {randomBytes} from 'node:crypto';
import path from 'node:path';
import pg from 'pg';
const root=process.cwd(),bin=path.join(root,'.local/postgresql/pgsql/bin'),data=path.join(root,'.local/pgdata');
if(existsSync('.env.local')){console.log('Configuração existente preservada.');process.exit(0);}
mkdirSync('.local',{recursive:true});
const credentialsFile='.local/database-admin.json';
const credentials=existsSync(credentialsFile)?JSON.parse(readFileSync(credentialsFile,'utf8')):{root:randomBytes(32).toString('hex'),app:randomBytes(32).toString('hex')};
writeFileSync(credentialsFile,JSON.stringify(credentials));
function run(name,args){const r=spawnSync(path.join(bin,name+'.exe'),args,{stdio:'inherit',windowsHide:true});if(r.status!==0)throw new Error(`${name} falhou.`);}
if(!existsSync(path.join(data,'PG_VERSION'))){
 const passwordFile=path.join(root,'.local/init-password');writeFileSync(passwordFile,credentials.root);
 try{run('initdb',['-D',data,'-U','educa_root','--encoding=UTF8','--locale=C','--auth-host=scram-sha-256','--auth-local=scram-sha-256','--pwfile='+passwordFile]);}finally{unlinkSync(passwordFile);}
 appendFileSync(path.join(data,'postgresql.conf'),"\nlisten_addresses = '127.0.0.1'\nport = 55432\npassword_encryption = 'scram-sha-256'\n");
}
if(spawnSync(path.join(bin,'pg_ctl.exe'),['status','-D',data],{windowsHide:true,stdio:'ignore'}).status!==0)run('pg_ctl',['start','-D',data,'-l',path.join(root,'.local/postgresql.log'),'-w']);
const client=new pg.Client({host:'127.0.0.1',port:55432,user:'educa_root',password:credentials.root,database:'postgres'});await client.connect();
try{
 if(!(await client.query("SELECT 1 FROM pg_roles WHERE rolname='educa_app'")).rowCount)await client.query(`CREATE ROLE educa_app LOGIN PASSWORD '${credentials.app}' NOSUPERUSER NOCREATEDB NOCREATEROLE`);
 if(!(await client.query("SELECT 1 FROM pg_database WHERE datname='educa'")).rowCount)await client.query('CREATE DATABASE educa OWNER educa_app');
 writeFileSync('.env.local',`DATABASE_URL=postgresql://educa_app:${credentials.app}@127.0.0.1:55432/educa\nAPP_URL=http://127.0.0.1:5174\n`);
 console.log('PostgreSQL local preparado na porta 55432. Credenciais salvas somente nos arquivos locais ignorados pelo Git.');
}finally{await client.end();}
