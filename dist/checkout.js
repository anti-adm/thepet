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
function show(country,quantity,code,total){
 const destination=country==='OTHER'?'International':new Intl.DisplayNames(['en'],{type:'region'}).of(country);
 $('items').textContent=destination+' · Qty '+quantity;
 $('total').textContent=money(total/minor(code),code);
 pay.textContent='Pay '+$('total').textContent+' · Test';
}
async function status(){
 start.hidden=true;
 $('heading').textContent='Payment status';
 message.textContent='Checking your test payment…';
 const data=await api('/api/order?session_id='+encodeURIComponent(query.get('session_id')));
 show(data.country,data.quantity,data.currency.toUpperCase(),data.total);
 if(data.paymentStatus==='paid'){
   $('heading').textContent='Test payment successful';
   message.textContent='No real money was charged. This test order won’t be shipped.';
 }else message.textContent='Payment has not been confirmed. Check Stripe before trying again.';
}
async function prepare(){
 const country=query.get('country'),quantity=Number(query.get('quantity'));
 if(!markets.includes(country)||!Number.isInteger(quantity)||quantity<1||quantity>99){location.replace('./');return}
 const prices=await api('prices.json',{cache:'no-store'});
 const code=currency(country),total=prices[code]*quantity*minor(code);
 show(country,quantity,code,total);
 $("continue").disabled=false;
 start.onsubmit=async e=>{
  e.preventDefault();$('continue').disabled=true;message.textContent='Preparing your payment…';
  try{
   if(typeof Stripe!=='function')throw Error('Stripe could not load. Reload the page to try again.');
   const data=await api('/api/checkout',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:$('email').value,sandboxAcknowledged:$('ack').checked,country,quantity,currency:code,total})});
   const stripe=Stripe(data.publicKey,{locale:'en'});
   const checkout=stripe.initCheckoutElementsSdk({clientSecret:data.clientSecret,elementsOptions:{appearance:{theme:'stripe',variables:{colorPrimary:'#803c4d',colorBackground:'#fffdfb',colorText:'#442f2c',colorDanger:'#a02d49',fontFamily:'Arial, sans-serif',fontSizeBase:'16px',borderRadius:'8px'}}}});
   const result=await checkout.loadActions();
   if(result.type==='error')throw Error(result.error.message);
   if(country!=='OTHER')checkout.createShippingAddressElement().mount('#address');
   checkout.createPaymentElement().mount('#payment-element');
   start.hidden=true;form.hidden=false;message.textContent='';pay.disabled=false;
   form.onsubmit=async event=>{
    event.preventDefault();pay.disabled=true;message.textContent='Processing test payment…';
    try{const r=await result.actions.confirm();if(r.type==='error')throw Error(r.error.message)}
    catch(err){message.textContent=err.message;pay.disabled=false}
   };
  }catch(err){message.textContent=err.message;$('continue').disabled=false}
 };
}
(query.has('return')?status():prepare()).catch(err=>{start.hidden=true;message.textContent=err.message});
