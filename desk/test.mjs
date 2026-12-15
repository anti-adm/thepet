import {DatabaseSync} from 'node:sqlite';
import assert from 'node:assert/strict';
process.env.ADA_ADMINS='123455,123456,123457';
const {init,enqueue,change}=await import('../server/orders.mjs');
const {withdraw}=await import('../server/returns.mjs');
const {setupAuth,begin,claim,decide,redeem,session}=await import('../server/desk-auth.mjs');
const {setup,detail,list,action}=await import('./data.mjs');
const db=new DatabaseSync(':memory:');
db.exec('CREATE TABLE leash_orders(id TEXT,currency TEXT,total INTEGER,quantity INTEGER,country TEXT,payment TEXT)');
init(db);setupAuth(db);setup(db);
const actor='123456';
const a=begin(db);
assert.equal(claim(db,a.id,'111111'),undefined);
assert.equal(claim(db,a.id,actor),a.number);
assert.equal(decide(db,a.id,'123457',true),false);
assert.equal(redeem(db,a.token).status,'pending');
assert(decide(db,a.id,actor,true));
assert.equal(redeem(db,'invalid').status,'expired');
const login=redeem(db,a.token);
assert.equal(redeem(db,a.token).status,'expired');
assert.equal(session(db,login.value),actor);
session(db,login.value,true);
assert(!session(db,login.value));
const b=begin(db);claim(db,b.id,actor);decide(db,b.id,actor,false);
assert.equal(redeem(db,b.token).status,'denied');
const c=begin(db);claim(db,c.id,actor);db.exec('UPDATE desk_logins SET expires=0');assert(!decide(db,c.id,actor,true));
console.log('PASS Telegram administrator, denial, browser binding, expiry, replay, logout');
for(const id of ['one','two','test']){
 db.prepare("INSERT INTO leash_orders VALUES(?,'eur',5700,1,'DE','pi_example')").run(id);
 enqueue(db,{id,country:'DE'},{payment_status:'paid',livemode:id!=='test',metadata:{product:'ada_leash'},customer_email:'buyer@example.com',shipping_details:{name:'Example',address:{line1:'Test',country:'DE'}}});
}
db.exec("UPDATE deliveries SET result='1234' WHERE channel='telegram'");
assert(!detail(db,3));
assert.equal(list(db,new URLSearchParams('stage=waiting')).rows.length,2);
assert(action(db,1,actor,{version:0,action:'packing'}));
assert.equal(db.prepare("SELECT count(*) n FROM deliveries WHERE channel LIKE 'refresh:%'").get().n,3);
assert(!action(db,1,actor,{version:0,action:'hold'}));
assert(!action(db,1,actor,{version:1,action:'sent',track:'x'}));
assert(action(db,1,actor,{version:1,action:'sent',track:'TEST123'}));
assert.equal(detail(db,1).mail.filter(x=>x.target==='shipped').length,1);
assert(change(db,detail(db,1),actor,'done'));
assert.equal(detail(db,1).stage,'done');
withdraw(db,{order:'WA-00002',confirmed:true,name:'Example',email:'buyer@example.com',units:null});
const r=detail(db,2);
assert(!action(db,2,actor,{version:r.version,action:'waiting'}));
for(const from of ['new','review'])assert(action(db,2,actor,{version:detail(db,2).version,action:'return',id:r.returns[0].id,from}));
assert(action(db,2,actor,{version:detail(db,2).version,action:'waiting'}));
console.log('PASS shared fulfillment, card refresh, protected dispatch, returns, test isolation');

// Exercise Gmail parsing and threading without contacting Google or sending mail.
const {ImapFlow}=await import('imapflow');
const {default:nodemailer}=await import('nodemailer');
process.env.GMAIL_APP_PASSWORD='test';
const {inbox,readMail,reply,markRead}=await import('./mailbox.mjs');
db.exec('CREATE TABLE desk_replies(fingerprint TEXT PRIMARY KEY, actor TEXT,at INTEGER,status TEXT)');
const msg={envelope:{from:[{address:'person@example.org'}],subject:'Hello',messageId:'<abc@example.org>'},uid:42,flags:new Set(),internalDate:new Date(),size:45,source:Buffer.from('Subject: Hello\r\n\r\nTest message')};
let sent=0,seen=0;
Object.assign(ImapFlow.prototype,{
 connect:async()=>{},mailboxOpen:async()=>({exists:1,uidValidity:12n}),fetchAll:async()=>[msg],
 fetchOne:async()=>msg,close:()=>{},messageFlagsAdd:async()=>seen++
});
nodemailer.createTransport=()=>({close(){},async sendMail(out){
 assert.equal(out.subject,'Re: Hello');assert.equal(out.to.address,'person@example.org');assert.equal(out.inReplyTo,'<abc@example.org>');sent++;
}});
const folder=await inbox();
assert.equal(folder.rows[0].unread,true);
const letter=await readMail('42',folder.validity);
assert.equal(letter.text,'Test message');
assert.equal(seen,0);
await markRead('42','12');assert.equal(seen,1);
const msgBody={text:'Thank you',to:letter.to,validity:'12'};
await assert.rejects(reply(db,actor,'42',{...msgBody,to:'another@example.org'}));
await assert.rejects(reply(db,actor,'42',{...msgBody,validity:'45'}));
await reply(db,actor,'42',msgBody);
await assert.rejects(reply(db,actor,'42',msgBody));
assert.equal(sent,1);
console.log('PASS mailbox, read flags, reply recipient, threading, replay protection (offline)');
