// A complete OpenEvents for one test: an empty register on free ports, with a fictional
// BRP, the real renderer, and a stand-in for the document store and the dispatch service.
import {spawn} from 'node:child_process';
import {createHash} from 'node:crypto';
import {mkdtempSync,rmSync} from 'node:fs';
import {createServer} from 'node:http';
import {createServer as socket} from 'node:net';
import {tmpdir} from 'node:os';
import {fileURLToPath} from 'node:url';

export const wortel=fileURLToPath(new URL('../..',import.meta.url)).replace(/\/$/,'');
export const python=process.env.E2E_PYTHON || wortel+'/werkplek/renderer/.venv/bin/python';

const vrijePoort=()=>new Promise((ok,fout)=>{
  const s=socket(); s.on('error',fout); s.listen(0,'127.0.0.1',()=>{ const {port}=s.address(); s.close(()=>ok(port)); });
});

function proces(naam,cmd,args,env){
  const p=spawn(cmd,args,{cwd:wortel,env:{...process.env,...env},stdio:['ignore','pipe','pipe']});
  let log='', fout;
  for(const s of [p.stdout,p.stderr]) s.on('data',d=>{ log=(log+d).slice(-20_000); });
  p.on('error',e=>{ fout=e; });
  return {
    naam, log:()=>log,
    leeft:()=>{ if(fout||p.exitCode!==null) throw new Error(`${naam} is gestopt: ${fout||log}`); },
    stop:()=>new Promise(ok=>{ if(fout||p.exitCode!==null||p.signalCode) return ok(); p.on('exit',ok); p.kill('SIGKILL'); }),
  };
}

async function wachtOp(p,url){
  for(const tot=Date.now()+20_000; Date.now()<tot; await new Promise(r=>setTimeout(r,50))){
    p.leeft();
    // Any answer means it listens; the renderer only knows POST.
    if(await fetch(url).then(()=>true,()=>false)) return;
  }
  throw new Error(`${p.naam} antwoordt niet: ${p.log()}`);
}

/** Stores a PDF, and only dispatches what it stored: the same bytes, to a mailbox. */
const ADRESSEN=[{weergavenaam:'Demoplein 1, 1234AB Demodam',centroide_ll:'POINT(5.1012 52.1003)'},{weergavenaam:'Demoplein 3, 1234AB Demodam',centroide_ll:'POINT(5.1015 52.1005)'}];
export async function diensten(poort=0){
  const opslag=new Map(), verzonden=[];
  const self={verzonden, storing:false, opslag, sentry:[]};
  const server=createServer(async(req,res)=>{
    const stukken=[]; for await(const s of req) stukken.push(s);
    const antwoord=(code,body)=>{ res.writeHead(code,{'content-type':'application/json'}); res.end(JSON.stringify(body)); };
    // The Locatieserver of PDOK, with two addresses in Demodam.
    if(req.url.startsWith('/locatieserver/')){
      const u=new URL(req.url,'http://x'), q=(u.searchParams.get('q')||'').toLowerCase();
      if(u.searchParams.get('fq')!==null && u.searchParams.get('fq')!=='type:adres') return antwoord(400,{});
      const docs=ADRESSEN.filter(a=>u.pathname.endsWith('/reverse')||q.split(/\s+/).every(w=>a.weergavenaam.toLowerCase().includes(w)));
      return antwoord(200,{response:{docs:docs.slice(0,u.pathname.endsWith('/reverse')?1:6)}});
    }
    // Sentry: one envelope per request, three lines of JSON.
    if(/^\/api\/7\/envelope\/$/.test(req.url)){
      if(self.storing) return antwoord(503,{});
      const [,soort,event]=Buffer.concat(stukken).toString().trim().split('\n').map(r=>JSON.parse(r));
      self.sentry.push({soort:soort.type,event});
      return antwoord(200,{});
    }
    let d; try{ d=JSON.parse(Buffer.concat(stukken)); }catch{ return antwoord(400,{}); }
    if(req.url==='/documenten'){
      if(!/^Bearer .+/.test(req.headers.authorization||'')) return antwoord(401,{});
      const pdf=Buffer.from(d.inhoud||'','base64');
      if(!pdf.length || (d.formaat==='application/pdf' && pdf.subarray(0,5).toString()!=='%PDF-') || d.status!=='definitief') return antwoord(400,{});
      const sha=createHash('sha256').update(pdf).digest('hex');
      opslag.set(sha,{pdf,titel:d.titel,bestandsnaam:d.bestandsnaam});
      const nr=String(opslag.size).padStart(12,'0');
      return antwoord(201,{url:`http://127.0.0.1:${server.address().port}/documenten/00000000-0000-4000-8000-${nr}`});
    }
    if(req.url==='/simuleer'){
      if(self.storing) return antwoord(503,{});
      if(!opslag.has(d.sha256) || !/^urn:demo:postvak:[a-z]+$/.test(d.bestemming||'')) return antwoord(409,{});
      verzonden.push(d);
      return antwoord(200,{...d,bewijs:'SIM-'+d.sha256.slice(0,12)});
    }
    antwoord(404,{});
  });
  // A bucket as S3 has it (path style, bucket "oe"): only signed urls, and CORS for the browser.
  const objecten=new Map(); self.objecten=objecten;
  const s3=createServer(async(req,res)=>{
    const stukken=[]; for await(const s of req) stukken.push(s);
    const u=new URL(req.url,'http://x'), cors={'access-control-allow-origin':'*','access-control-allow-methods':'GET,PUT,HEAD','access-control-allow-headers':'content-type'};
    if(req.method==='OPTIONS'){ res.writeHead(204,cors); return res.end(); }
    const verloopt=Date.parse(u.searchParams.get('X-Amz-Date')?.replace(/^(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)Z$/,'$1-$2-$3T$4:$5:$6Z')||'')+1000*+(u.searchParams.get('X-Amz-Expires')||0);
    if(!u.searchParams.get('X-Amz-Signature') || !(verloopt>Date.now())){ res.writeHead(403,cors); return res.end(); }
    if(!u.pathname.startsWith('/oe/')){ res.writeHead(404,cors); return res.end(); }
    const k=decodeURIComponent(u.pathname.slice(4));
    if(req.method==='PUT'){ objecten.set(k,{bytes:Buffer.concat(stukken),soort:req.headers['content-type']}); res.writeHead(200,cors); return res.end(); }
    if(req.method==='DELETE'){ objecten.delete(k); res.writeHead(204,cors); return res.end(); }
    const o=objecten.get(k);
    if(!o){ res.writeHead(404,cors); return res.end(); }
    res.writeHead(200,{...cors,'content-length':o.bytes.length,'content-type':u.searchParams.get('response-content-type')||o.soort||'application/octet-stream'});
    res.end(req.method==='HEAD'?undefined:o.bytes);
  });
  await new Promise(ok=>server.listen(poort,'127.0.0.1',ok));
  await new Promise(ok=>s3.listen(0,'127.0.0.1',ok));
  self.url='http://127.0.0.1:'+server.address().port;
  self.s3='http://127.0.0.1:'+s3.address().port;
  self.stop=()=>Promise.all([server,s3].map(x=>new Promise(ok=>{ x.close(ok); x.closeAllConnections(); })));
  return self;
}

export async function start(){
  const map=mkdtempSync(tmpdir()+'/openevents-e2e-');
  const [oe,brp,tekst]=[await vrijePoort(),await vrijePoort(),await vrijePoort()];
  const dienst=await diensten(), base='http://127.0.0.1:'+oe;
  const bin=wortel+'/target/release/';
  const lopend=[];
  const stop=async()=>{
    await Promise.all(lopend.map(p=>p.stop())); await dienst.stop();
    rmSync(map,{recursive:true,force:true});
  };
  try{
    const r=proces('renderer',python,['-B','werkplek/renderer/renderer.py'],
      {RENDERER_PORT:String(tekst),RENDERER_FONTS:wortel+'/werkplek/node_modules/dejavu-fonts-ttf/ttf'});
    const b=proces('fictieve BRP',bin+'openevents-brp-proef',[],{BRP_PROEF_ADDR:'127.0.0.1:'+brp});
    lopend.push(r,b);
    await Promise.all([wachtOp(r,`http://127.0.0.1:${tekst}/`),wachtOp(b,`http://127.0.0.1:${brp}/`)]);
    const s=proces('OpenEvents',bin+'openevents',[],{
      OPENEVENTS_ADDR:'127.0.0.1:'+oe, OPENEVENTS_DATA:map, OPENEVENTS_DEV_AUTH:'true', OPENEVENTS_ADMINS:'urn:admin',
      OPENEVENTS_PROFILES:'examples/profiles', OPENEVENTS_MODULES:'examples/modules', OPENEVENTS_JS_RUNNER:'modules/js-runner.wasm',
      OPENEVENTS_WERKPLEK_JS:'werkplek/dist/werkplek.js',
      OPENEVENTS_BRP_URL:`http://127.0.0.1:${brp}/haalcentraal/api/brp`, OPENEVENTS_BRP_API_KEY:'fictieve-sleutel-demodam',
      OPENEVENTS_BRP_DOELEN:'examples/purposes/brp', OPENEVENTS_BRP_IDENTITEITEN:'examples/purposes/brp/identiteiten.json',
      OE_BRIEF_SUBJECT:'*', OE_BRIEF_RENDERER:`http://127.0.0.1:${tekst}/render`,
      OPENEVENTS_SENTRY_DSN:dienst.url.replace('http://','http://sleutel@')+'/7', OPENEVENTS_OMGEVING:'e2e', OPENEVENTS_RELEASE:'e2e-1',
      OPENEVENTS_LOCATIESERVER:dienst.url+'/locatieserver',
      // E2E_S3=1: files in the bucket above, as in production; otherwise on the server.
      ...(process.env.E2E_S3?{OPENEVENTS_S3_ENDPOINT:dienst.s3,OPENEVENTS_S3_BUCKET:'oe',OPENEVENTS_S3_PATH_STYLE:'true',OPENEVENTS_S3_ACCESS_KEY:'e2e',OPENEVENTS_S3_SECRET_KEY:'alleen-voor-de-test'}:{}),
      OE_BRIEF_SIMULATOR:dienst.url+'/simuleer', OE_BRIEF_DOCUMENTEN:dienst.url+'/documenten',
      OE_BRIEF_IOT:dienst.url+'/informatieobjecttypen/00000000-0000-4000-8000-000000000003',
      OE_BRIEF_CLIENT:'e2e', OE_BRIEF_SECRET:'alleen-voor-de-contractsimulator', OE_BRIEF_RSIN:'000000000',
    });
    lopend.push(s);
    await wachtOp(s,base+'/ui/config');
    return {base,dienst,stop,log:()=>lopend.map(p=>`--- ${p.naam}\n${p.log()}`).join('\n')};
  }catch(e){ await stop(); throw e; }
}
