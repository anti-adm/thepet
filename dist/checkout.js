import {markets,currency,money,minor} from './catalog.mjs';
const $=id=>document.getElementById(id);
const query=new URLSearchParams(location.search);
const message=$('message'), start=$('start-form'),form=$('payment-form'),pay=$('pay');
async function api(path,options){
 const r=await fetch(path,options);
 const data=await r.json();
 if(!r.ok)throw Error(data.error||'Please try again.');
 return data;
}
function show(country,quantity,code,total,parcel){
 const destination=country==='OTHER'?'International':new Intl.DisplayNames(['en'],{type:'region'}).of(country);
 $('items').textContent=destination+' · Qty '+quantity;
 $('subtotal').textContent=money((total-(parcel?.fee||0))/minor(code),code);
 $('fee').textContent=parcel?money(parcel.fee/minor(code),code):'Enter address';
 $('service').textContent=parcel?.label||'Shipping';
 $('total').textContent=parcel?money(total/minor(code),code):'—';
 $('due').textContent='Test total · '+$('total').textContent;
 pay.textContent='Pay '+$('total').textContent+' · Test';
}
async function status(){
 start.hidden=true;
 $('heading').textContent='Payment status';
 message.textContent='Checking your test payment…';
 const data=await api('/api/order?session_id='+encodeURIComponent(query.get('session_id')));
 show(data.country,data.quantity,data.currency.toUpperCase(),data.total,data.parcel);
 if(data.paymentStatus==='paid'){
   $('heading').textContent='Test payment successful';
   message.textContent='No real money was charged. This test order won’t be shipped.';
 }else message.textContent='Payment has not been confirmed. Check Stripe before trying again.';
}
async function prepare(){
 let country=query.get('country');
 const quantity=Number(query.get('quantity'));
 if(!markets.includes(country)||country==='OTHER'||!Number.isInteger(quantity)||quantity<1||quantity>40){location.replace('./');return}
 const prices=await api('prices.json',{cache:'no-store'});
 const names=new Intl.DisplayNames(['en'],{type:'region'});
 const dest=$('destination');
 for(const c of markets.filter(c=>c!=='OTHER').sort((a,b)=>names.of(a).localeCompare(names.of(b),'en')))dest.add(new Option(names.of(c),c));
 dest.value=country;
 let code,total,selected,revision=0;
 const calc=$('calculate');
 const fields=()=>Object.fromEntries(new FormData(start));
 function reset(){
  revision++;country=dest.value;code=currency(country);
  selected=null;total=prices[code]*quantity*minor(code);
  start.elements.state.required=['US','CA','AU','BR','IN','MX'].includes(country);
  $('stateLabel').textContent=start.elements.state.required?'State or province':'Region (optional)';
  $('rates').hidden=$('review').hidden=true;$('choices').replaceChildren();$('ack').checked=false;$('ack').required=false;
  $('continue').disabled=true;calc.hidden=calc.disabled=false;message.textContent='';
  show(country,quantity,code,total);
 }
 $('ack').required=false;
 reset();
 start.oninput=e=>{if(e.target.name&&e.target.type!=='radio'||e.target===dest)reset()};
 dest.onchange=()=>{reset();try{localStorage.setItem('ada-country',country)}catch{}};
 calc.onclick=async()=>{
  $('ack').required=false;
  if(!start.reportValidity())return;
  const rev=revision;calc.disabled=true;message.textContent='Checking shipping…';
  try{
   const {methods}=await api('/api/shipping',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({country,quantity,postal:fields().postal_code})});
   if(rev!==revision)return;
   if(!methods.length)throw Error('No delivery available for this address and quantity. Please change your destination or contact us.');
   message.textContent='';calc.hidden=true;$('rates').hidden=$('review').hidden=false;
   $('ack').required=true;
   for(const method of methods){
    const row=document.createElement('label'),radio=document.createElement('input'),price=document.createElement('b');
    radio.type='radio';radio.name='carrier';radio.value=method.id;
    price.textContent=money(method.fee/minor(code),code);
    row.append(radio,method.label,price);$('choices').append(row);
    radio.onchange=()=>{selected=method;total=prices[code]*quantity*minor(code)+method.fee;show(country,quantity,code,total,method)};
   }
   $('choices').querySelector('input').click();
   $('continue').disabled=false;$('rates').scrollIntoView({block:'nearest'});
  }catch(e){if(rev===revision){message.textContent=e.message;calc.disabled=false}}
 };
 start.onsubmit=async e=>{
  e.preventDefault();if(!selected)return calc.click();
  const address=fields();delete address.carrier;
  const rev=revision;
  const controls=[...start.querySelectorAll('input,select')];controls.forEach(x=>x.disabled=true);
  $('continue').disabled=true;message.textContent='Preparing your payment…';
  try{
   if(typeof Stripe!=='function')throw Error('Stripe could not load. Reload the page to try again.');
   const data=await api('/api/checkout',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:$('email').value,sandboxAcknowledged:$('ack').checked,country,quantity,currency:code,total,address,method:selected.id})});
   const stripe=Stripe(data.publicKey,{locale:'en'});
   const checkout=stripe.initCheckoutElementsSdk({clientSecret:data.clientSecret,elementsOptions:{appearance:{theme:'stripe',variables:{colorPrimary:'#803c4d',colorBackground:'#fffdfb',colorText:'#442f2c',colorDanger:'#a02d49',fontFamily:'Arial, sans-serif',fontSizeBase:'16px',borderRadius:'8px'}}}});
   const result=await checkout.loadActions();
   if(result.type==='error')throw Error(result.error.message);
   if(revision!==rev)return;
   $('heading').textContent='Payment';
   $('address').textContent=[address.name,address.line1,address.line2,address.postal_code,address.city,address.state,names.of(country)].filter(Boolean).join(', ');
   $('edit').onclick=()=>location.replace('checkout.html?country='+country+'&quantity='+quantity);
   $('heading').scrollIntoView({block:'start'});
   checkout.createPaymentElement().mount('#payment-element');
   start.hidden=true;form.hidden=false;message.textContent='';pay.disabled=false;
   form.onsubmit=async event=>{
    event.preventDefault();pay.disabled=true;message.textContent='Processing test payment…';
    try{const r=await result.actions.confirm();if(r.type==='error')throw Error(r.error.message)}
    catch(err){message.textContent=err.message;pay.disabled=false}
   };
  }catch(err){controls.forEach(x=>x.disabled=false);message.textContent=err.message;$('continue').disabled=false}
 };
}
(query.has('return')?status():prepare()).catch(err=>{start.hidden=true;message.textContent=err.message});
