import {markets,currency,money,minor} from './catalog.mjs';
const $=id=>document.getElementById(id);
let live=false;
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
 $('due').textContent='Total · '+$('total').textContent;
 pay.textContent='Pay '+$('total').textContent+(live?'':' · Test');
}
async function status(){
 start.hidden=true;
 $('heading').textContent='Payment status';
 message.textContent='Checking your payment…';
 let data;
 for(let i=0;i<5;i++){
  data=await api('/api/order?session_id='+encodeURIComponent(query.get('session_id')));
  if(data.confirmed)break;
  await new Promise(resolve=>setTimeout(resolve,1200));
 }
 show(data.country,data.quantity,data.currency.toUpperCase(),data.total,data.parcel);
 if(data.paymentStatus==='paid'&&data.confirmed){
   if(live){
    $('heading').textContent='Thank you for your order';
    message.textContent='Payment received. Your order number is '+data.reference+'. For help, email westieada@westieada.com with this number.';
    return;
   }
   $('heading').textContent='Test payment successful';
   message.textContent='No real money was charged. This test order won’t be shipped.';
 }else message.textContent='We’re checking your payment. Please refresh this page in a moment. Do not pay again. For help, email westieada@westieada.com.';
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
 reset();start.hidden=false;
 start.oninput=e=>{if(e.target.name&&e.target.type!=='radio'||e.target===dest)reset()};
 dest.onchange=()=>{reset();try{localStorage.setItem('ada-country',country)}catch{}};
 calc.onclick=async()=>{
  $('ack').required=false;
  const phone=start.elements.phone;
  const validPhone=/^\+?[0-9]{7,15}$/.test(phone.value.replace(/[ ().-]/g,''));
  phone.setCustomValidity(validPhone?'':'Enter a mobile number with the country code.');
  phone.oninput=()=>phone.setCustomValidity('');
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
    radio.onchange=()=>{$('ack').checked=false;selected=method;total=prices[code]*quantity*minor(code)+method.fee;show(country,quantity,code,total,method)};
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
   const data=await api('/api/checkout',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:$('email').value,mode:live?'live':'sandbox',termsAccepted:live&&$('ack').checked,sandboxAcknowledged:!live&&$('ack').checked,country,quantity,currency:code,total,address,method:selected.id})});
   const stripe=Stripe(data.publicKey,{locale:'en'});
   const checkout=stripe.initCheckoutElementsSdk({clientSecret:data.clientSecret,elementsOptions:{appearance:{theme:'stripe',variables:{colorPrimary:'#803c4d',colorBackground:'#fffdfb',colorText:'#442f2c',colorDanger:'#a02d49',fontFamily:'Arial, sans-serif',fontSizeBase:'16px',borderRadius:'8px'}}}});
   const result=await checkout.loadActions();
   if(result.type==='error')throw Error(result.error.message);
   if(revision!==rev)return;
   $('heading').textContent='Payment';
   $('address').textContent=[address.name,$('email').value,address.phone,address.line1,address.line2,address.postal_code,address.city,address.state,names.of(country)].filter(Boolean).join(', ');
   const element=checkout.createPaymentElement();
   $('edit').onclick=()=>{
    element.destroy();
    form.hidden=true;start.hidden=false;
    controls.forEach(x=>x.disabled=false);
    $('heading').textContent='Delivery details';
    reset();
    $('heading').scrollIntoView({block:'start'});
   };
   $('heading').scrollIntoView({block:'start'});
   element.mount('#payment-element');
   start.hidden=true;form.hidden=false;message.textContent='';pay.disabled=false;
   form.onsubmit=async event=>{
    event.preventDefault();if(pay.disabled)return;pay.disabled=$('edit').disabled=true;message.textContent='Processing payment…';
    try{const r=await result.actions.confirm();if(r.type==='error')throw Error(r.error.message)}
    catch(err){message.textContent=err.message;pay.disabled=$('edit').disabled=false}
   };
  }catch(err){controls.forEach(x=>x.disabled=false);message.textContent=err.message;$('continue').disabled=false}
 };
}
try{
 const {mode}=await api('/api/health',{cache:'no-store'});
 if(!['sandbox','live'].includes(mode))throw Error('Checkout is temporarily unavailable.');
 live=mode==='live';
 if(!live){
  $('notice').textContent='Test mode. No charge or shipment.';
  $('consent').textContent='I’ll use a test card and sample details only.';
 }
 await (query.has('return')?status():prepare());
}catch(err){start.hidden=true;message.textContent=query.has('return')?'Unable to confirm this payment here. Please contact westieada@westieada.com before trying again.':err.message}
