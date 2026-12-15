import {DatabaseSync} from 'node:sqlite';
import assert from 'node:assert/strict';
import {enqueue,init,change} from './orders.mjs';
const db=new DatabaseSync(':memory:');
db.exec('CREATE TABLE leash_orders(id TEXT,currency TEXT,total INTEGER,quantity INTEGER,country TEXT,payment TEXT)');
init(db);

const one=(q)=>db.prepare(q).get();
const sample={payment_status:'paid',livemode:false,metadata:{product:'ada_leash'},customer_email:'test@example.org',collected_information:{shipping_details:{name:'Example',address:{country:'DE',line1:'Test'}}}};
function add(id,s){
 db.prepare("INSERT OR IGNORE INTO leash_orders VALUES(?,'eur',4000,1,'DE','payment')").run(id);
 enqueue(db,{id,country:'DE',status:'pending'},s,['1','2','3']);
}
add('a',{...sample,payment_status:'unpaid'});
assert.equal(one('SELECT count(*) n FROM deliveries').n,0);
add('b',sample);
enqueue(db,{id:'b',country:'DE'},sample,['1','2','3']);
assert.equal(one('SELECT count(*) n FROM deliveries').n,3);
const current=()=>one("SELECT * FROM cards WHERE oid='b'");
const old=current();
assert.equal(old.test,1);
assert.equal(change(db,old,'1','sent'),false);
assert(change(db,old,'1','packing'));
assert(!change(db,old,'2','hold'));
assert(!change(db,current(),'1','sent'));
assert(change(db,current(),'1','sent','DK1234'));
assert(change(db,current(),'2','done'));
assert.equal(current().tracking,'DK1234');
add('d',{...sample,livemode:true,collected_information:null});
assert.equal(one("SELECT stage FROM cards WHERE oid='d'").stage,'hold');
assert.equal(one("SELECT count(*) n FROM deliveries WHERE channel='email'").n,0);
add('e',{...sample,livemode:true,collected_information:null,shipping_details:{phone:'+4512345678',name:'Test',address:{country:'DE',line1:'Test'}}});
assert.equal(one("SELECT phone FROM contacts WHERE oid='e'").phone,'+4512345678');
assert.equal(one("SELECT test FROM cards WHERE oid='e'").test,0);
assert.equal(one("SELECT count(*) n FROM deliveries JOIN cards USING(num) WHERE oid='e'").n,3);
console.log('PASS: paid-only queue, duplicate suppression, three recipients, concurrent actions, missing address, tracking, email disabled');
