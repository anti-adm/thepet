import Stripe from 'stripe';
import {readFileSync,writeFileSync} from 'node:fs';
import {minor} from '../dist/catalog.mjs';
const prices=JSON.parse(readFileSync(new URL('../dist/prices.json',import.meta.url)));
if(!process.env.STRIPE_SECRET_KEY?.startsWith('sk_test_')) throw Error('Sandbox only');
const stripe=new Stripe(process.env.STRIPE_SECRET_KEY,{maxNetworkRetries:2});
const product='westie_ada_leash_v1';
try {await stripe.products.retrieve(product)} catch(e){
  if(e.code!=='resource_missing') throw e;
  await stripe.products.create({id:product,name:'Hands-Free Stroller Dog Leash',description:'Orange and black leash with reel and stroller attachment',images:['https://westieada.com/assets/leash-1.webp']});
}
const ids={};
for(const [code,n] of Object.entries(prices)){
 const currency=code.toLowerCase(),unit_amount=n*minor(code);
 const lookup_key='ada_leash_'+currency+'_'+unit_amount;
 const list=await stripe.prices.list({lookup_keys:[lookup_key],active:true});
 const p=list.data[0]||await stripe.prices.create({currency,product,unit_amount,lookup_key},{idempotencyKey:lookup_key});
 if(p.livemode||p.product!==product||p.currency!==currency||p.unit_amount!==unit_amount)throw Error('Price mismatch');
 ids[code]=p.id;
 console.log(code,n);
}
writeFileSync(new URL('./price-ids.json',import.meta.url),JSON.stringify(ids));
