// How the werkplek holds up with many cases: seeds N meldingen (default 20.000) in a fresh
// OpenEvents and measures the queries the werkplek does, and the list in a browser.
//   node werkplek/drukte.mjs [aantal]
import {chromium} from 'playwright';
import {start} from './e2e/omgeving.mjs';

const N=+(process.argv[2]||20000);
const o=await start();
const tok=(t)=>({authorization:'Bearer dev:https://id.example.nl/'+t,'content-type':'application/json'});
const post=async(pad,body,t='priya|rol=inwoner',type='application/json')=>{
  const r=await fetch(o.base+pad,{method:'POST',headers:{...tok(t),'content-type':type},body:JSON.stringify(body)});
  if(!r.ok) throw new Error(pad+' '+r.status+' '+(await r.text()).slice(0,300));
  return r.json();
};
const cat=['losse-tegel','straatverlichting','afval','groen'];
try{
  let t=performance.now();
  for(let i=0;i<N;i+=500){
    const batch=Array.from({length:Math.min(500,N-i)},(_,j)=>{const n=i+j; return {specversion:'1.0',id:'d'+n,source:'urn:drukte',type:'nl.vng.openbareruimte.melding.gedaan',subject:'urn:drukte:'+n,
      data:{categorie:cat[n%4],lon:5.05+(n%1000)/10000,lat:52.05+Math.floor(n/1000)%100/2000,adres:'Demoplein '+n,omschrijving:'Melding '+n}};});
    await post('/events',batch,'priya|rol=inwoner','application/cloudevents-batch+json');
  }
  const laden=(performance.now()-t)/1000;
  const meet=async(naam,f,keer=5)=>{ const ts=[]; let n; for(let k=0;k<keer;k++){ const a=performance.now(); n=await f(); ts.push(performance.now()-a); } ts.sort((a,b)=>a-b); return {naam,ms:Math.round(ts[Math.floor(keer/2)]),n}; };
  const ahmed='ahmed|rol=medewerker|team=buitenruimte';
  const eq=(k,v)=>({op:'=',args:[{property:k},v]});
  const uit=[
    await meet('open taken van het team (200)',async()=>(await post('/query',{type:'openevents.taak',filter:eq('status','open'),pageSize:200},ahmed)).results.length),
    await meet('meldingen (200)',async()=>(await post('/query',{type:'nl.vng.openbareruimte.melding',pageSize:200},ahmed)).results.length),
    await meet('zoeken op een adres',async()=>(await post('/zoeken',{tekst:'Demoplein 12345'},ahmed)).results.length),
    await meet('alle open taken, in pagina\'s van 500 (overzicht)',async()=>{ let c=null,n=0; do{ const r=await post('/query',{type:'openevents.taak',filter:eq('status','open'),pageSize:500,cursor:c},ahmed); n+=r.results.length; c=r.next; }while(c); return n; },1),
  ];
  const b=await chromium.launch(process.env.CHROMIUM?{executablePath:process.env.CHROMIUM}:{});
  const p=await b.newPage();
  const scherm=async(naam,pad,klaar)=>{ const a=performance.now(); await p.goto(o.base+pad); await klaar(); return {naam,ms:Math.round(performance.now()-a)}; };
  await p.goto(o.base+'/werkplek');
  await p.selectOption('#wie',{label:'Ahmed (team buitenruimte)'});
  await p.waitForSelector('tr[data-zaak]');
  uit.push(await scherm('werkplek: lijst met zaken','/werkplek#zaken',()=>p.waitForSelector('tr[data-zaak]')));
  uit.push(await scherm('werkplek: een zaak','/werkplek#zaak/'+encodeURIComponent('urn:drukte:7'),()=>p.waitForSelector('#tijdlijn li')));
  uit.push(await scherm('werkplek: overzicht van het team','/werkplek#overzicht',()=>p.waitForSelector('.cijfers')));
  await b.close();
  console.log(`${N} meldingen geladen in ${laden.toFixed(1)} s (${Math.round(N/laden)} per seconde, met taken en wekkers)`);
  for(const r of uit) console.log(`${r.naam}: ${r.ms} ms${r.n!==undefined?` (${r.n})`:''}`);
}finally{ await o.stop(); }
