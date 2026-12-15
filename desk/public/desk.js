const $=id=>document.getElementById(id);
const esc=v=>String(v??'').replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x]));
const paths={
 all:'M4 4h16v16H4z M8 9h8 M8 14h6',waiting:'M12 3 3 8v9l9 5 9-5V8z M3 8l9 5 9-5M12 13v9M7 6l9 5',
 packing:'M3 7h18v14H3z M2 3h20v4H2z M9 11h6',
 sent:'M2 5h12v12H7M3 17H2V5M14 9h4l4 4v4h-2M14 17h2M7 18a2 2 0 1 1-4 0 2 2 0 1 1 4 0M20 18a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
 done:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0 M8 12l3 3 5-6',hold:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0 M12 8v5M12 16v.2',
 returns:'M9 4 3 10l6 6M4 10h11a5 5 0 0 1 0 10h-3',mail:'M3 5h18v14H3z M3 6l9 7 9-7',exit:'M10 4H4v16h6 M9 12h12l-5-5M21 12l-5 5',
 shop:'M4 10v11h16V10 M2 10l3-7h14l3 7Q20 14 17 10Q14 14 12 10Q9 14 7 10Q4 14 2 10M10 21v-6h4v6',
 external:'M6 18 18 6M7 6h11v11',refresh:'M20 10a8 8 0 0 0-14-4L3 9m0-5v5h5m-4 5a8 8 0 0 0 14 4l3-3m0 5v-5h-5',
 search:'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0M15 15l6 6',next:'M9 5l7 7-7 7',close:'M5 5l14 14M19 5 5 19',menu:'M3 6h18M3 12h18M3 18h18',
 telegram:'M2 11 22 3l-4 18-7-6-4 3 1-5 9-6-10 6z'
};
const icon=k=>'<svg aria-hidden="true" viewBox="0 0 24 24"><path d="'+paths[k]+'"/></svg>';
document.querySelectorAll('[data-icon]').forEach(x=>x.innerHTML=icon(x.dataset.icon));
document.querySelectorAll('[data-brand]').forEach(x=>x.append($('brand').content.cloneNode(true)));
const names={all:'Все заказы',waiting:'Ждут отправки',packing:'В сборке',sent:'Отправлены',done:'Доставлены',hold:'На проверке',returns:'Возвраты',mail:'Почта',new:'Новая',review:'В работе',closed:'Закрыта'};
const mailStatus={'email.delivered':'Доставлено','email.failed':'Ошибка','email.complained':'Жалоба','email.bounced':'Отклонено','email.suppressed':'Заблокировано','email.delivery_delayed':'Задержка'};
const num=n=>'WA-'+String(n).padStart(5,'0');
const date=v=>new Date(v).toLocaleString('ru-RU',{timeZone:'Europe/Copenhagen',day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'});
const price=(o,value=o.total)=>new Intl.NumberFormat('ru-RU',{style:'currency',currency:o.currency.toUpperCase(),minimumFractionDigits:0}).format(value/100);
const country=new Intl.DisplayNames(['ru'],{type:'region'});
const badge=s=>'<span class="badge '+esc(s)+'">'+esc(names[s])+'</span>';
const drawer=$('drawer');
let section='all',page=0,poll,seq=0,toastTimer,selected,openId=0,busy=false,version,mailbox,logged=false,activity=Date.now();
function toast(t){
 const el=$('toast');(drawer.open?drawer:document.body).append(el);
 el.textContent=t;el.hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.hidden=true,4500);
}
function signedIn(ok){
 logged=ok;$('login').hidden=ok;$('app').hidden=!ok;
 if(!ok){
  seq++;drawer.close();$('content').replaceChildren();$('nav').replaceChildren();$('q').value='';$('stats').replaceChildren();$('pending').hidden=true;$('go').hidden=false;
  section='all';page=0;selected=null;menu(false);clearTimeout(poll);
 }
}
async function api(path,body){
 const res=await fetch('./api/'+path,{method:body?'POST':'GET',headers:{'X-Ada-Desk':'1','Content-Type':'application/json'},cache:'no-store',body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(42000)});
 const result=await res.json();
 if(res.status===401)signedIn(false);
 if(!res.ok)throw Object.assign(Error(result.error),{status:res.status});
 return result;
}
const why=e=>e.status?e.message:'Соединение прервано. Повторите попытку.';
async function check(){
 try{
  const {status}=await api('check',{});
  if(status==='pending'){poll=setTimeout(check,2000);return}
  if(status==='approved'){sessionStorage.removeItem('adaRequest');activity=Date.now();$('loginError').textContent='';await load();return}
  sessionStorage.removeItem('adaRequest');
  throw Object.assign(Error(status==='denied'?'Вход отклонён.':'Время ожидания истекло.'),{status:403});
 }catch(e){signedIn(false);$('loginError').textContent=why(e)}
}
async function start(){
 clearTimeout(poll);$('loginError').textContent='';$('go').disabled=$('again').disabled=true;
 try{
  const {id,number}=await api('login',{});
  sessionStorage.setItem('adaRequest',JSON.stringify({number,id,expires:Date.now()+180000}));
  $('link').href='https://t.me/WestiaAdaBot?start=desk_'+id;
  $('number').textContent=number;$('pending').hidden=false;$('go').hidden=true;
  poll=setTimeout(check,1800);
  $('link').click();
 }catch(e){$('loginError').textContent=why(e)}
 finally{$('go').disabled=$('again').disabled=false}
}
$('go').onclick=$('again').onclick=start;
$('logout').onclick=async()=>{try{await api('logout',{});signedIn(false)}catch(e){toast(why(e))}};
function menu(open){$('rail').classList.toggle('open',open);$('shade').hidden=!open}
$('burger').onclick=()=>menu(true);$('shade').onclick=()=>menu(false);
$('close').onclick=()=>drawer.close();
drawer.onclose=()=>{openId++;selected=null;$('detail').replaceChildren();$('toast').hidden=true};
document.addEventListener('keydown',e=>{if(e.key==='Escape')menu(false)});
for(const action of ['keydown','pointerdown','scroll'])document.addEventListener(action,()=>activity=Date.now(),{passive:true});
let timer;
$('q').oninput=()=>{page=0;clearTimeout(timer);timer=setTimeout(load,270)};
$('refresh').onclick=()=>load();
function go(key){section=key;page=0;$('q').value='';menu(false);load()}
const navKeys=['all','waiting','packing','sent','done','hold','returns','mail'];
function navigation(counts){
 $('nav').innerHTML=navKeys.map(k=>(k==='returns'?'<hr>':'')+'<button data-section="'+k+'" class="'+(k===section?'active':'')+'">'+icon(k)+names[k]+(k==='mail'?'':'<b>'+(counts[k]||0)+'</b>')+'</button>').join('');
 $('stats').hidden=section!=='all'||!!$('q').value;
 $('stats').innerHTML=['waiting','packing','sent'].map(k=>'<button class="tile" data-section="'+k+'"><span class="between">'+names[k]+icon(k)+'</span><strong>'+(counts[k]||0)+'</strong></button>').join('');
}
const empty=(k,t,extra='')=>'<div class="blank">'+icon(k)+'<h2>'+esc(t)+'</h2>'+extra+'</div>';
function orders(rows){
 const returns=section==='returns';
 if(!rows.length)return empty(section,$('q').value?'Ничего не найдено':returns?'Заявок пока нет':section==='all'?'Заказов пока нет':'Здесь пока нет заказов',section==='all'&&!$('q').value?'':'<button data-section="all" class="secondary">Все заказы</button>');
 return '<div class="row head"><span>Заказ</span><span>Покупатель</span><span>'+(returns?'Возврат':'Доставка')+'</span><span>Сумма</span><span>Статус</span></div>'+rows.map(o=>
 '<button class="row" data-order="'+o.num+'"><span><strong>'+num(o.num)+'</strong><small>'+date(o.at||o.paid)+'</small></span><span>'+esc(o.recipient||'—')+'<small>'+esc(country.of(o.country))+'</small></span><span>'+(returns?o.units+' из '+o.quantity+' шт.':esc(o.label?.split(' ')[0]||'—')+'<small>'+esc(o.tracking||o.quantity+' шт.')+'</small>')+'</span><span><strong>'+price(o)+'</strong></span><span>'+badge(returns?o.status:o.stage)+(o.pending&&!returns?'<small>Возврат</small>':'')+'</span>'+icon('next')+'</button>').join('');
}
function letters(rows){
 if(!rows.length)return empty('mail','Нет входящих писем');
 return rows.map(m=>'<button class="row mail" data-mail="'+m.id+'"><span class="'+(m.unread?'dot':'')+'"></span><span>'+esc(m.name||m.email)+'</span><span class="text">'+(m.unread?'<strong>'+esc(m.subject)+'</strong>':esc(m.subject))+'</span><span>'+date(m.date)+'</span>'+icon('next')+'</button>').join('');
}
let lastMail=0,mailBusy=false,orderInfo;
async function load(auto=false){
 const id=++seq,isMail=section==='mail';
 try{
  const d=await api('orders?'+new URLSearchParams({stage:section,page,q:$('q').value}));
  if(id!==seq)return;
  sessionStorage.removeItem('adaRequest');signedIn(true);navigation(d.counts);
  $('title').textContent=names[section];$('query').hidden=isMail;
  $('time').textContent='Обновлено в '+new Date().toLocaleTimeString('ru-RU',{hour:'2-digit',minute:'2-digit'});
  $('time').parentNode.classList.remove('offline');
  let view=d;
  if(isMail){
   if(auto&&Date.now()-lastMail<45000)return;
   if(!auto){$('content').innerHTML=empty('mail','Загружаем письма…');$('pager').replaceChildren()}
   mailBusy=true;try{view=await api('inbox?page='+page)}finally{mailBusy=false}
   if(id!==seq)return;
   mailbox=view.validity;lastMail=Date.now();
  }
  const html=isMail?letters(view.rows):orders(view.rows);
  if($('content').innerHTML!==html)$('content').innerHTML=html;
  $('pager').innerHTML=(page?'<button data-page="-1">Назад</button>':'')+(page||view.more?'<span>'+(page+1)+'</span>':'')+(view.more?'<button data-page="1">Далее</button>':'');
 }catch(e){
  if(e.status===401){
   const saved=JSON.parse(sessionStorage.getItem('adaRequest')||'null');
   if(saved?.expires>Date.now()&&/^[a-f0-9]{40}$/.test(saved.id)){
    $('link').href='https://t.me/WestiaAdaBot?start=desk_'+saved.id;
    $('number').textContent=saved.number;$('pending').hidden=false;$('go').hidden=true;
    check();
   }
   return;
  }
  if(id!==seq)return;
  if(!logged){signedIn(false);$('loginError').textContent=why(e);return}
  $('time').parentNode.classList.add('offline');$('time').textContent='Нет обновлений';
  if(!auto){$('content').innerHTML=empty(section,why(e),'<button data-retry class="secondary">Обновить</button>');$('pager').replaceChildren()}
 }
}
const block=(title,body)=>'<div class="block">'+(title?'<h3>'+esc(title)+'</h3>':'')+body+'</div>';
const btn=(a,t,soft=false)=>'<button data-act="'+a+'" class="'+(soft?'secondary':'primary')+'">'+t+'</button>';
const pair=(a,b)=>'<div class="between"><span>'+esc(a)+'</span><strong>'+esc(b)+'</strong></div>';
function render(o){
 selected=o.num;version=o.version;orderInfo=JSON.stringify([o.mail,o.notes]);
 const pending=o.returns.some(x=>x.status!=='closed');
 const next={waiting:btn('packing','Взять в сборку'),packing:'<form id="ship"><label>Трек-номер<input name="tracking" pattern="[a-zA-Z0-9\\-]{4,48}" required maxlength="48"></label><button class="primary">Подтвердить отправку</button></form>',sent:btn('done','Отметить доставленным'),hold:btn(o.tracking?'sent':'waiting','Вернуть в работу'),done:''};
 const actions=pending?'<p>Сначала обработайте заявку на возврат.</p>':next[o.stage]+(['waiting','packing','sent'].includes(o.stage)?btn('hold','На проверку',true):'');
 const cases=o.returns.map(r=>block('Возврат №'+r.id,'<div class="between">'+badge(r.status)+'<small>'+date(r.at)+'</small></div><p>'+esc(r.customer)+' · '+(r.whole?'Весь заказ':r.units+' из '+o.quantity+' шт.')+'</p>'+(r.status==='closed'?'':'<div class="inline">'+btn('return-'+r.id,r.status==='new'?'Взять в работу':'Закрыть заявку')+'</div><p class="hint">Возврат денег оформляется отдельно в Stripe.</p>'))).join('');
 const changes=o.history.map(h=>'<div class="line">'+esc(names[h.stage]||({review:'Возврат в работе',closed:'Возврат закрыт'}[h.stage.split(':')[1]]||'Запрошен возврат'))+'<small> · '+date(h.at)+' · '+esc(h.actor)+'</small></div>').join('');
 const mail=o.mail.map(m=>pair(m.target==='paid'?'Оплата':m.target==='shipped'?'Отправка':'Возврат',mailStatus[m.status]||(m.accepted?'Передано Resend':m.failed?'Ошибка отправки':'В очереди'))).join('');
 $('detail').innerHTML='<div class="between">'+badge(o.stage)+'<small>'+date(o.paid)+' · Дания</small></div>'+cases+
 block('', '<div class="product"><img src="/assets/leash-1.webp" alt="">Hands-Free Stroller Dog Leash × '+o.quantity+'</div>'+pair('Товар',price(o,o.total-(o.fee||0)))+pair(o.label||'Доставка',price(o,o.fee||0))+pair('Оплачено',price(o))+(o.payment?'<p><a target="_blank" rel="noopener" href="https://dashboard.stripe.com/payments/'+encodeURIComponent(o.payment)+'">Платёж в Stripe</a></p>':''))+
 block('Получатель','<p>'+esc(o.recipient)+'</p><p>'+esc(o.address)+'</p><p>'+esc(o.phone)+'</p><p>'+esc(o.email)+'</p><p>'+esc(o.grams||500*o.quantity)+' г · '+esc(o.label)+'</p>'+(o.tracking?'<p>Трек · <b>'+esc(o.tracking)+'</b></p>':'')+'<div class="inline">'+btn('copy','Скопировать адрес',true)+'</div><div class="inline">'+actions+'</div>')+
 (mail?block('Письма',mail):'')+
 block('Заметки команды',o.notes.map(x=>'<div class="line text">'+esc(x.text)+'<br><small>'+date(x.at)+'</small></div>').join('')+'<form id="note"><label><textarea name="text" rows="2" required maxlength="1500" placeholder="Добавить заметку"></textarea></label><button class="secondary">Сохранить</button></form>')+
 block('История',changes+'<div class="line">Оплачен <small> · '+date(o.paid)+'</small></div>');
 $('note').onsubmit=e=>{e.preventDefault();save({action:'note',text:e.target.elements.text.value})};
 if($('ship'))$('ship').onsubmit=e=>{e.preventDefault();const track=e.target.elements.tracking.value;if(confirm('Подтвердить отправку '+num(o.num)+'? Покупатель получит письмо с треком '+track+'.'))save({action:'sent',track})};
 $('detail').onclick=async e=>{
  const a=e.target.closest('[data-act]')?.dataset.act;if(!a)return;
  if(a==='copy'){try{await navigator.clipboard.writeText([o.recipient,o.address,o.phone].filter(Boolean).join('\n'));toast('Адрес скопирован')}catch{toast('Скопируйте адрес вручную')}return}
  if(a.startsWith('return-')){
   const r=o.returns.find(x=>x.id===+a.split('-')[1]);
   if(r.status!=='review'||confirm('Закрыть заявку? Это не вернёт деньги и не снимет заказ с проверки.'))save({action:'return',id:r.id,from:r.status});
  }else if(a!=='done'||confirm('Заказ доставлен покупателю?'))save({action:a});
 };
}
async function save(data){
 if(busy)return;busy=true;const id=openId;
 try{
  const o=await api('orders/'+selected,{...data,version});
  if(id===openId){render(o);toast('Сохранено')}
  load();
 }catch(e){if(id===openId){if(e.status===409)await openOrder(selected);toast(why(e))}}
 finally{busy=false}
}
function openPanel(title){
 $('caption').textContent=title;$('detail').textContent='Загрузка…';$('detail').onclick=null;selected=null;
 if(!drawer.open)drawer.showModal();drawer.scrollTop=0;return ++openId;
}
async function openOrder(n){
 const id=openPanel(num(n));
 try{const o=await api('orders/'+n);if(id===openId)render(o)}
 catch(e){if(id===openId)$('detail').textContent=why(e)}
}
async function openMail(uid){
 const id=openPanel('Письмо'),validity=mailbox;
 try{
  const m=await api('inbox/'+uid+'?v='+encodeURIComponent(validity));
  if(id!==openId)return;
  $('detail').innerHTML=block(m.subject,'<p>'+esc(m.name)+' &lt;'+esc(m.email)+'&gt;</p><small>'+date(m.date)+'</small><div class="line text mailBody">'+esc(m.text||'Текст доступен в Gmail.')+'</div>'+(m.files?.length?'<p>Вложения · '+esc(m.files.join(', '))+'</p>':'')+'<p><a href="https://mail.google.com/mail/u/?authuser=westieada%40westieada.com#inbox" target="_blank" rel="noopener">Открыть Gmail</a></p>')+
  block('Ответ','<form id="reply"><label>Кому · '+esc(m.to)+'<textarea required name="text" maxlength="10000" rows="6"></textarea></label><button class="primary">Отправить</button></form>');
  if(m.unread){
   const b=document.createElement('button');b.className='secondary';b.textContent='Отметить прочитанным';
   $('detail').firstChild.append(b);
   b.onclick=async()=>{
    b.disabled=true;
    try{await api('inbox/'+uid,{validity,markRead:true});b.remove();load()}
    catch(e){toast(why(e));b.disabled=false}
   };
  }
  $('reply').onsubmit=async e=>{
   e.preventDefault();const f=e.target,b=f.querySelector('button');
   if(b.disabled||!confirm('Отправить ответ на '+m.to+'?'))return;
   b.disabled=true;
   try{await api('inbox/'+uid,{validity,to:m.to,text:f.elements.text.value});if(openId===id)f.textContent='Ответ отправлен.'}
   catch(e){toast(why(e));b.disabled=false}
  };
 }catch(e){if(id===openId)$('detail').textContent=why(e)}
}
$('app').onclick=e=>{
 const b=e.target.closest('button');if(!b)return;
 const d=b.dataset;
 if(d.section)go(d.section);
 if(d.page){page+=+d.page;load();window.scrollTo(0,0)}
 if(d.order)openOrder(+d.order);
 if(d.mail)openMail(d.mail);
 if('retry' in d)load();
};
async function refresh(){
 if(!logged||document.hidden||busy||mailBusy)return;
 if(Date.now()-activity>3500000){$('logout').click();return}
 load(true);
 if(selected&&drawer.open){
  const id=openId;
  try{
   const o=await api('orders/'+selected);
   if(id!==openId||busy||o.version<version)return;
   const changed=o.version!==version;
   if(!changed&&(orderInfo===JSON.stringify([o.mail,o.notes])||drawer.querySelector('input:focus,textarea:focus')))return;
   const note=$('note')?.elements.text.value,track=$('ship')?.elements.tracking.value;
   render(o);if(note)$('note').elements.text.value=note;
   if(track&&$('ship'))$('ship').elements.tracking.value=track;
   if(changed)toast('Статус заказа изменился');
  }catch{}
 }
}
setInterval(refresh,8000);
document.addEventListener('visibilitychange',refresh);
window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()});
load();
