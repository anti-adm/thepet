import {readFileSync} from 'node:fs';
import {Reader} from 'mmdb-lib';
let geo;
try { geo=new Reader(readFileSync(process.env.COUNTRY_DB||'/opt/pet-guide/country.mmdb')); }
catch { console.warn('Using locale fallback'); }
export function market(req){
  const ip=(req.headers['x-forwarded-for']||req.socket.remoteAddress).split(',').at(-1).trim();
  let country;
  try { country=geo?.get(ip)?.country?.iso_code } catch {}
  return {country};
}
