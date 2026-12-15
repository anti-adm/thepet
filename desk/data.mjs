import {states,change,admins} from '../server/orders.mjs';
import {advanceReturn} from '../server/returns.mjs';

export function setup(db){
 db.exec(`CREATE TABLE IF NOT EXISTS desk_notes(id INTEGER PRIMARY KEY,num INTEGER,actor TEXT,text TEXT,at INTEGER);
 CREATE TRIGGER IF NOT EXISTS desk_refresh AFTER UPDATE OF version ON fulfillment
 WHEN NEW.test=0 AND NEW.version!=OLD.version
 BEGIN
 INSERT OR IGNORE INTO deliveries(num,channel,target,due)
 SELECT NEW.num,'refresh:'||NEW.version,target,unixepoch('subsec')*1000 FROM deliveries WHERE num=NEW.num AND channel='telegram' AND result IS NOT NULL;
 END;
 CREATE TRIGGER IF NOT EXISTS desk_return AFTER UPDATE OF status ON withdrawals
 WHEN NEW.status!=OLD.status
 BEGIN
 UPDATE fulfillment SET version=version+1 WHERE num=NEW.num;
 INSERT INTO changes VALUES(NEW.num,NEW.actor,'return:'||NEW.status,NEW.updated);
 END;`);
}
export function list(db,p){
 const stage=p.get('stage')||'all',q=(p.get('q')||'').trim().toLowerCase().slice(0,254);
 const page=Math.min(100000,Math.max(0,parseInt(p.get('page'))||0));
 const counts={all:0};
 for(const s of db.prepare('SELECT stage,count(*) n FROM cards WHERE test=0 GROUP BY stage').all()){
  counts[s.stage]=s.n;counts.all+=s.n;
 }
 counts.returns=db.prepare("SELECT count(*) n FROM withdrawals WHERE status!='closed'").get().n;
 const returns=stage==='returns';
 const where=['c.test=0'],args=[];
 if(Object.hasOwn(states,stage)){where.push('c.stage=?');args.push(stage)}
 if(q){
  where.push("instr(lower(printf('WA-%05d',c.num)||' '||coalesce(c.recipient,'')||' '||coalesce(c.email,'')||' '||coalesce(c.tracking,'')||' '||c.country),?)>0");
  args.push(q);
 }
 const rows=db.prepare(`SELECT c.num,c.recipient,c.stage,c.country,c.quantity,c.currency,c.total,c.paid,c.tracking,p.label,
  EXISTS(SELECT 1 FROM withdrawals x WHERE x.num=c.num AND x.status!='closed') AS pending
  ${returns?', w.id,w.status,w.at,w.units':''} FROM cards c LEFT JOIN parcels p ON p.oid=c.oid
  ${returns?'JOIN withdrawals w ON c.num=w.num':''} WHERE ${where.join(' AND ')}
  ORDER BY ${returns?"w.status='closed',w.id DESC":"c.num DESC"} LIMIT 21 OFFSET ?`).all(...args,page*20);
 return {counts,rows:rows.slice(0,20),more:rows.length>20,page};
}
export function detail(db,n){
 const o=db.prepare('SELECT c.*,p.label,p.fee,p.grams,p.origin,t.phone FROM cards c LEFT JOIN parcels p ON c.oid=p.oid LEFT JOIN contacts t ON c.oid=t.oid WHERE c.test=0 AND c.num=?').get(n);
 if(!o)return;
 const query=sql=>db.prepare(sql).all(n);
 o.returns=query('SELECT id,status,units,whole,at,customer FROM withdrawals WHERE num=? ORDER BY id DESC');
 o.history=query('SELECT stage,at,actor FROM changes WHERE num=? ORDER BY at DESC').map(x=>({...x,actor:x.actor==='customer'?'Покупатель':x.actor.startsWith('desk:')?'Панель':'Telegram'}));
 o.notes=query('SELECT text,at FROM desk_notes WHERE num=? ORDER BY at DESC');
 o.mail=query("SELECT d.target,d.result IS NOT NULL AS accepted,d.error IS NOT NULL AS failed,m.status FROM deliveries d LEFT JOIN mail_events m ON d.result=m.id WHERE d.num=? AND d.channel='email'");
 return o;
}
export function action(db,n,actor,data){
 const o=detail(db,n);
 if(!o||o.version!==data.version||!admins.includes(actor))return false;
 const by='desk:'+actor;
 if(data.action==='note'){
  const text=data.text?.trim();
  if(!text||text.length>1500)return false;
  db.prepare('INSERT INTO desk_notes(num,actor,text,at) VALUES (?,?,?,?)').run(n,by,text,Date.now());
  return true;
 }
 if(data.action==='return'){
  const item=o.returns.find(r=>r.id===data.id&&r.status===data.from);
  return !!item&&advanceReturn(db,item.id,by,item.status);
 }
 if(o.returns.some(r=>r.status!=='closed')||!Object.hasOwn(states,data.action))return false;
 const dispatch=o.stage==='packing'&&data.action==='sent';
 if(dispatch&&!(typeof data.track==='string'&&/^[a-zA-Z0-9-]{4,48}$/.test(data.track)))return false;
 return change(db,o,by,data.action,dispatch?data.track:null);
}
