import {markets,currency,money} from './catalog.mjs';
const $=id=>document.getElementById(id);
const thumbs=[...document.querySelectorAll('.thumb')];
const hero=$('hero'),light=$('light'),large=light.querySelector('img');
const motion=matchMedia('(prefers-reduced-motion: no-preference)');
const rail=document.querySelector('.thumbs');
const sources=thumbs.map(button=>{
  const image=button.querySelector('img');
  const base=image.getAttribute('src').replace(/-thumb\.webp$/,'');
  return {src:base+'.webp?v=gallery2',small:base+'-660.webp',alt:image.alt};
});
let index=0,sequence=0,quantity=1;
function animate(el,frames,duration){
  if(!motion.matches || !el.animate)return;
  return el.animate(frames,{duration,easing:'cubic-bezier(.2,.7,.25,1)'});
}
function labelPhotos(){
  thumbs.forEach((b,n)=>b.setAttribute('aria-pressed',String(n===index)));
  const selected=thumbs[index];
  if(rail.scrollWidth>rail.clientWidth){
    const center=selected.offsetLeft+(selected.offsetWidth-rail.clientWidth)/2;
    rail.scrollTo({left:center,behavior:motion.matches?'smooth':'instant'});
  }
  $('zoom').setAttribute('aria-label','Enlarge photo: '+selected.getAttribute('aria-label'));
  $('count').textContent=(index+1)+' / '+thumbs.length;
  $('photo-status').textContent='Photo '+(index+1)+' of '+thumbs.length+'. '+sources[index].alt;
}
async function slide(i,direction=Math.sign(i-index),opening=false){
  const next=(i+thumbs.length)%thumbs.length;
  if(!opening&&index===next)return;
  index=next;
  const item=sources[index],id=++sequence;
  const srcset=item.small+' 660w, '+item.src+' 1254w';
  const big=light.open;
  const preload=new Image();
  if(!big){preload.sizes=hero.sizes;preload.srcset=srcset}
  preload.src=item.src;
  try{await preload.decode()}catch{
    if(id!==sequence)return;
    if(!preload.naturalWidth){
      index=thumbs.findIndex(b=>b.getAttribute('aria-pressed')==='true');
      $('photo-status').textContent='Photo unavailable. Try another photo.';
      if(opening)light.close();
      return;
    }
  }
  if(id!==sequence)return;
  const target=big?large:hero;
  const parent=target.parentNode;
  parent.querySelector('.outgoing')?.remove();
  if(motion.matches&&!opening&&target.naturalWidth){
    const previous=target.cloneNode(false);
    previous.removeAttribute('id');
    previous.className='outgoing';
    previous.setAttribute('aria-hidden','true');
    parent.append(previous);
    const fade=animate(previous,[{opacity:1,transform:'translateX(0)'},{opacity:0,transform:'translateX('+(-direction*3)+'%)'}],350);
    if(fade)fade.onfinish=()=>previous.remove();else previous.remove();
  }
  hero.srcset=srcset;hero.src=item.src;hero.alt=item.alt;
  if(big){large.src=item.src;large.alt=item.alt}
  labelPhotos();
  if(!opening){
    target.getAnimations().forEach(a=>a.cancel());
    animate(target,[{transform:'translateX('+direction*3+'%) scale(1.055)'},{transform:'none'}],500);
  }
}
function enlarge(i){
  // Keep the already loaded photo visible while the full-size image decodes.
  large.parentNode.querySelector('.outgoing')?.remove();
  large.getAnimations().forEach(a=>a.cancel());
  const preview=thumbs[i].getAttribute('aria-pressed')==='true'?hero:thumbs[i].querySelector('img');
  large.src=preview.currentSrc||preview.src;
  large.alt=sources[i].alt;
  $('count').textContent=(i+1)+' / '+thumbs.length;
  light.showModal();slide(i,0,true);
}
thumbs.forEach((b,i)=>b.onclick=()=>slide(i));
document.querySelectorAll('[data-step]').forEach(b=>b.onclick=()=>{
  const delta=Number(b.dataset.step);slide(index+delta,delta);
});
document.querySelectorAll('[data-photo]').forEach(b=>b.onclick=()=>enlarge(Number(b.dataset.photo)));
let swiped=0;
$('zoom').onclick=()=>{if(performance.now()>swiped)enlarge(index)};
document.querySelectorAll('dialog').forEach(d=>{
  d.querySelector('.close').onclick=()=>d.close();
  d.onclick=e=>{
    const r=d.getBoundingClientRect();
    if(e.target===d&&(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom))d.close();
  };
});
document.addEventListener('keydown',e=>{
  if((light.open||document.activeElement?.closest('.gallery'))&&['ArrowLeft','ArrowRight'].includes(e.key)){
    e.preventDefault();
    const delta=e.key==='ArrowLeft'?-1:1;
    slide(index+delta,delta);
    if(document.activeElement.classList.contains('thumb'))thumbs[index].focus({preventScroll:true});
  }
});
for(const el of [$('zoom'),large.parentNode]){
  let start;
  el.addEventListener('touchstart',e=>{start=e.touches.length===1?e.touches[0]:null},{passive:true});
  el.addEventListener('touchend',e=>{
    if(!start||e.touches.length)return;
    const dx=e.changedTouches[0].clientX-start.clientX;
    if(Math.abs(dx)>44&&Math.abs(dx)>Math.abs(e.changedTouches[0].clientY-start.clientY)*1.3){
      swiped=performance.now()+400;
      slide(index-Math.sign(dx),-Math.sign(dx));
    }
    start=null;
  },{passive:true});
}
document.querySelectorAll('details').forEach(el=>{
  const head=el.querySelector('summary');
  head.addEventListener('click',e=>{
    if(!motion.matches||!el.animate)return;
    e.preventDefault();
    const from=el.offsetHeight;
    const expanding=!el.open||el.classList.contains('closing');
    el.getAnimations().forEach(a=>a.cancel());
    el.open=true;
    el.classList.toggle('closing',!expanding);
    const to=expanding?el.offsetHeight:head.offsetHeight+1;
    const effect=animate(el,[{height:from+'px'},{height:to+'px'}],290);
    effect.onfinish=()=>{el.open=expanding;el.classList.remove('closing')};
  });
});
document.querySelector('nav a[href="#details"]').onclick=()=>{
  const first=$('details').querySelector('details');
  if(!first.open||first.classList.contains('closing'))first.querySelector('summary').click();
};
if(motion.matches&&'IntersectionObserver' in window){
  const reveal=new IntersectionObserver(entries=>{
    for(const entry of entries)if(entry.isIntersecting){
      entry.target.classList.add('seen');
      reveal.unobserve(entry.target);
    }
  },{threshold:.12});
  document.querySelectorAll('#walks h2,.moments button').forEach(el=>reveal.observe(el));
}
const names=new Intl.DisplayNames(['en'],{type:'region'});
const countries=markets.filter(c=>c!=='OTHER').sort((a,b)=>names.of(a).localeCompare(names.of(b),'en'));
for(const c of countries)$('market').add(new Option(names.of(c),c));
$('market').add(new Option('Select destination','OTHER',false,false));
$('market').lastElementChild.disabled=true;
let saved;
try{saved=localStorage.getItem('ada-country')}catch{}
let country=markets.includes(saved)?saved:'DK',prices;
function render(){
  const name=country==='OTHER'?'Select destination':names.of(country);
  const code=currency(country),unit=prices[code];
  $('region').querySelector('span').textContent=country==='OTHER'?name:name+' · '+code;
  const total=money(unit*quantity,code);
  if($('price').textContent!==total)animate($('price'),[{opacity:.48,transform:'translateY(3px)'},{opacity:1,transform:'none'}],220);
  $('quick').querySelector('span').textContent=$('price').textContent=total;
  $('base').hidden=quantity===1;
  $('base').textContent=quantity>1?money(unit,code)+' each':'';
  $('quantity').textContent=quantity;
  $('minus').disabled=quantity===1;
  $('plus').disabled=quantity===40;
  const destination=['GB','US','NL'].includes(country)?'the '+name:name;
  $('quote').textContent=country==='OTHER'?'Select your country to check delivery.':
    country==='DK'?'See delivery options at checkout.':'Rates for '+destination+' at checkout.';
}
$('minus').onclick=()=>{if(prices&&quantity>1){quantity--;render()}};
$('plus').onclick=()=>{if(prices&&quantity<40){quantity++;render()}};
$('change').onclick=$('region').onclick=()=>{$('market').value=country;$('country').showModal()};
$('apply').onclick=()=>{
  if($('market').value==='OTHER')return $('market').focus();
  saved=country=$('market').value;
  try{localStorage.setItem('ada-country',country)}catch{}
  if(prices)render();
  $('country').close();
};
const checkout=()=>{
  if(country==='OTHER')return $('region').click();
  location.href='checkout.html?country='+country+'&quantity='+quantity;
};
$('quick').onclick=$('order').onclick=checkout;
if('IntersectionObserver' in window){
  new IntersectionObserver(([entry])=>{
    $('quick').hidden=entry.isIntersecting||entry.boundingClientRect.top<0;
  }).observe($('order'));
}
async function get(path){
  const res=await fetch(path,{cache:'no-store',signal:AbortSignal.timeout(7000)});
  if(!res.ok)throw Error();
  return res.json();
}
try{
  const [values,{mode},region]=await Promise.all([
    get('prices.json'),get('/api/health'),markets.includes(saved)?null:get('/api/market').catch(()=>null)
  ]);
  if(!['live','sandbox'].includes(mode))throw Error();
  prices=values;
  if(!markets.includes(saved)&&!$('country').open){
    const c=region?.country||new Intl.Locale(navigator.language).region;
    country=markets.includes(c)?c:'OTHER';
  }
  render();
  if(mode==='sandbox'){
    $('notice').textContent='Test mode. No charge or shipment.';
    for(const id of ['order','quick'])$(id).firstChild.nodeValue='Test checkout ';
  }
  $('order').disabled=$('quick').disabled=false;
}catch{
  $('quick').hidden=true;
  $('notice').textContent='Checkout is unavailable. Please reload to try again.';
}
