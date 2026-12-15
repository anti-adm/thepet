import {ref} from './orders.mjs';
import {minor} from '../dist/catalog.mjs';

const escape=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const site='https://westieada.com';
const support='westieada@westieada.com';

export function renderMail(o,kind,preview=false){
 if(/^withdrawal:\d+$/.test(kind)&&!o.test&&o.paid&&o.email&&o.at){
  const statement='I withdraw from '+(o.whole?'my entire order':('the purchase of '+o.units+' leash'+(o.units===1?'':'es')+' in order'))+' '+ref(o)+'.';
  const lines=['Withdrawal received',statement,o.customer,o.email,'Submitted '+new Date(o.at).toISOString(),
   'We’ll contact you with the next steps. This confirms your notice of withdrawal. It does not confirm a refund.',
   'Westie Ada · '+support+' · +45 5357 5181'];
  return {subject:'Withdrawal received for '+ref(o),text:lines.join('\n\n'),
   html:'<div style="background:#fcf8f3;padding:28px;color:#442f2c;font:16px/1.6 Arial,sans-serif"><h2 style="color:#803c4d">Westie Ada</h2>'+lines.map(s=>'<p>'+escape(s)+'</p>').join('')+'</div>'};
 }
 if(!['paid','shipped'].includes(kind)||o.test||!o.paid||!o.email||!o.label||!Number.isInteger(o.fee))throw Error('Missing order details');
 const shipped=kind==='shipped';
 if(shipped&&!/^[a-zA-Z0-9-]{4,48}$/.test(o.tracking||''))throw Error('Missing tracking number');
 const code=o.currency.toUpperCase();
 const money=value=>new Intl.NumberFormat('en-GB',{style:'currency',currency:code,currencyDisplay:'code',minimumFractionDigits:0}).format(value/minor(code));
 const number=ref(o);
 const item='Hands-Free Stroller Dog Leash';
 const gls=o.label.startsWith('GLS');
 const url=gls?'https://gls-group.com/DK/en/parcel-tracking/':'https://www.postnord.dk/en/tools/track-and-trace?shipmentId='+encodeURIComponent(o.tracking||'');
 const subject=(preview?'[Preview] ':'')+(shipped?'Your order '+number+' has shipped':'Payment received for order '+number);
 const title=shipped?'Your leash is on its way':'Thank you for your order';
 const intro=shipped?'We’ve handed your parcel to '+(gls?'GLS':'PostNord')+'. Tracking may take a little time to update after the first scan.':
 'We’ve received your payment of '+money(o.total)+'. We’ll email you a tracking number when your parcel leaves Denmark.';
 const warning=preview?'Preview only. No payment or shipment was made.':'';
 const details=shipped?[['Delivery',o.label],['Tracking number',o.tracking]]:
 [['Leash × '+o.quantity,money(o.total-o.fee)],[o.label,money(o.fee)],['Total paid',money(o.total)]];
 const address=[o.recipient,o.address].filter(Boolean).join(', ');
 const help='Questions about your order? Reply to this email and include '+number+'.';
 const returns='To cancel before dispatch or request a return within 14 days of delivery, reply to this email. For a change of mind, you cover return postage. If your item is faulty, contact us for help.';
 const action=gls?'Track with GLS':'Track with PostNord';
 const text=[warning,'Westie Ada · '+number,title,intro,item+' · Orange & black × '+o.quantity,
 ...details.map(row=>row.join(' — ')),shipped?action+'\n'+url:'',address?'Deliver to\n'+address:'',help,support,'Withdraw from contract here: '+site+'/returns.html',
 shipped?'':returns,'Delivery, returns & privacy\n'+site+'/policies.html'].filter(Boolean).join('\n\n');
 const html=`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;background:#fcf8f3;color:#442f2c;font:16px/1.55 Arial,sans-serif">
<div style="display:none;max-height:0;overflow:hidden">${escape(warning||intro)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#fffdfb;border:1px solid #eadbd7;border-radius:20px">
<tr><td align="center" style="background:#f5e8e4;padding:24px;border-radius:20px 20px 0 0">
<img src="${site}/assets/ada-logo.png" alt="" width="58" height="58" style="display:block">
<div style="font:26px Georgia,serif;color:#803c4d;margin:6px 0">Westie Ada</div>
<div style="font-size:13px;letter-spacing:2px">ORDER ${number}</div></td></tr>
<tr><td style="padding:24px;text-align:left">${warning?'<strong>'+warning+'</strong>':''}
<h1 style="font:32px/1.12 Georgia,serif;margin:0 0 16px;color:#633440">${title}</h1>
<p style="margin:0 0 24px">${escape(intro)}</p>
<strong>${item}</strong><br>Orange &amp; black · Qty ${o.quantity}
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:18px 0;table-layout:fixed">
${details.map(([label,value])=>`<tr><td style="padding:12px 0;border-top:1px solid #eadbd7">${escape(label)}</td><td align="right" style="padding:12px 0;border-top:1px solid #eadbd7;overflow-wrap:anywhere;word-break:break-word"><strong>${escape(value)}</strong></td></tr>`).join('')}</table>
${shipped?`<a href="${url}" style="display:inline-block;background:#803c4d;color:#fff;padding:13px 22px;text-decoration:none;border-radius:10px">${action}</a>`:''}
${address?`<p style="overflow-wrap:anywhere"><strong>Deliver to</strong><br>${escape(address)}</p>`:''}
<p>${help}</p>${shipped?'':'<p style="font-size:14px">'+returns+'</p>'}
<p style="font-size:14px;margin-bottom:0"><a style="color:#803c4d" href="mailto:${support}">${support}</a><br><a style="color:#803c4d" href="${site}/returns.html">Withdraw from contract here</a><br><a style="color:#803c4d" href="${site}/policies.html">Delivery, returns &amp; privacy</a></p>
</td></tr></table></td></tr></table></body></html>`;
 return {subject,html,text};
}

export async function sendMail(o,kind,env,preview=false){
 const {RESEND_API_KEY,EMAIL_FROM,EMAIL_REPLY_TO}=env;
 if(!RESEND_API_KEY||!EMAIL_FROM||!EMAIL_REPLY_TO)throw Error('Missing configuration');
 if(preview&&o.email!==support)throw Error('Invalid preview address');
 const res=await fetch('https://api.resend.com/emails',{
  method:'POST',signal:AbortSignal.timeout(15000),
  headers:{Authorization:'Bearer '+RESEND_API_KEY,'Content-Type':'application/json',
   'Idempotency-Key':'westie-ada/'+(preview?'preview/':'')+kind+'/'+o.oid},
  body:JSON.stringify({from:EMAIL_FROM,to:[o.email],reply_to:EMAIL_REPLY_TO,...renderMail(o,kind,preview)})
 });
 const result=await res.json();
 if(!res.ok||!result.id)throw Object.assign(Error('Email request failed'),{status:res.status,reason:result.name});
 return result.id;
}
