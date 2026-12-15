import {claim,decide,setupAuth} from './desk-auth.mjs';
import {advanceReturn} from './returns.mjs';
import {DatabaseSync} from 'node:sqlite';
import {setTimeout as wait} from 'node:timers/promises';
import {admins,init,change,amount,states,ref} from './orders.mjs';
const {ADA_BOT_TOKEN,DATA_DIR='/var/lib/pet-guide'}=process.env;
if(!admins.length||!ADA_BOT_TOKEN)throw Error('Missing bot settings');
const db=new DatabaseSync(DATA_DIR+'/orders.sqlite');
init(db);
setupAuth(db);
function access(id){
 return send(id,'Westie Ada',[[{text:'Открыть панель',url:'https://westieada.com/desk/'}]]);
}
const get=(sql,...p)=>db.prepare(sql).get(...p),run=(sql,...p)=>db.prepare(sql).run(...p);
const card=n=>get('SELECT * FROM cards WHERE num=?',n);
const state=k=>get('SELECT v FROM bot_state WHERE k=?',k)?.v;
const set=(k,v)=>run('INSERT OR REPLACE INTO bot_state VALUES(?,?)',k,String(v));
async function post(url,data,headers={}){
 const r=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json',...headers},body:JSON.stringify(data),signal:AbortSignal.timeout(35000)});
 const body=await r.json();
 if(!r.ok||body.ok===false)throw Object.assign(Error(),{status:r.status,retry:body.parameters?.retry_after});
 return body;
}
async function tg(method,data){return (await post('https://api.telegram.org/bot'+ADA_BOT_TOKEN+'/'+method,data)).result}
const button=(text,callback_data)=>({text,callback_data});
const menu=button('Все разделы','menu');
const send=(chat_id,text,rows=[])=>tg('sendMessage',{chat_id,text,protect_content:true,link_preview_options:{is_disabled:true},reply_markup:{inline_keyboard:rows}});
const clean=x=>String(x||'—').replace(/[\x00-\x1f\u202a-\u202e\u2066-\u2069]/g,' ').slice(0,320);
const returnStatus={new:'Новая',review:'В работе',closed:'Закрыта'};
function returnList(id,page=0){
 if(!Number.isSafeInteger(page)||page<0)return home(id);
 const items=db.prepare("SELECT * FROM withdrawals ORDER BY status='closed',id DESC LIMIT 7 OFFSET ?").all(page*6);
 const rows=items.slice(0,6).map(w=>[button(ref(w)+' · '+returnStatus[w.status]+' · '+w.units+' шт.','case:'+w.id)]);
 const pages=[];
 if(page)pages.push(button('Назад','returns:'+(page-1)));
 if(items.length>6)pages.push(button('Далее','returns:'+(page+1)));
 if(pages.length)rows.push(pages);
 return send(id,items.length?'Возвраты · сначала открытые':'Пока нет заявок на возврат',[...rows,[menu]]);
}
function returnCard(id,n){
 const w=get('SELECT * FROM withdrawals WHERE id=?',n);
 if(!w)return returnList(id);
 const o=card(w.num);
 const rows=[[button('Открыть заказ','view:'+w.num)]];
 if(w.status==='new')rows.push([button('Взять в работу','review:'+n)]);
 if(w.status==='review')rows.push([button('Закрыть заявку','closecase:'+n)]);
 return send(id,['Возврат · '+ref(w)+' · '+returnStatus[w.status],
  new Date(w.at).toLocaleString('ru-RU',{timeZone:'Europe/Copenhagen'})+' (Дания)',
  (w.whole?'Весь заказ':'Часть заказа')+' · '+w.units+' из '+o.quantity+' шт.',
  'Сумма заказа · '+amount(o),'Проверьте возврат в Stripe. Бот не переводит деньги.'].join('\n'),[...rows,[button('Все возвраты','returns:0'),menu]]);
}
function search(id,text){
 const q=text.trim().toLowerCase();
 if(q.length<3||q.length>254)return send(id,'Введите минимум три символа имени или email.',[[menu]]);
 const found=db.prepare('SELECT * FROM cards WHERE test=0 AND (instr(lower(email),?) OR instr(lower(recipient),?) OR instr(lower(tracking),?)) ORDER BY num DESC LIMIT 10').all(q,q,q);
 return send(id,found.length?'Заказы · до 10 последних совпадений':'Нет совпадений',[...found.map(o=>[button(ref(o)+' · '+amount(o)+' · '+states[o.stage],'view:'+o.num)]),[menu]]);
}
function home(id){
 const count=s=>get('SELECT count(*) n FROM fulfillment WHERE test=0 AND stage=?',s).n;
 return send(id,'Westie Ada · Заказы\nВыберите раздел или отправьте номер вида WA-00001.',[
 ...Object.entries(states).map(([k,v])=>[button(v+' · '+count(k),'list:'+k+':0')]),
 [button('Все заказы','list:all:0'),button('Сводка','stats')],[button('Возвраты · '+get("SELECT count(*) n FROM withdrawals WHERE status!='closed'").n,'returns:0'),button('Поиск','search')],[button('Войти в панель','desk'),button('Архив тестов','list:tests:0')] ]);
}
function list(id,key,page){
 if(!(Object.hasOwn(states,key)||key==='all'||key==='tests')||!Number.isSafeInteger(page)||page<0)return home(id);
 const orders=db.prepare("SELECT * FROM cards WHERE test=? AND (stage=? OR ? IN ('all','tests')) ORDER BY num DESC LIMIT 7 OFFSET ?").all(+(key==='tests'),key,key,page*6);
 const rows=orders.slice(0,6).map(o=>[button((o.test?'ТЕСТ · ':'')+ref(o)+' · '+amount(o)+' · '+o.country,'view:'+o.num)]);
 const pages=[];
 if(page)pages.push(button('Назад','list:'+key+':'+(page-1)));
 if(orders.length>6)pages.push(button('Далее','list:'+key+':'+(page+1)));
 if(pages.length)rows.push(pages);
 return send(id,(states[key]||(key==='tests'?'Архив тестов':'Все заказы'))+(orders.length?'':' · пока пусто'),[...rows,[menu]]);
}
function show(id,o,fresh=false,details=false,message_id=null){
 const action=(title,key)=>button(title,key+':'+o.num+':'+o.version);
 const rows=[];
 const request=get("SELECT id FROM withdrawals WHERE num=? AND status!='closed' ORDER BY id DESC LIMIT 1",o.num);
 if(request)rows.push([button('Открыть возврат','case:'+request.id)]);
 if(!o.test&&!request){
 if(o.stage==='waiting')rows.push([action('Взять в сборку','packing')]);
 if(o.stage==='packing')rows.push([action('Ввести трек-номер','track')]);
 if(o.stage==='sent')rows.push([action('Отметить доставленным','done')]);
 if(o.stage==='hold')rows.push([action('Вернуть в работу',o.tracking?'sent':'waiting')]);
 else if(o.stage!=='done')rows.push([action('На проверку','hold')]);
 }
 rows.push([action(details?'Скрыть контакты':'Адрес и контакты',details?'view':'details'),action('Обновить','view')],[menu]);
 const parcel=get('SELECT * FROM parcels WHERE oid=?',o.oid);
 const mail=db.prepare("SELECT target,result,error,tries,status FROM deliveries LEFT JOIN mail_events ON mail_events.id=deliveries.result WHERE num=? AND channel='email' ORDER BY target").all(o.num);
 const mailStatus=mail.map(j=>(j.target==='paid'?'Оплата':j.target==='shipped'?'Отправка':'Возврат')+' — '+(j.status==='email.delivered'?'доставлено':j.status?j.status:j.result?'передано Resend':j.tries>=24?'ошибка':j.error?'повторная попытка':'в очереди')).join(' · ');
 const text=[request?'Есть открытая заявка на возврат':'',o.test?'ТЕСТ · НЕ ОТПРАВЛЯТЬ':'Westie Ada',(fresh?'Новый заказ · ':'')+ref(o),'Оплачено · '+amount(o),
 'Hands-Free Stroller Dog Leash × '+o.quantity,'Оранжевый с чёрным · катушка и крепление',
 parcel?'Товар: '+amount({...o,total:o.total-parcel.fee})+' · Доставка: '+amount({...o,total:parcel.fee}):'',
 parcel?parcel.label+' · '+parcel.grams+' г · из '+parcel.origin:'',
 'Страна: '+o.country,'Статус: '+states[o.stage],new Date(o.paid).toLocaleString('ru-RU',{timeZone:'Europe/Copenhagen'})+' (Дания)',
 o.tracking?'Трек: '+o.tracking:'',mailStatus?'Письма: '+mailStatus:'',
 details?['Контакты получателя',clean(o.recipient),clean(o.address),clean(o.email),clean(get('SELECT phone FROM contacts WHERE oid=?',o.oid)?.phone)].join('\n'):''].filter(Boolean).join('\n');
 if(message_id)return tg('editMessageText',{chat_id:id,message_id,text,link_preview_options:{is_disabled:true},reply_markup:{inline_keyboard:rows}});
 return send(id,text,rows);
}
async function update(u){
 const cb=u.callback_query,m=cb?.message||u.message,id=String((cb||m)?.from?.id);
 if(!admins.includes(id)||m?.chat?.type!=='private'||String(m.chat.id)!==id)return;
 if(cb)await tg('answerCallbackQuery',{callback_query_id:cb.id}).catch(()=>{});
 const text=m.text?.trim()||'';
 const [cmd,param,v]=cb?.data?.split(':')||[];
 const request=text.match(/^\/start(?:@\w+)? desk_([a-f0-9]{40})$/);
 if(!cb&&request){
  const number=claim(db,request[1],id);
  if(!number)return send(id,'Ссылка устарела. Начните вход на сайте заново.');
  return send(id,'Вход в Westie Ada · '+number+'\nРазрешайте доступ к заказам и почте, только если сами открыли westieada.com/desk/ и номер совпадает.',[[button('Разрешить','approve:'+request[1]),button('Отклонить','deny:'+request[1])]]);
 }
 if(cmd==='approve'||cmd==='deny'){
  const ok=decide(db,param,id,cmd==='approve');
  return tg('editMessageText',{chat_id:id,message_id:m.message_id,text:!ok?'Запрос уже обработан или истёк.':cmd==='approve'?'Вход разрешён. Вернитесь в браузер.':'Вход отклонён.',reply_markup:{inline_keyboard:[]}});
 }
 if(text==='/logout'&&!cb){
  run('DELETE FROM desk_sessions WHERE actor=?',id);
  run('DELETE FROM desk_logins WHERE actor=?',id);
  return send(id,'Ваши сеансы панели завершены.');
 }
 const searching=state('search'+id);
 if(searching)set('search'+id,'');
 if(searching&&!cb&&!text.startsWith('/')){
  const n=text.match(/^(?:WA-)?(\d{1,10})$/i)?.[1];
  if(n&&card(+n))return show(id,card(+n));
  return search(id,text);
 }
 const pending=state('track'+id);
 if(!cb&&pending&&!text.startsWith('/')){
 const [num,version]=pending.split(':');
 const o=card(+num);
 if(!/^[A-Za-z0-9-]{4,48}$/.test(text))return send(id,'Введите трек-номер латиницей и цифрами или нажмите /cancel.');
 if(!o?.test&&o?.stage==='packing'&&o.version===+version){
 set('track'+id,'');set('draft'+id,num+':'+version+':'+text);
 return send(id,ref(o)+' · '+text+'\nПодтвердить отправку? Покупателю уйдёт письмо с трек-номером.',[ [button('Да, отправлен','ship:'+num+':'+version+':'+text)],[menu] ]);
 }
 }
 set('track'+id,'');
 if(!cb){
 if(text.startsWith('/start')&&Date.now()/1000-m.date>86400)return;
 if(text.startsWith('/start'))run("UPDATE deliveries SET due=?,tries=0 WHERE channel='telegram' AND target=? AND result IS NULL",Date.now(),id);
 const n=text.match(/^(?:WA-)?(\d{1,10})$/i)?.[1];
 if(n)return card(+n)?show(id,card(+n)):send(id,'Заказ не найден.',[[menu]]);
 if(text==='/desk'&&Date.now()/1000-m.date<180)return access(id);
 if(text==='/waiting')return list(id,'waiting',0);
 if(text==='/returns')return returnList(id);
 if(text.startsWith('/find '))return search(id,text.slice(6));
 if(text==='/sent')return list(id,'sent',0);
 return home(id);
 }
 if(cmd==='desk')return access(id);
 if(cmd==='search'){set('search'+id,'1');return send(id,'Введите номер заказа, трек-номер, имя или email. Отмена — /cancel.',[[menu]])}
 if(cmd==='returns')return returnList(id,+param);
 if(cmd==='case')return returnCard(id,+param);
 if(cmd==='review'||cmd==='closed'){
  advanceReturn(db,+param,id,cmd==='review'?'new':'review');
  return returnCard(id,+param);
 }
 if(cmd==='closecase')return send(id,'Закрыть заявку после обработки? Денежный возврат оформляется отдельно через Stripe. Заказ останется в текущем статусе.',[[button('Закрыть','closed:'+param),button('Назад','case:'+param)]]);
 if(cmd==='menu')return home(id);
 if(cmd==='list')return list(id,param,+v);
 if(cmd==='stats'){
 const rows=db.prepare('SELECT test,currency,count(*) n,sum(quantity) q,sum(total) total FROM cards WHERE test=0 GROUP BY test,currency').all();
 const failures=get('SELECT count(*) n FROM deliveries JOIN cards USING(num) WHERE cards.test=0 AND result IS NULL AND error IS NOT NULL').n;
 return send(id,['Оплаченные заказы · за всё время',...rows.map(r=>(r.test?'Тест · ':'')+r.n+' заказов · '+r.q+' шт. · '+amount(r)),'Ошибок уведомлений: '+failures].join('\n'),[[menu]]);
 }
 const o=card(+param);
 if(!o)return home(id);
 if(cmd==='details'||cmd==='view'){
 if(cmd==='view'&&m.text?.includes('Контакты получателя'))await tg('deleteMessage',{chat_id:id,message_id:m.message_id}).catch(()=>{});
 return show(id,o,false,cmd==='details');
 }
 if(o.test||+v!==o.version)return show(id,o);
 if(cmd==='track'&&o.stage==='packing'){
 set('track'+id,o.num+':'+o.version);
 return send(id,ref(o)+' · Введите трек-номер. Отмена — /cancel.');
 }
 let track=null;
 if(cmd==='ship'){
 if(state('draft'+id)!==cb.data.slice(5))return show(id,o);
 track=cb.data.split(':')[3];
 }
 if(get("SELECT 1 FROM withdrawals WHERE num=? AND status!='closed'",o.num))return show(id,o);
 if(cmd==='sent'&&o.stage!=='hold')return show(id,o);
 const changed=change(db,o,id,cmd==='ship'?'sent':cmd,track);
 const latest=card(o.num);
 if(changed){
 const messages=db.prepare("SELECT target,result FROM deliveries WHERE num=? AND channel='telegram' AND result IS NOT NULL").all(o.num);
 await Promise.allSettled(messages.filter(x=>admins.includes(x.target)&&Number(x.result)).map(x=>show(x.target,latest,false,false,Number(x.result))));
 }
 return show(id,latest);
}
async function deliver(job){
 const o=card(job.num);
 const keys=[job.num,job.channel,job.target];
 try{
 if(!admins.includes(job.target))return run("UPDATE deliveries SET result='removed' WHERE num=? AND channel=? AND target=?",...keys);
 const [type,event]=job.channel.split(':');
 if(type==='refresh'){
  const source=get("SELECT result FROM deliveries WHERE num=? AND channel='telegram' AND target=?",job.num,job.target);
  if(Number(source?.result)){
   try{await show(job.target,o,false,false,Number(source.result))}
   catch(e){if(e.status!==400)throw e}
  }
  run("UPDATE deliveries SET result='updated',error=NULL WHERE num=? AND channel=? AND target=?",...keys);
  return;
 }
 const result=(await (type==='withdrawal'?returnCard(job.target,+event):
  type==='bounce'?send(job.target,'Проверьте доставку письма · '+ref(o)+' · '+event,[[button('Открыть заказ','view:'+o.num)]]):
  type==='stripe'?send(job.target,'Stripe · '+ref(o)+' · '+event,[[button('Проверить заказ','view:'+o.num)]]):
  show(job.target,o,true))).message_id;
 run('UPDATE deliveries SET result=?,error=NULL WHERE num=? AND channel=? AND target=?',String(result),...keys);
 }catch(e){
 const delay=Math.max(e.retry||0,Math.min(3600,15*2**job.tries));
 run('UPDATE deliveries SET tries=tries+1,error=?,due=? WHERE num=? AND channel=? AND target=?',String(e.status||'network'),Date.now()+delay*1000,...keys);
 }
}
async function queue(){
 for(;;){
 const jobs=db.prepare("SELECT * FROM deliveries WHERE (channel='telegram' OR channel LIKE 'refresh:%' OR channel LIKE 'withdrawal:%' OR channel LIKE 'stripe:%' OR channel LIKE 'bounce:%') AND result IS NULL AND due<=? AND tries<12 ORDER BY due LIMIT 4").all(Date.now());
 await Promise.all(jobs.map(deliver));
 await wait(1100);
 }
}
async function poll(){
 for(;;)try{
 const updates=await tg('getUpdates',{offset:Number(state('offset')||0),timeout:23,allowed_updates:['message','callback_query']});
 for(const u of updates){
 try{await update(u)}catch(e){console.error('Bot update failed',e.status||e.name)}
 set('offset',u.update_id+1);
 }
 }catch(e){console.error('Polling failed',e.status||e.name);await wait(5000)}
}
await Promise.all([queue(),poll()]);
