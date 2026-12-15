import {markets,currency,money} from './catalog.mjs';
const $ = id => document.getElementById(id);
const thumbs = [...document.querySelectorAll('.thumb')];
let index = 0, quantity = 1;
function slide(i) {
  index = (i + thumbs.length) % thumbs.length;
  thumbs.forEach((b,n) => b.setAttribute('aria-pressed', n === index));
  const img = thumbs[index].firstElementChild;
  if($('hero').src!==img.src && matchMedia('(prefers-reduced-motion: no-preference)').matches){
    for(const photo of [$('hero'),$('light').querySelector('img')]){
      photo.getAnimations().forEach(a=>a.cancel());
      photo.animate([{opacity:.55,transform:'scale(.989)'},{opacity:1,transform:'scale(1)'}],{duration:270,easing:'ease-out'});
    }
  }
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
const countries=markets.filter(c=>c!=='OTHER');
countries.sort((a,b)=>names.of(a).localeCompare(names.of(b),'en'));
for(const c of countries) $('market').add(new Option(names.of(c),c));
$('market').add(new Option('Select destination','OTHER',false,false));
$('market').lastElementChild.disabled=true;
let saved;
try {saved=localStorage.getItem('ada-country')} catch {}
let country=markets.includes(saved)?saved:'DK';
const prices=await fetch('prices.json',{cache:'no-store'}).then(r=>r.json());
function render(){
 const name=country==='OTHER'?'Select destination':names.of(country);
 const code=currency(country),unit=prices[code];
 $('region').querySelector('span').textContent=name+' · '+code;
 $('quick').querySelector('span').textContent=$('price').textContent=money(unit*quantity,code);
 $('base').textContent=quantity>1?money(unit,code)+' each':'';
 $('quantity').textContent=quantity;
 $('minus').disabled=quantity===1;
 $('plus').disabled=quantity===40;
 $('quote').textContent=country==='OTHER'?'Select a listed destination to check delivery.':'Enter your postal code at checkout for shipping to '+name+'.';
}
$('minus').onclick=()=>{quantity--;render()};
$('plus').onclick=()=>{quantity++;render()};
$('change').onclick=$('region').onclick=()=>{$('market').value=country;$('country').showModal()};
$('apply').onclick=()=>{
 saved=country=$('market').value;
 try {localStorage.setItem('ada-country',country)} catch {}
 render();$('country').close();
};
new IntersectionObserver(([entry])=>{$('quick').hidden=entry.boundingClientRect.top<=innerHeight+66},{rootMargin:'0px 0px 65px 0px'}).observe($('order'));
$('quick').onclick=$('order').onclick=()=>{if(country==='OTHER')return $('region').click();location.href='checkout.html?country='+country+'&quantity='+quantity};
render();
try{
 const {mode}=await fetch('/api/health',{cache:'no-store'}).then(r=>r.json());
 if(!['live','sandbox'].includes(mode))throw Error();
 if(mode==='sandbox'){
  $('notice').textContent='Test mode. No charge or shipment.';
  for(const id of ['order','quick'])$(id).firstChild.nodeValue='Test checkout ';
 }
 $('order').disabled=$('quick').disabled=false;
}catch{$('notice').textContent='Checkout is unavailable. Please try again later.'}
if(!markets.includes(saved)){
 const region=await fetch('/api/market').then(r=>r.json()).catch(()=>null);
 const c=region?.country||new Intl.Locale(navigator.language).region;
 if(!markets.includes(saved)&&!$('country').open){country=markets.includes(c)?c:'OTHER';render()}
}
