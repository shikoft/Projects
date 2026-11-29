import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomBytes } from 'node:crypto';
import { spawn } from 'node:child_process';
import { openDatabase } from '../server/src/db.js';
import { seed } from '../server/src/seed.js';
import { id, now, passwordHash, passwordMatches } from '../server/src/common.js';

// These intentionally simple credentials are exclusively for a disposable
// localhost SQLite demo. Never use the launcher on a public host.
if(process.env.VERCEL || process.env.NODE_ENV === 'production') {
  throw new Error('Local demo is unavailable in production.');
}
const root=fileURLToPath(new URL('../',import.meta.url));
const dir=await mkdtemp(join(tmpdir(),'covakhoi-demo-'));
const seedEnv={
  DATABASE_URL:'',
  DATA_DIR:dir,
  ADMIN_PASSWORD:randomBytes(16).toString('hex'),
  STAFF_PASSWORD:randomBytes(16).toString('hex'),
};
Object.assign(process.env,seedEnv);
const accounts=[
  {role:'ADMIN',email:'admin@covakhoi.local',name:'Quản trị demo',phone:'',password:'admin123'},
  {role:'STAFF',email:'staff@covakhoi.local',name:'Nhân viên demo',phone:'',password:'staff123'},
  {role:'CUSTOMER',email:'customer@covakhoi.local',name:'Khách hàng demo',phone:'0900000000',password:'customer123'},
];
const db=await openDatabase();
try {
  if(db.engine!=='SQLite')throw new Error('Demo requires isolated SQLite.');
  await db.transact(async tx=>{
    await seed(tx);
    for(const a of accounts){
      const existing=await tx.one('SELECT id,role FROM users WHERE email=?',a.email);
      if(existing){
        if(existing.role!==a.role)throw new Error('Unexpected demo account role.');
        await tx.run('UPDATE users SET passhash=?,name=?,active=1 WHERE id=?',passwordHash(a.password),a.name,existing.id);
      }else{
        await tx.add('users',{id:id(),email:a.email,passhash:passwordHash(a.password),name:a.name,phone:a.phone,role:a.role,active:1,created:now()});
      }
      const check=await tx.one('SELECT role,active,passhash FROM users WHERE email=?',a.email);
      if(check.role!==a.role||check.active!==1||!passwordMatches(a.password,check.passhash))throw new Error('Demo account initialization failed.');
    }
  });
}finally{await db.close();}
console.log('Demo SQLite: '+dir);
for(const a of accounts)console.log(a.role+' | '+a.email+' | '+a.password);
console.log('Email OTP mô phỏng: '+join(dir,'mail.jsonl'));
if(!process.argv.includes('--init-only')){
  // Only pass OS/runtime variables, never inherit real service credentials.
  const env=Object.fromEntries(Object.entries(process.env).filter(([k])=>/^(PATH|PATHEXT|SYSTEMROOT|WINDIR|COMSPEC|HOME|USERPROFILE|TEMP|TMP|TMPDIR|LANG|LC_ALL|APPDATA|LOCALAPPDATA)$/i.test(k)));
  Object.assign(env,seedEnv,{HOST:'127.0.0.1',PORT:'0',GMAIL_USER:'demo@example.test',GMAIL_APP_PASSWORD:'demo-fixture',SEPAY_API_KEY:'',COOKIE_SECURE:'false'});
  const child=spawn(process.execPath,['--import','./tests/gmail-fixture.js','server/src/index.js'],{cwd:root,env,stdio:'inherit'});
  child.on('error',e=>{console.error(e.message);process.exitCode=1;});
  child.on('exit',code=>{process.exitCode=code??0;});
  for(const signal of ['SIGINT','SIGTERM'])process.once(signal,()=>child.kill(signal));
}
