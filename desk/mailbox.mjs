import {ImapFlow} from 'imapflow';
import {simpleParser} from 'mailparser';
import nodemailer from 'nodemailer';
import {createHash} from 'node:crypto';

const user='westieada@westieada.com';
const auth={user,pass:process.env.GMAIL_APP_PASSWORD};
export const configured=!!auth.pass;
const clean=v=>String(v||'').replace(/[\r\n\x00-\x1f\u202a-\u202e\u2066-\u2069]/g,' ').slice(0,512);
const fail=(msg,status=400)=>{throw Object.assign(Error(msg),{publicMessage:msg,status})};
let current=0;
async function withInbox(fn,readOnly=true){
 if(!configured)fail('Подключите рабочий аккаунт Google.',503);
 if(current>=3)fail('Почта занята. Повторите через несколько секунд.',429);
 current++;
 const client=new ImapFlow({host:'imap.gmail.com',port:993,secure:true,auth,logger:false,disableAutoIdle:true,connectionTimeout:12000,socketTimeout:20000});
 client.on('error',()=>{});
 try{
  await client.connect();
  const box=await client.mailboxOpen('INBOX',{readOnly});
  return await fn(client,box);
 }finally{current--;client.close()}
}
const meta=m=>({
 id:String(m.uid),unread:!m.flags.has('\\Seen'),answered:m.flags.has('\\Answered'),
 subject:clean(m.envelope.subject)||'Без темы',date:m.internalDate,
 name:clean(m.envelope.from?.[0]?.name),email:clean(m.envelope.from?.[0]?.address),
 to:clean(m.envelope.replyTo?.[0]?.address||m.envelope.from?.[0]?.address)
});
const fields={uid:true,envelope:true,internalDate:true,flags:true,size:true};
export async function inbox(page=0){
 return withInbox(async(c,b)=>{
  const end=b.exists-page*20,start=Math.max(1,end-19);
  const items=end>0?await c.fetchAll(start+':'+end,fields):[];
  return {rows:items.reverse().map(meta),more:start>1,page,validity:String(b.uidValidity)};
 });
}
async function message(uid,validity,body){
 return withInbox(async(c,b)=>{
  if(!/^[1-9]\d{0,10}$/.test(uid)||String(b.uidValidity)!==validity)fail('Обновите список писем.',409);
  const m=await c.fetchOne(uid,fields,{uid:true});
  if(!m)fail('Письмо недоступно.',404);
  const info=meta(m);
  if(!body)return {...info,messageId:clean(m.envelope.messageId)};
  if(m.size>4*1024*1024)return {...info,large:true};
  const source=(await c.fetchOne(uid,{source:true},{uid:true})).source;
  const parsed=await simpleParser(source,{skipImageLinks:true,skipTextToHtml:true,maxHtmlLengthToParse:500000});
  return {...info,text:(parsed.text||'').slice(0,60000),files:parsed.attachments.map(x=>clean(x.filename)||'Файл').slice(0,30)};
 });
}
export const readMail=(id,v)=>message(id,v,true);
export async function reply(db,actor,uid,{validity,to,text}){
 if(typeof text!=='string'||!text.trim()||text.length>10000)fail('Проверьте текст ответа.');
 const m=await message(uid,validity,false);
 if(m.to!==to||!(/^[a-zA-Z0-9._%+'-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/.test(to)))fail('Проверьте адрес ответа в Gmail.');
 const hash=createHash('sha256').update(JSON.stringify([validity,uid,to,text.trim()])).digest('hex');
 if(!db.prepare("INSERT OR IGNORE INTO desk_replies VALUES(?,?,?,'pending')").run(hash,actor,Date.now()).changes)
  fail('Такой ответ уже отправлялся. Проверьте отправленные в Gmail.',409);
 const transport=nodemailer.createTransport({host:'smtp.gmail.com',port:465,secure:true,auth,connectionTimeout:12000,socketTimeout:25000,disableFileAccess:true,disableUrlAccess:true});
 try{
  const mid=/^<[^<>\s]+@[^<>\s]+>$/.test(m.messageId)?m.messageId:undefined;
  await transport.sendMail({from:{name:'Westie Ada',address:user},to:{address:to,name:''},subject:/^re:/i.test(m.subject)?m.subject:'Re: '+m.subject,text:text.trim(),inReplyTo:mid,references:mid});
  db.prepare("UPDATE desk_replies SET status='sent' WHERE fingerprint=?").run(hash);
 }catch{
  fail('Не удалось подтвердить отправку. Проверьте папку «Отправленные» в Gmail.',502);
 }finally{transport.close()}
 return {sent:true};
}

export function markRead(uid,validity){
 return withInbox(async(c,b)=>{
  if(String(b.uidValidity)!==validity)fail('Обновите список писем.',409);
  await c.messageFlagsAdd(uid,['\\Seen'],{uid:true});
  return {ok:true};
 },false);
}
