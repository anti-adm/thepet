const $=id=>document.getElementById(id);
const form=$('withdraw'),review=$('reviewReturn'),confirm=$('confirm'),back=$('back');
function step(title){
 $('step').textContent=title;
 $('step').focus();
 $('message').textContent='';
}
form.elements.scope.onchange=()=>{
 $('units').hidden=form.elements.scope.value==='all';
 form.elements.units.disabled=$('units').hidden;
};
form.elements.scope.onchange();
let payload;
form.onsubmit=event=>{
 event.preventDefault();
 const data=Object.fromEntries(new FormData(form));
 const order='WA-'+String(Number(data.order.replace(/^wa-/i,''))).padStart(5,'0');
 const units=data.scope==='all'?null:Number(data.units);
 payload={order,units,name:data.name.trim(),email:data.email.trim(),confirmed:true};
 if(!payload.name){$('message').textContent='Enter your full name.';return}
 $('statement').textContent='I withdraw from '+(units===null?'my entire order':('the purchase of '+units+' leash'+(units===1?'':'es')+' in order'))+' '+order+'.';
 $('identity').textContent=payload.name+' · '+payload.email;
 form.hidden=true;review.hidden=false;step('Check your details');
};
back.onclick=()=>{review.hidden=true;form.hidden=false;step('Your order')};
confirm.onclick=async()=>{
 if(confirm.disabled)return;
 confirm.disabled=back.disabled=true;
 $('message').textContent='Submitting…';
 try{
  const response=await fetch('/api/withdraw',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
  if(!response.ok)throw Error(response.status===429?'Too many attempts. Please wait a minute or email us.':'We couldn’t submit the form. Please email westieada@westieada.com.');
  review.hidden=true;step('Request submitted');
  $('message').textContent='If the details match a paid order, we’ll email you a confirmation. If you don’t receive it shortly, check your spam folder or contact westieada@westieada.com. No refund has been issued yet.';
 }catch(error){$('message').textContent=error.message;confirm.disabled=back.disabled=false}
};
