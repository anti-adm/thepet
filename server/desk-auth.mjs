import {randomBytes,randomInt,createHash} from 'node:crypto';
import {admins} from './orders.mjs';

const hash=s=>createHash('sha256').update(s).digest('hex');
export function setupAuth(db){
 db.exec(`CREATE TABLE IF NOT EXISTS desk_logins(id TEXT PRIMARY KEY, digest TEXT UNIQUE, number TEXT, expires INTEGER, actor TEXT, status TEXT);
 CREATE TABLE IF NOT EXISTS desk_sessions(digest TEXT PRIMARY KEY,actor TEXT,expires INTEGER,idle INTEGER);`);
}
export function begin(db){
 const now=Date.now(),id=randomBytes(20).toString('hex'),token=randomBytes(32).toString('hex'),number=String(randomInt(1000,10000));
 db.prepare('DELETE FROM desk_logins WHERE expires<?').run(now);
 db.prepare('DELETE FROM desk_sessions WHERE expires<? OR idle<?').run(now,now);
 db.prepare("INSERT INTO desk_logins VALUES(?,?,?,?,NULL,'pending')").run(id,hash(token),number,now+180000);
 return {token,id,number};
}
export function claim(db,id,actor){
 if(!admins.includes(actor))return;
 return db.prepare("UPDATE desk_logins SET actor=? WHERE id=? AND (actor IS NULL OR actor=?) AND expires>? AND status='pending' RETURNING number").get(actor,id,actor,Date.now())?.number;
}
export function decide(db,id,actor,allow){
 if(!admins.includes(actor))return false;
 return !!db.prepare("UPDATE desk_logins SET status=? WHERE id=? AND actor=? AND expires>? AND status='pending'").run(allow?'approved':'denied',id,actor,Date.now()).changes;
}
export function redeem(db,token){
 if(!token)return {status:'expired'};
 const now=Date.now();
 const key=hash(token);
 const row=db.prepare('SELECT * FROM desk_logins WHERE digest=? AND expires>?').get(key,now);
 if(!row)return {status:'expired'};
 if(row.status!=='approved')return {status:row.status};
 if(!admins.includes(row.actor)||!db.prepare("DELETE FROM desk_logins WHERE digest=? AND status='approved'").run(key).changes)return {status:'expired'};
 const value=randomBytes(32).toString('hex');
 db.prepare('INSERT INTO desk_sessions VALUES(?,?,?,?)').run(hash(value),row.actor,now+43200000,now+3600000);
 return {status:'approved',value};
}
export function session(db,token,logout=false){
 if(!token)return;
 const key=hash(token),now=Date.now();
 if(logout){db.prepare('DELETE FROM desk_sessions WHERE digest=?').run(key);return}
 const row=db.prepare('SELECT * FROM desk_sessions WHERE digest=? AND expires>? AND idle>?').get(key,now,now);
 if(row&&admins.includes(row.actor)){
  if(row.idle<now+3300000)db.prepare('UPDATE desk_sessions SET idle=? WHERE digest=?').run(now+3600000,key);
  return row.actor;
 }
}
