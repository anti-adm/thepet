import {admins} from './orders.mjs';

export function validRequest(data){
 return data?.confirmed===true&&typeof data.order==='string'&&/^WA-\d{5,10}$/.test(data.order)&&
 typeof data.name==='string'&&data.name.trim().length>0&&data.name.length<=100&&!/[\x00-\x1f]/.test(data.name)&&
 typeof data.email==='string'&&data.email.length<=254&&/^\S+@\S+\.\S+$/.test(data.email)&&
 (data.units===null||(Number.isInteger(data.units)&&data.units>=1&&data.units<=40));
}
export function withdraw(db,data,recipients=admins){
 if(!validRequest(data))throw Error('Invalid request');
 const num=Number(data.order.slice(3)),at=Date.now();
 db.exec('BEGIN IMMEDIATE');
 try{
  const c=db.prepare('SELECT * FROM cards WHERE test=0 AND num=? AND email=? COLLATE NOCASE').get(num,data.email);
  if(c){
   const units=data.units??c.quantity;
   const added=db.prepare("INSERT OR IGNORE INTO withdrawals(num,units,whole,customer,at) VALUES(?,?,?,?,?)")
     .run(num,units,Number(data.units===null),data.name.trim(),at);
   if(added.changes){
    const id=added.lastInsertRowid;
    const queue=db.prepare('INSERT INTO deliveries(num,channel,target,due) VALUES(?,?,?,?)');
    queue.run(num,'email','withdrawal:'+id,at);
    for(const admin of recipients)queue.run(num,'withdrawal:'+id,admin,at);
    db.prepare("UPDATE fulfillment SET stage=CASE WHEN stage IN ('waiting','packing') THEN 'hold' ELSE stage END,version=version+1 WHERE num=?").run(num);
    db.prepare("INSERT INTO changes VALUES(?,?,?,?)").run(num,'customer','withdrawal:'+id,at);
   }
  }
  db.exec('COMMIT');
 }catch(e){db.exec('ROLLBACK');throw e}
}

export function advanceReturn(db,id,actor,from){
 const next={new:'review',review:'closed'}[from];
 if(!next)return false;
 const r=db.prepare('UPDATE withdrawals SET status=?,actor=?,updated=? WHERE id=? AND status=?').run(next,actor,Date.now(),id,from);
 return !!r.changes;
}
