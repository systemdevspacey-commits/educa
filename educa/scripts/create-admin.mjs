import pg from 'pg';
import { createInterface } from 'node:readline/promises';
import { randomBytes, scryptSync, randomUUID } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
const pool=new pg.Pool({connectionString:process.env.DATABASE_URL});
const terminal=createInterface({input:process.stdin,output:process.stdout});
const client=await pool.connect();
try {
 const name=(await terminal.question('Nome do primeiro administrador: ')).trim();
 const email=(await terminal.question('E-mail do primeiro administrador: ')).trim().toLowerCase();
 if(name.length<2||name.length>100||email.length>254||! /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))throw new Error('Nome ou e-mail inválido.');
 await client.query('BEGIN');
 await client.query("SELECT pg_advisory_xact_lock(hashtext('educa-management'))");
 if((await client.query("SELECT 1 FROM members WHERE role='admin' AND active=1")).rowCount)throw new Error('Já existe um administrador. Use Usuários na plataforma.');
 const password=randomBytes(18).toString('base64url'),salt=randomBytes(16).toString('hex');
 const hash=`scrypt:${salt}:${scryptSync(password,salt,64).toString('hex')}`;
 await client.query("INSERT INTO members(email,user_id,name,role,password_hash,created_at,must_change_password) VALUES($1,$2,$3,'admin',$4,$5,1)",[email,randomUUID(),name,hash,new Date().toISOString()]);
 mkdirSync('.local',{recursive:true});
 writeFileSync('.local/PRIMEIRO-ACESSO.txt',`EDUCA — PRIMEIRO ACESSO\n\nAbra http://127.0.0.1:5174/login\nE-mail: ${email}\nSenha temporária: ${password}\n\nTroque a senha no primeiro acesso e remova este arquivo.\n`,{mode:0o600});
 await client.query('COMMIT');
 console.log('Administrador criado. Dados de acesso em .local/PRIMEIRO-ACESSO.txt.');
}catch(e){await client.query('ROLLBACK');console.error(e.message);process.exitCode=1;}finally{terminal.close();client.release();await pool.end();}
