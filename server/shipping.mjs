import {markets,currency,minor} from '../dist/catalog.mjs';
export const origin='DK 2980';
const gls=[
 ['DK',[59,69,94,124,164,174]],
 ['BE NL LU PL SE DE',[125,175,175,245,355,475]],
 ['FI FR CZ AT',[150,210,210,285,385,495]],
 ['BG EE IE IT HR LV LT PT RO SK SI ES HU',[205,295,295,345,415,525]]
];
const zone1='BE BG CY EE FI FR GR IE IT HR LV LT LU MT MC NL PL PT RO SK SI ES GB SE CZ DE HU AT'.split(' ');
const zone2='AD IS LI ME NO SM CH TR VA'.split(' ');
// Fixed shipping conversion snapshot, ECB 2026-12-14. Merchandise prices are independent.
const fx={EUR:1,USD:1.0754,JPY:174.07,CZK:24.515,GBP:.83538,HUF:368.15,PLN:4.4663,RON:5.3487,SEK:11.2915,CHF:.9306,ISK:136.80,NOK:10.7695,TRY:55.0944,AUD:1.6583,BRL:6.2002,CAD:1.5507,CNY:7.1966,HKD:8.4236,IDR:19806.18,ILS:3.5726,INR:99.145,KRW:1425.31,MXN:21.4352,MYR:4.4887,NZD:2.0043,PHP:68.947,SGD:1.3968,THB:36.628,ZAR:18.8983};
const formats={DK:/^[1-9]\d{3}$/,DE:/^\d{5}$/,FR:/^\d{5}$/,ES:/^(0[1-9]|[1-4]\d|5[0-2])\d{3}$/,GB:/^[A-Z]{1,2}\d[A-Z\d]?\d[A-Z]{2}$/,US:/^\d{5}(-\d{4})?$/,CA:/^[A-Z]\d[A-Z]\d[A-Z]\d$/,NL:/^\d{4}[A-Z]{2}$/,PL:/^\d{2}-?\d{3}$/,PT:/^\d{4}-?\d{3}$/,SE:/^\d{5}$/,NO:/^\d{4}$/,FI:/^\d{5}$/,IT:/^\d{5}$/,AT:/^\d{4}$/,BE:/^\d{4}$/,CH:/^\d{4}$/};
export function options(country,qty,postal){
 if(!markets.includes(country)||country==='OTHER'||!Number.isInteger(qty)||qty<1||qty>40)return [];
 const zip=String(postal||'').trim().toUpperCase().replace(/ /g,'');
 if(!(formats[country]||/^[A-Z0-9-]{2,12}$/).test(zip))throw Error('Check the postal code for your selected country.');
 if((country==='FR'&&/^9[78]/.test(zip))||(country==='ES'&&/^5[12]/.test(zip))||(country==='GB'&&/^(JE|GY|IM)/.test(zip)))return [];
 const special=(country==='ES'&&/^(35|38)/.test(zip))||(country==='PT'&&/^9[5-9]/.test(zip))||(country==='FI'&&/^22/.test(zip));
 const code=currency(country),grams=qty*500;
 const rates=[];
 function add(id,label,dkk){
 const fee=Math.ceil(dkk*fx[code]/7.4754)*minor(code);
 rates.push({id,label,fee,grams,origin});
 }
 const group=gls.find(([list])=>list.split(' ').includes(country));
 if(group&&!special)add('gls','GLS Home Delivery',group[1][[1000,2000,5000,10000,15000,20000].findIndex(x=>grams<=x)]);
 if(country!=='DK'&&qty<=15){
 const prices=special||zone2.includes(country)?[267,356,558,720,892]:zone1.includes(country)?[214,311,503,598,773]:[311,583,949,1308,1860];
 add('postnord','PostNord Tracked Parcel',prices[[1000,5000,10000,15000,20000].findIndex(x=>grams<=x)]+(country==='US'?60:0));
 }
 return rates;
}
export function shippingDetails(country,fields){
 const out={};
 for(const key of ['name','line1','line2','city','state','postal_code']){
 const s=fields?.[key];
 if(typeof s!=='string'||s.length>100||/[\x00-\x1f]/.test(s))return null;
 out[key]=s.trim();
 }
 const {name,line1,line2,city,state,postal_code}=out;
 if(!name||!line1||!city||!postal_code||(['US','CA','AU','BR','IN','MX'].includes(country)&&!state))return null;
 const phone=typeof fields.phone==='string'?fields.phone.replace(/[ ().-]/g,''):'';
 if(!/^\+?[0-9]{7,15}$/.test(phone))return null;
 return {name,phone,address:{line1,city,country,postal_code,...(state?{state}:{}),...(line2?{line2}:{})}};
}
