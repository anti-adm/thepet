import {minor} from '../dist/catalog.mjs';
export const admins=[...new Set((process.env.ADA_ADMINS||'').split(',').filter(x=>/^[1-9]\d{4,15}$/.test(x)))];
export const states={waiting:'Ожидают отправки',packing:'В сборке',sent:'Отправлены',done:'Доставлены',hold:'На проверке'};
export const amount=o=>o.total/minor(o.currency.toUpperCase())+' '+o.currency.toUpperCase();
export const ref=o=>'WA-'+String(o.num).padStart(5,'0');
export function init(db){
 db.exec(`PRAGMA busy_timeout=5000;
 CREATE TABLE IF NOT EXISTS mail_events(id TEXT PRIMARY KEY,status TEXT,at INTEGER);
 CREATE TABLE IF NOT EXISTS incidents(kind TEXT PRIMARY KEY,at INTEGER);
 CREATE TABLE IF NOT EXISTS withdrawals(id INTEGER PRIMARY KEY AUTOINCREMENT,num INTEGER,units INTEGER,whole INTEGER,customer TEXT,at INTEGER,status TEXT DEFAULT 'new',actor TEXT,updated INTEGER,UNIQUE(num,units,whole));
 CREATE TABLE IF NOT EXISTS contacts(oid TEXT PRIMARY KEY,phone TEXT);
 CREATE TABLE IF NOT EXISTS parcels(oid TEXT PRIMARY KEY,label TEXT,fee INTEGER,grams INTEGER,origin TEXT,destination TEXT);
 CREATE TABLE IF NOT EXISTS fulfillment(num INTEGER PRIMARY KEY AUTOINCREMENT, oid TEXT UNIQUE, test INTEGER, email TEXT, recipient TEXT, address TEXT, paid INTEGER, stage TEXT DEFAULT 'waiting', tracking TEXT, version INTEGER DEFAULT 0);
 CREATE TABLE IF NOT EXISTS deliveries(num INTEGER, channel TEXT, target TEXT, due INTEGER, tries INTEGER DEFAULT 0, result TEXT, error TEXT, PRIMARY KEY(num,channel,target));
 CREATE TABLE IF NOT EXISTS changes(num INTEGER, actor TEXT, stage TEXT, at INTEGER);
 CREATE TABLE IF NOT EXISTS bot_state(k TEXT PRIMARY KEY, v TEXT);
 CREATE VIEW IF NOT EXISTS cards AS SELECT f.*,o.currency,o.total,o.quantity,o.country,o.payment FROM fulfillment f JOIN leash_orders o ON o.id=f.oid;
 CREATE INDEX IF NOT EXISTS pending_tasks ON deliveries(due) WHERE result IS NULL;`);
}
export function enqueue(db,order,session,recipients=admins){
 if(session.payment_status!=='paid'||order.status==='paid'||session.metadata?.product!=='ada_leash')return;
 const ship=session.collected_information?.shipping_details||session.shipping_details;
 const a=ship?.address||{};
 const email=(session.customer_details?.email||session.customer_email||'').trim();
 const address=[a.line1,a.line2,a.postal_code,a.city,a.state,a.country].filter(Boolean).join(', ');
 const now=Date.now();
 const r=db.prepare('INSERT OR IGNORE INTO fulfillment(oid,test,email,recipient,address,paid,stage) VALUES(?,?,?,?,?,?,?)')
 .run(order.id,+!session.livemode,email,ship?.name||'',address,now,a.country===order.country&&a.line1?'waiting':'hold');
 if(!r.changes)return;
 if(ship?.phone)db.prepare('INSERT OR IGNORE INTO contacts VALUES(?,?)').run(order.id,ship.phone);
 const add=db.prepare('INSERT OR IGNORE INTO deliveries(num,channel,target,due) VALUES(?,?,?,?)');
 for(const id of recipients)add.run(r.lastInsertRowid,'telegram',id,now);
 if(session.livemode===true&&email)add.run(r.lastInsertRowid,'email','paid',now);
}
export function change(db,o,actor,stage,track=null){
 const next={waiting:['packing','hold'],packing:['sent','hold'],sent:['done','hold'],hold:[o.tracking?'sent':'waiting'],done:[]};
 if(!next[o.stage]?.includes(stage)||stage==='sent'&&!track&&!o.tracking)return false;
 db.exec('BEGIN IMMEDIATE');
 try{
 if(['waiting','packing','sent'].includes(stage)&&db.prepare("SELECT 1 FROM withdrawals WHERE num=? AND status!='closed'").get(o.num)){
  db.exec('ROLLBACK');return false;
 }
 const r=db.prepare('UPDATE fulfillment SET stage=?,tracking=coalesce(?,tracking),version=version+1 WHERE num=? AND version=?').run(stage,track,o.num,o.version);
 if(r.changes)db.prepare('INSERT INTO changes VALUES(?,?,?,?)').run(o.num,actor,stage,Date.now());
 if(r.changes&&stage==='sent'&&track&&!o.tracking&&!o.test&&o.email){
  db.prepare("INSERT OR IGNORE INTO deliveries(num,channel,target,due) VALUES(?,'email','shipped',?)").run(o.num,Date.now());
 }
 db.exec('COMMIT');return !!r.changes;
 }catch(e){db.exec('ROLLBACK');throw e}
}
