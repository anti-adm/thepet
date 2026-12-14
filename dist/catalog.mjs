export const markets='DK GB US CA AU NZ SE NO IS CH LI DE AT BE BG CY CZ EE ES FI FR GR HR HU IE IT LT LU LV MT NL PL PT RO SI SK AD MC SM VA ME TR JP CN HK ID IL IN KR MX MY PH SG TH ZA BR OTHER'.split(' ');
const local={GB:'GBP',US:'USD',CH:'CHF',LI:'CHF',CZ:'CZK',SE:'SEK',NO:'NOK',IS:'ISK',HU:'HUF',PL:'PLN',RO:'RON',CA:'CAD',AU:'AUD',NZ:'NZD',TR:'TRY',JP:'JPY',CN:'CNY',HK:'HKD',ID:'IDR',IL:'ILS',IN:'INR',KR:'KRW',MX:'MXN',MY:'MYR',PH:'PHP',SG:'SGD',TH:'THB',ZA:'ZAR',BR:'BRL'};
export function currency(country){
  if(!markets.includes(country)) throw Error('Unsupported market');
  return local[country] || 'EUR';
}
export const minor = code => ['JPY','KRW'].includes(code)?1:100;
export const money=(amount,code)=>new Intl.NumberFormat('en-GB',{style:'currency',currency:code,maximumFractionDigits:0,minimumFractionDigits:0}).format(amount);
