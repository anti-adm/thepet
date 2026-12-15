import {createHmac,timingSafeEqual} from 'node:crypto';
import {admins} from './orders.mjs';

export function verifyMailEvent(raw,headers,secret){
 const id=headers['svix-id'],time=headers['svix-timestamp'],signatures=headers['svix-signature'];
 if(!secret?.startsWith('whsec_')||!id||!/^\d+$/.test(time)||Math.abs(Date.now()/1000-Number(time))>300||!signatures)return false;
 const key=Buffer.from(secret.slice(6),'base64');
 if(key.length<16)return false;
 const expected=createHmac('sha256',key).update(id+'.'+time+'.'+raw).digest();
 return signatures.split(' ').some(item=>{
  const [v,sig]=item.split(',');
  if(v!=='v1'||!sig)return false;
  const bytes=Buffer.from(sig,'base64');
  return bytes.length===expected.length&&timingSafeEqual(expected,bytes);
 });
}

export function recordMailEvent(db,event,recipients=admins){
 if(!['email.failed','email.bounced','email.suppressed','email.delivery_delayed','email.delivered','email.complained'].includes(event.type))return;
 const id=event.data?.email_id;
 if(typeof id!=='string'||id.length>100)return;
 const existing=db.prepare("SELECT num FROM deliveries WHERE result=? AND channel='email'").get(id);
 if(!existing)return;
 db.exec('BEGIN IMMEDIATE');
 try{
  db.prepare(`INSERT INTO mail_events(id,status,at) VALUES(?,?,?)
    ON CONFLICT(id) DO UPDATE SET status=excluded.status,at=excluded.at WHERE excluded.at>=mail_events.at`).run(id,event.type,Date.parse(event.created_at)||Date.now());
  if(event.type!=='email.delivered'){
   for(const admin of recipients)db.prepare('INSERT OR IGNORE INTO deliveries(num,channel,target,due) VALUES(?,?,?,?)').run(existing.num,'bounce:'+event.type+':'+id,admin,Date.now());
  }
  db.exec('COMMIT');
 }catch(e){db.exec('ROLLBACK');throw e}
}
