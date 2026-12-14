import {readFileSync} from 'node:fs';
import {Reader} from 'mmdb-lib';
let geo, fx;
try { geo=new Reader(readFileSync(process.env.COUNTRY_DB||'/opt/pet-guide/country.mmdb')); }
catch { console.warn('Using locale fallback'); }
async function refresh(){
  try {
    const r=await fetch('https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml',{signal:AbortSignal.timeout(6000)});
    if(!r.ok) return;
    const xml=await r.text();
    const date=xml.match(/time=['"]([\d-]+)['"]/u)?.[1];
    const rates={EUR:1,...Object.fromEntries([...xml.matchAll(/currency=['"]([A-Z]{3})['"]\s+rate=['"]([\d.]+)['"]/g)].map(m=>[m[1],Number(m[2])]))};
    if(date && rates.DKK && rates.GBP && rates.USD) fx={date,rates};
  } catch { console.warn('Using cached exchange rates'); }
}
refresh();
setInterval(refresh,6*3600000).unref();
export function market(req){
  const ip=(req.headers['x-forwarded-for']||req.socket.remoteAddress).split(',').at(-1).trim();
  let country;
  try { country=geo?.get(ip)?.country?.iso_code } catch {}
  return {country,...fx};
}
