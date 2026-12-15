import {createHash} from 'node:crypto';
import http from 'node:http';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {init} from '../server/orders.mjs';
import {setupAuth,begin,redeem,session} from '../server/desk-auth.mjs';
import {setup,list,detail,action} from './data.mjs';
import {inbox,readMail,reply,configured,markRead} from './mailbox.mjs';

const {DATA_DIR='/var/lib/pet-guide',DESK_PORT=8793}=process.env;
const db=new DatabaseSync(DATA_DIR+'/orders.sqlite',{open:true});
init(db);setupAuth(db);setup(db);
db.exec('CREATE TABLE IF NOT EXISTS desk_replies(fingerprint TEXT PRIMARY KEY, actor TEXT,at INTEGER,status TEXT)');
const pages=new Map([['','text/html'],['desk.css','text/css'],['desk.js','text/javascript']].map(([file,mime])=>[file,[readFileSync(new URL('public/'+(file||'index.html'),import.meta.url)),mime]]));
for(const name of ['lora','manrope'])for(const subset of ['cyrillic','latin']){
 const file=name+'-'+subset+'-wght-normal.woff2';
 pages.set(file,[readFileSync(new URL('./node_modules/@fontsource-variable/'+name+'/files/'+file,import.meta.url)),'font/woff2']);
}
const rates=new Map();
function limit(k,n,ttl=60000){
 const now=Date.now();
 for(const [a,b] of rates)if(now>b.until)rates.delete(a);
 const item=rates.get(k)||{until:now+ttl,hits:0};rates.set(k,item);
 return ++item.hits>n;
}
const origin='https://westieada.com';
const cookie=t=>'__Host-ada_desk='+t+'; Secure; HttpOnly; SameSite=Strict; Path=/; Max-Age='+(t?43200:0);
http.createServer(async(req,res)=>{
 const send=(status,out,headers={})=>{
  res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'private, no-store','Referrer-Policy':'no-referrer','X-Frame-Options':'DENY','X-Robots-Tag':'noindex, nofollow','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'self'; frame-ancestors 'none'; base-uri 'none'; object-src 'none'; form-action 'self'",...headers});
  res.end(Buffer.isBuffer(out)?out:JSON.stringify(out));
 };
 const error=(status,message)=>send(status,{error:message});
 try{
  const url=new URL(req.url,origin);
  const path=url.pathname.slice('/desk/'.length),post=req.method==='POST';
  if(!url.pathname.startsWith('/desk/')||!['GET','POST'].includes(req.method))return error(404,'Страница не найдена.');
  if(!post&&pages.has(path)){const [file,mime]=pages.get(path);return send(200,file,{'Content-Type':mime+'; charset=utf-8'})}
  if((post&&(req.headers.origin!==origin||req.headers['content-type']!=='application/json'))||req.headers['x-ada-desk']!=='1')return error(403,'Запрос отклонён.');
  const ip=(req.headers['x-forwarded-for']||req.socket.remoteAddress).split(',').at(-1).trim();
  const token=req.headers.cookie?.match(/(?:^|; *)__Host-ada_desk=([a-f0-9]{64})(?:;|$)/)?.[1];
  let data;
  if(post){
   const parts=[];let length=0;
   for await(const buf of req){length+=buf.length;if(length>48000)return error(413,'Текст слишком длинный.');parts.push(buf)}
   try{data=JSON.parse(Buffer.concat(parts).toString())}catch{}
   if(!data||typeof data!=='object')return error(400,'Проверьте данные.');
  }
  const pending=req.headers.cookie?.match(/(?:^|; *)__Host-ada_pending=([a-f0-9]{64})(?:;|$)/)?.[1];
  const pendingCookie=t=>'__Host-ada_pending='+t+'; Secure; HttpOnly; SameSite=Strict; Path=/; Max-Age='+(t?180:0);
  if(post&&path==='api/login'){
   if(limit('login'+ip,10,180000)||limit('global',80,180000))return error(429,'Попробуйте через 3 минуты.');
   if(pending)db.prepare('DELETE FROM desk_logins WHERE digest=?').run(createHash('sha256').update(pending).digest('hex'));
   const {token:t,id,number}=begin(db);
   return send(200,{id,number},{'Set-Cookie':pendingCookie(t)});
  }
  if(post&&path==='api/check'){
   if(limit('check'+ip,150))return error(429,'Повторите через минуту.');
   const {value,status}=redeem(db,pending);
   return send(200,{status},value?{'Set-Cookie':[cookie(value),pendingCookie('')]}:{});
  }
  if(post&&path==='api/logout'){session(db,token,true);return send(200,{ok:true},{'Set-Cookie':cookie('')})}
  const actor=session(db,token);
  if(!actor)return error(401,'Войдите заново.');
  if(limit('api'+actor,150))return error(429,'Повторите через минуту.');
  if(!post&&path==='api/orders')return send(200,{...list(db,url.searchParams),configured});
  const order=path.match(/^api\/orders\/(\d{1,10})$/);
  if(order){
   const n=+order[1];
   if(post&&!action(db,n,actor,data))return error(409,'Статус изменился или действие недоступно. Проверьте заказ.');
   const result=detail(db,n);
   return result?send(200,result):error(404,'Заказ не найден.');
  }
  if(!post&&path==='api/inbox')return send(200,await inbox(Math.max(0,parseInt(url.searchParams.get('page'))||0)));
  const mail=path.match(/^api\/inbox\/(\d+)$/);
  if(mail){
   if(post&&data.markRead===true)return send(200,await markRead(mail[1],data.validity));
   if(post&&limit('send'+actor,8))return error(429,'Повторите через минуту.');
   return send(200,post?await reply(db,actor,mail[1],data):await readMail(mail[1],url.searchParams.get('v')));
  }
  return error(404,'Страница не найдена.');
 }catch(e){
  if(e.publicMessage)return error(e.status,e.publicMessage);
  console.error('Desk request failed',e.name);
  return error(503,'Сервис временно недоступен. Повторите позже.');
 }
}).listen(Number(DESK_PORT),'127.0.0.1');
