import {DatabaseSync} from 'node:sqlite';
import {setTimeout as wait} from 'node:timers/promises';
import {init} from './orders.mjs';
import {sendMail} from './mail.mjs';

const {DATA_DIR='/var/lib/pet-guide',RESEND_API_KEY,EMAIL_FROM,EMAIL_REPLY_TO}=process.env;
if(!RESEND_API_KEY||!EMAIL_FROM||!EMAIL_REPLY_TO)throw Error('Missing email configuration');
const db=new DatabaseSync(DATA_DIR+'/orders.sqlite');
init(db);
const next=db.prepare(`SELECT c.*,p.label,p.fee,d.target,d.tries,w.customer,w.at,w.whole,w.units FROM deliveries d
 JOIN cards c USING(num) JOIN parcels p ON p.oid=c.oid
 LEFT JOIN withdrawals w ON w.num=c.num AND d.target='withdrawal:'||w.id
 WHERE d.channel='email' AND (d.target IN ('paid','shipped') OR w.id IS NOT NULL) AND c.test=0
 AND d.result IS NULL AND d.due<=? AND d.tries<24
 ORDER BY d.due,d.num LIMIT 1`);
const update=db.prepare("UPDATE deliveries SET result=?,error=?,due=?,tries=tries+1 WHERE num=? AND channel='email' AND target=? AND result IS NULL");
for(;;){
 const o=next.get(Date.now());
 if(!o){await wait(2000);continue}
 try{
  const result=await sendMail(o,o.target,process.env);
  update.run(result,null,Date.now(),o.num,o.target);
  console.log('Email accepted',o.num,o.target);
 }catch(e){
  const delay=Math.min(3600,30*2**o.tries);
  update.run(null,String(e.status||'network'),Date.now()+delay*1000,o.num,o.target);
  console.error('Email retry',o.num,o.target,o.tries+1,e.status||e.name);
 }
 await wait(650);
}
