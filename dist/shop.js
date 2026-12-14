const $ = id => document.getElementById(id);
const thumbs = [...document.querySelectorAll('.thumb')];
let index = 0, quantity = 1;
function slide(i) {
  index = (i + thumbs.length) % thumbs.length;
  thumbs.forEach((b,n) => b.setAttribute('aria-pressed', n === index));
  const img = thumbs[index].firstElementChild;
  for (const target of [$('hero'), $('light').querySelector('img')]) {
    target.src = img.src;
    target.alt = img.alt;
  }
}
thumbs.forEach((b,i) => b.onclick = () => slide(i));
document.querySelectorAll('[data-step]').forEach(b => b.onclick = () => slide(index + Number(b.dataset.step)));
$('zoom').onclick = () => {slide(index); $('light').showModal()};
document.querySelectorAll('dialog').forEach(d => {
  d.querySelector('.close').onclick = () => d.close();
  d.onclick = e => {const r=d.getBoundingClientRect(); if(e.target===d && (e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)) d.close()};
});
document.addEventListener('keydown', e => {
  if (($('light').open || document.activeElement.closest('.gallery')) && ['ArrowLeft','ArrowRight'].includes(e.key))
    slide(index + (e.key === 'ArrowLeft' ? -1 : 1));
});
for(const el of [$('hero'), $('light').querySelector('img')]) {
  let x,y;
  el.ontouchstart = e => {x=e.touches[0].clientX;y=e.touches[0].clientY};
  el.ontouchend = e => {
    const dx=e.changedTouches[0].clientX-x;
    if(Math.abs(dx)>50 && Math.abs(dx)>Math.abs(e.changedTouches[0].clientY-y)) slide(index-Math.sign(dx));
  };
}
const names = new Intl.DisplayNames(['en'],{type:'region'});
const countries = 'DK GB US CA AU NZ SE NO IS CH LI DE AT BE BG CY CZ EE ES FI FR GR HR HU IE IT LT LU LV MT NL PL PT RO SI SK AD MC SM VA ME TR JP CN HK ID IL IN KR MX MY PH SG TH ZA BR'.split(' ');
countries.sort((a,b)=>names.of(a).localeCompare(names.of(b),'en'));
for(const c of countries) $('market').add(new Option(names.of(c),c));
$('market').add(new Option('Other destination','OTHER'));
const currency = {DK:'DKK',GB:'GBP',US:'USD',CH:'CHF',LI:'CHF',CZ:'CZK',SE:'SEK',NO:'NOK',IS:'ISK',HU:'HUF',PL:'PLN',RO:'RON',CA:'CAD',AU:'AUD',NZ:'NZD',TR:'TRY',JP:'JPY',CN:'CNY',HK:'HKD',ID:'IDR',IL:'ILS',IN:'INR',KR:'KRW',MX:'MXN',MY:'MYR',PH:'PHP',SG:'SGD',TH:'THB',ZA:'ZAR',BR:'BRL',OTHER:'DKK'};
const gls = new Map();
for(const [rate,list] of [[59,'DK'],[125,'BE NL LU PL SE DE'],[150,'FI FR CZ AT'],[205,'BG EE IE IT HR LV LT PT RO SK SI ES HU']])
  list.split(' ').forEach(c=>gls.set(c,rate));
let saved;
try {saved=localStorage.getItem('ada-country')} catch {}
const valid=c=>countries.includes(c)||c==='OTHER';
let country=valid(saved)?saved:'DK', rates={DKK:1}, message;
function render(){
  const name=country==='OTHER'?'Other destination':names.of(country);
  const code=currency[country]||'EUR';
  const unit=rates[code]?code:'DKK';
  const money=n=>unit==='DKK'?n+' DKK':new Intl.NumberFormat('en-GB',{style:'currency',currency:unit}).format(n*rates[unit]/rates.DKK);
  $('region').querySelector('span').textContent=name+' · '+unit;
  $('price').textContent=money(300*quantity);
  $('base').textContent=(unit==='DKK'?'':'≈ '+300*quantity+' DKK')+(quantity>1?' · '+money(300)+' each':'');
  $('quick').querySelector('span').textContent=money(300*quantity);
  $('other').hidden=country!=='OTHER';
  $('quantity').textContent=quantity;
  $('minus').disabled=quantity===1;
  $('plus').disabled=quantity===99;
  const rate=gls.get(country);
  $('quote').textContent=rate && quantity===1
    ? 'GLS to '+name+' · '+money(rate)+' for up to 1 kg. Estimated total '+money(300+rate)+'.'
    : country==='OTHER'?'Send your country and postal code for a shipping quote.':'Request a shipping quote for '+name+' with your order.';
  $('subtotal').textContent=quantity+' × 300 DKK · '+money(300*quantity);
  $('destination').textContent=$('quote').textContent;
  message=['Hello Westie Ada,','','I’d like to order the Hands-Free Stroller Dog Leash in orange and black.','Quantity: '+quantity,'Subtotal: '+300*quantity+' DKK','Destination: '+(country==='OTHER'?$('custom').value.trim():name)+' '+$('postal').value.trim(),'','Could you confirm the shipping cost and total before payment?'].join('\n');
  $('email').href='mailto:westieada@westieada.com?subject=Stroller%20leash%20order&body='+encodeURIComponent(message);
  $('copy').textContent='Copy order details';
}
$('minus').onclick=()=>{quantity--;render()};
$('plus').onclick=()=>{quantity++;render()};
$('change').onclick=$('region').onclick=()=>{$('market').value=country;$('country').showModal()};
$('apply').onclick=()=>{
  saved=country=$('market').value;
  try {localStorage.setItem('ada-country',country)} catch {}
  $('postal').value='';render();$('country').close();
};
$('custom').oninput=render;
new IntersectionObserver(()=>{$('quick').hidden=$('order').getBoundingClientRect().top<=innerHeight+66},{rootMargin:'0px 0px 65px 0px'}).observe($('order'));
$('quick').onclick=$('order').onclick=()=>{$('request').showModal()};
$('postal').oninput=render;
$('copy').onclick=async()=>{
  try {await navigator.clipboard.writeText(message);$('copy').textContent='Copied'}
  catch {window.prompt('Copy your order details',message)}
};
render();
async function load(){
  const data=await fetch('rates.json').then(r=>r.json()).catch(()=>null);
  if(data) rates=data.rates;
  const region=await fetch('/api/market').then(r=>r.json()).catch(()=>null);
  if(region?.rates?.DKK && (!data || region.date>=data.date)) rates=region.rates;
  const date=[region?.date,data?.date].filter(Boolean).sort().at(-1);
  if(date) $('asof').textContent='from '+date;
  if(!valid(saved)&&!$('request').open&&!$('country').open){
    const c=region?.country||new Intl.Locale(navigator.language).region;
    country=valid(c)?c:c?'OTHER':'DK';
  }
  render();
}
load();
