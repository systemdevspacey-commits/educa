import {spawnSync,spawn} from 'node:child_process';
import {existsSync} from 'node:fs';
import path from 'node:path';
const root=process.cwd(),bin=path.join(root,'.local/postgresql/pgsql/bin'),data=path.join(root,'.local/pgdata');
let started=false;
if(existsSync(path.join(bin,'pg_ctl.exe'))&&existsSync(data)){
 const status=spawnSync(path.join(bin,'pg_ctl.exe'),['status','-D',data],{windowsHide:true,stdio:'ignore'});
 if(status.status!==0){
  const start=spawnSync(path.join(bin,'pg_ctl.exe'),['start','-D',data,'-l',path.join(root,'.local/postgresql.log'),'-w'],{windowsHide:true,stdio:'inherit'});
  if(start.status!==0)process.exit(start.status||1);started=true;
 }
}
if(!existsSync('.env.local')){console.error('Configure DATABASE_URL em .env.local antes de iniciar.');process.exit(1);}
const setup=spawnSync(process.execPath,['--env-file=.env.local','scripts/setup-postgres.mjs'],{windowsHide:true,stdio:'inherit'});
if(setup.status!==0){stopDatabase();process.exit(setup.status||1);}
const production=!process.argv.includes('--dev')&&existsSync('.next/BUILD_ID');
const pdfAssets=spawnSync(process.execPath,['scripts/prepare-pdfjs.mjs'],{windowsHide:true,stdio:'inherit'});
if(pdfAssets.status!==0){stopDatabase();process.exit(pdfAssets.status||1);}
const app=spawn(process.execPath,['node_modules/next/dist/bin/next',production?'start':'dev',...(!production?['--webpack']:[]),'--hostname','127.0.0.1','--port','5174'],{windowsHide:true,stdio:'inherit'});
let stopping=false;
function stopDatabase(){if(started){spawnSync(path.join(bin,'pg_ctl.exe'),['stop','-D',data,'-m','fast','-w'],{windowsHide:true,stdio:'ignore'});started=false;}}
function stop(){if(stopping)return;stopping=true;app.kill('SIGTERM');stopDatabase();}
process.on('SIGINT',stop);process.on('SIGTERM',stop);app.on('exit',code=>{stopDatabase();process.exit(code||0);});
