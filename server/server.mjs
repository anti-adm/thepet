import {verifyMailEvent,recordMailEvent} from './mail-events.mjs';
import {validRequest,withdraw} from './returns.mjs';
import {options,shippingDetails} from './shipping.mjs';
import {init,enqueue,ref,admins} from './orders.mjs';
import {market} from './market.mjs';
import http from 'node:http';
import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import Stripe from 'stripe';
const {STRIPE_SECRET_KEY,STRIPE_PUBLIC_KEY,STRIPE_WEBHOOK_SECRET,DATA_DIR='/var/lib/pet-guide',PORT='8791'}=process.env;
const mode=process.env.ADA_MODE||'sandbox';
const live=mode==='live';
if(!['sandbox','live'].includes(mode)||!STRIPE_SECRET_KEY?.startsWith(live?'rk_live_':'sk_test_')||
 !STRIPE_PUBLIC_KEY?.startsWith(live?'pk_live_':'pk_test_')||!STRIPE_WEBHOOK_SECRET?.startsWith('whsec_')||
 (live&&admins.length!==3))throw Error('Check checkout mode, credentials and recipients');
const stripe=new Stripe(STRIPE_SECRET_KEY,{apiVersion:'2026-09-30.endive',maxNetworkRetries:2});
const origin='https://westieada.com';
const db=new DatabaseSync(`${DATA_DIR}/orders.sqlite`);
db.exec('PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS orders(id TEXT PRIMARY KEY, session TEXT, status TEXT, created TEXT); CREATE TABLE IF NOT EXISTS events(id TEXT PRIMARY KEY,type TEXT,created TEXT);');
import {readFileSync} from 'node:fs';
import {markets,currency,minor} from '../dist/catalog.mjs';
const catalog=JSON.parse(readFileSync(new URL('../dist/prices.json',import.meta.url)));
const ids=JSON.parse(readFileSync(new URL(live?'./price-ids-live.json':'./price-ids.json',import.meta.url)));
db.exec('CREATE TABLE IF NOT EXISTS leash_orders(id TEXT PRIMARY KEY, session TEXT UNIQUE, status TEXT, created TEXT, country TEXT, currency TEXT, quantity INTEGER, total INTEGER, payment TEXT)');
init(db);
function incident(kind){
 db.prepare('INSERT OR REPLACE INTO incidents VALUES (?,?)').run(kind,Date.now());
}
function matches(s,o){
 return s.livemode===live && s.mode==='payment' && s.metadata?.order_id===o.id && s.currency===o.currency && s.amount_total===o.total && s.id===o.session;
}
function record(order,session){
 if(!matches(session,order)||session.metadata?.product!=='ada_leash')throw Error('Order mismatch');
 const status=session.payment_status==='paid'?'paid':session.status==='expired'?'expired':'pending';
 if(status==='pending')return;
 db.exec('BEGIN IMMEDIATE');
 try{
  const fresh=db.prepare('SELECT * FROM leash_orders WHERE id=?').get(order.id);
  if(fresh.status!=='paid'){
   const parcel=db.prepare('SELECT * FROM parcels WHERE oid=?').get(order.id);
   if(parcel&&status==='paid'){
    if(session.shipping_cost?.amount_total!==parcel.fee)throw Error('Shipping mismatch');
    if(parcel.destination)session.shipping_details=JSON.parse(parcel.destination);
   }
   enqueue(db,fresh,session);
   db.prepare('UPDATE leash_orders SET status=?,payment=? WHERE id=?').run(status,session.payment_intent||null,order.id);
   db.prepare('UPDATE parcels SET destination=NULL WHERE oid=?').run(order.id);
  }
  db.exec('COMMIT');
 }catch(e){db.exec('ROLLBACK');throw e}
}
// Recover paid orders even when webhook delivery is delayed or interrupted.
let cursor=0,busy=false;
async function reconcile(){
 if(busy)return;
 busy=true;
 try{
  const rows=db.prepare("SELECT rowid,* FROM leash_orders WHERE status='pending' AND session LIKE ? AND rowid>? ORDER BY rowid LIMIT 20").all(live?'cs_live_%':'cs_test_%',cursor);
  for(const order of rows){
   cursor=order.rowid;
   try{record(order,await stripe.checkout.sessions.retrieve(order.session))}
   catch(e){incident('reconciliation');console.error('Reconciliation failed',e.type||e.name)}
  }
  if(rows.length<20)cursor=0;
 }finally{busy=false}
}
if(live)setInterval(reconcile,60000).unref();
const send=(res,status,data,headers={})=>{res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store',...headers});res.end(JSON.stringify(data));};
const read=async req=>{let data='';for await(const chunk of req){data+=chunk;if(Buffer.byteLength(data)>65536)throw Error('Body too large');}return data;};
const limits=new Map();
function limited(req,key='checkout',cap=10){
 const ip=String(req.headers['x-forwarded-for']||req.socket.remoteAddress).split(',').at(-1).trim();
 const now=Date.now();
 for(const [k,v]of limits)if(now>v.until)limits.delete(k);
 return [key+':'+ip,key+':all'].some((k,i)=>{
  const v=limits.get(k)||{count:0,until:now+60000};
  v.count++;limits.set(k,v);
  return v.count>(i?cap*50:cap);
 });
}
const token=req=>(req.headers.cookie||'').split(';').map(x=>x.trim()).find(x=>x.startsWith('pet_order='))?.slice(10);
http.createServer(async(req,res)=>{try{
 const url=new URL(req.url,origin);
 if(url.pathname==='/api/resend/webhook'&&req.method==='POST'){
  const raw=await read(req);
  if(!verifyMailEvent(raw,req.headers,process.env.RESEND_WEBHOOK_SECRET))return send(res,400,{error:'Invalid signature'});
  recordMailEvent(db,JSON.parse(raw));
  return send(res,200,{received:true});
 }
 if(url.pathname==='/api/withdraw'&&req.method==='POST'){
  if(req.headers.origin!==origin)return send(res,403,{error:'Invalid origin'});
  if(limited(req,'returns',6))return send(res,429,{error:'Please wait a minute.'});
  let data;
  try{data=JSON.parse(await read(req))}catch{}
  if(!validRequest(data))return send(res,400,{error:'Check the form.'});
  if(live)withdraw(db,data);
  return send(res,202,{received:true});
 }
 if(url.pathname==='/api/shipping'&&req.method==='POST'){
  if(req.headers.origin!==origin)return send(res,403,{error:'Invalid origin'});
  try{
   if(limited(req,'shipping',60))return send(res,429,{error:'Please wait a minute.'});
   const {country,quantity,postal}=JSON.parse(await read(req));
   return send(res,200,{methods:options(country,quantity,postal)});
  }catch{return send(res,400,{error:'Check the postal code for your selected country.'})}
 }
 if(url.pathname==='/api/market'&&req.method==='GET')return send(res,200,market(req));
 if(url.pathname==='/api/health'&&req.method==='GET')return send(res,200,{mode,webhookConfigured:!!STRIPE_WEBHOOK_SECRET});
 if(['/api/stripe/webhook','/api/stripe/webhook/live','/api/stripe/webhook-live'].includes(url.pathname)&&req.method==='POST'){
  if(!STRIPE_WEBHOOK_SECRET)return send(res,503,{error:'Webhook signing secret not configured'});
  let event;try{event=stripe.webhooks.constructEvent(await read(req),req.headers['stripe-signature'],STRIPE_WEBHOOK_SECRET);}catch{return send(res,400,{error:'Invalid signature'});}
  if(event.livemode!==live)return send(res,400,{error:'Wrong mode'});
  if(db.prepare('SELECT id FROM events WHERE id=?').get(event.id))return send(res,200,{received:true});
  if(['payment_intent.payment_failed','charge.dispute.created','charge.refunded'].includes(event.type)){
   const object=event.data.object;
   const payment=object.payment_intent||object.id;
   const affected=db.prepare('SELECT num FROM cards WHERE payment=? AND test=0').get(payment);
   if(affected||object.metadata?.product==='ada_leash'){
    incident(event.type);console.error('Payment incident',event.type);
    if(affected){
     for(const admin of admins)db.prepare('INSERT OR IGNORE INTO deliveries(num,channel,target,due) VALUES(?,?,?,?)').run(affected.num,'stripe:'+event.type+':'+event.id,admin,Date.now());
     db.prepare("UPDATE fulfillment SET stage='hold',version=version+1 WHERE num=? AND stage IN ('waiting','packing')").run(affected.num);
    }
   }
  }
  const relevant=['checkout.session.completed','checkout.session.async_payment_succeeded','checkout.session.async_payment_failed','checkout.session.expired'];
  let session,order;
  if(relevant.includes(event.type)){
   session=await stripe.checkout.sessions.retrieve(event.data.object.id);
   order=db.prepare('SELECT * FROM leash_orders WHERE session=?').get(session.id);
   if(order)record(order,session);
  }
  db.exec('BEGIN');try{
   db.prepare('INSERT OR IGNORE INTO events VALUES(?,?,?)').run(event.id,event.type,new Date().toISOString());db.exec('COMMIT');
  }catch(e){db.exec('ROLLBACK');throw e;}
  return send(res,200,{received:true});
 }
 if(url.pathname==='/api/checkout'&&req.method==='POST'){
  if(req.headers.origin!==origin)return send(res,403,{error:'Invalid origin'});
  if(limited(req))return send(res,429,{error:'Please wait a minute before trying again.'});
  let body;try{body=JSON.parse(await read(req))||{}}catch{return send(res,400,{error:'Invalid request'})}
  if((live?(body.mode!=='live'||body.termsAccepted!==true):body.sandboxAcknowledged!==true)||typeof body.email!=='string'||body.email.length>254||!/^\S+@\S+\.\S+$/.test(body.email))return send(res,400,{error:'Check your email and confirm the checkout details.'});
  const {country,quantity}=body;
  if(!markets.includes(country)||!Number.isInteger(quantity)||quantity<1||quantity>40)return send(res,400,{error:'Invalid destination or quantity.'});
  const shipping=shippingDetails(country,body.address);
  if(!shipping)return send(res,400,{error:'Check your shipping address.'});
  let method;
  try{method=options(country,quantity,shipping.address.postal_code).find(m=>m.id===body.method)}catch{}
  if(!method)return send(res,400,{error:'Select an available shipping method.'});
  const code=currency(country),total=catalog[code]*minor(code)*quantity+method.fee;
  if(body.currency!==code||body.total!==total)return send(res,409,{error:'Price changed. Reload the shop.'});
  const id=randomUUID();
  const metadata={order_id:id,product:'ada_leash',country,quantity:String(quantity),carrier:method.id,weight_g:String(method.grams),origin:method.origin,terms_version:'2026-12-15'};
  const session=await stripe.checkout.sessions.create({
    ui_mode:'elements',mode:'payment',allowed_payment_method_types:['card'],
    line_items:[{price:ids[code],quantity}],customer_email:body.email,
    return_url:origin+'/checkout.html?return=1&session_id={CHECKOUT_SESSION_ID}',
    metadata,payment_intent_data:{metadata,shipping,...(live?{receipt_email:body.email}:{})},adaptive_pricing:{enabled:false},
    shipping_options:[{shipping_rate_data:{type:'fixed_amount',display_name:method.label,fixed_amount:{amount:method.fee,currency:code.toLowerCase()}}}]
  },{idempotencyKey:id});
  if(session.livemode!==live||session.amount_total!==total||session.currency!==code.toLowerCase())throw Error('Incorrect price');
  db.exec('BEGIN IMMEDIATE');try{
  db.prepare('INSERT INTO parcels VALUES(?,?,?,?,?,?)').run(id,method.label,method.fee,method.grams,method.origin,JSON.stringify(shipping));
  db.prepare('INSERT INTO leash_orders VALUES(?,?,?,?,?,?,?,?,NULL)').run(id,session.id,'pending',new Date().toISOString(),country,session.currency,quantity,total);
  db.exec('COMMIT');
  }catch(e){db.exec('ROLLBACK');throw e}
  return send(res,200,{clientSecret:session.client_secret,publicKey:STRIPE_PUBLIC_KEY},{'Set-Cookie':`pet_order=${id}; HttpOnly; Secure; SameSite=Lax; Path=/api; Max-Age=86400`});
 }
 if(url.pathname==='/api/order'&&req.method==='GET'){
  if(limited(req,'orders',60))return send(res,429,{error:'Please wait a minute.'});
  const order=db.prepare('SELECT * FROM leash_orders WHERE id=?').get(token(req)||'');
  if(!order?.session||url.searchParams.get('session_id')!==order.session)return send(res,404,{error:'No checkout found in this browser.'});
  const s=await stripe.checkout.sessions.retrieve(order.session);
  if(!matches(s,order))throw Error('Order mismatch');
  record(order,s);
  const card=db.prepare('SELECT num FROM fulfillment WHERE oid=?').get(order.id);
  return send(res,200,{reference:card?ref(card):null,parcel:db.prepare("SELECT label,fee FROM parcels WHERE oid=?").get(order.id),country:order.country,quantity:order.quantity,total:order.total,currency:order.currency,paymentStatus:s.payment_status,confirmed:!!card,mode});
 }
 send(res,404,{error:'Not found'});
}catch(e){if(e.type?.startsWith('Stripe')||req.url.startsWith('/api/stripe/webhook'))incident('stripe');console.error('Request failed:',e.type||e.name);send(res,500,{error:'Checkout is temporarily unavailable. Please try again.'});}}).listen(Number(PORT),'127.0.0.1',()=>console.log(mode+' checkout listening'));
