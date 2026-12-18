// Cases on a map. MapLibre draws; the background is the BRT-A of PDOK (Kadaster), as vector
// tiles and without a key. PDOK sees which area someone looks at, never which case.
import {Map as Kaart,Marker,NavigationControl,Popup,setWorkerUrl,type GeoJSONSource,type StyleSpecification} from 'maplibre-gl';
import css from 'maplibre-gl/dist/maplibre-gl.css?inline';

export type Punt={lon:number;lat:number};
export type ZaakPunt=Punt&{titel:string;onder:string;href:string};

setWorkerUrl(new URL('/werkplek/kaart-worker.js',location.href).href);
const stijl=document.createElement('style');
stijl.textContent=css+`
.kaartvlak{position:relative;height:100%;border-radius:6px;overflow:hidden;background:var(--soft);color:#1b1b1b}
.kaartvlak .melding{position:absolute;z-index:2;left:8px;top:8px;margin:0;padding:4px 10px;border-radius:4px;background:#fff;font-size:13px}
.speld{min-width:30px;height:30px;padding:0 6px;border:3px solid #fff;border-radius:15px;background:#154273;color:#fff;font:700 13px system-ui;box-shadow:0 1px 4px #0006;cursor:pointer}
.speld.een{min-width:22px;width:22px;height:22px;padding:0;border-radius:50%}
.speld:focus-visible{outline:3px solid #e17000;outline-offset:2px}
.kaartvlak .maplibregl-popup-content{padding:12px 32px 12px 14px;max-height:220px;overflow:auto;font:14px/1.4 system-ui}
.kaartvlak .maplibregl-popup-content a{color:#01689b;font-weight:600}
.kaartvlak .maplibregl-popup-content p{margin:0 0 6px}`;
document.head.append(stijl);

const ACHTERGROND='https://api.pdok.nl/kadaster/brt-achtergrondkaart/ogc/v1/styles/';
async function achtergrond():Promise<StyleSpecification|undefined>{
  const naam=matchMedia('(prefers-color-scheme: dark)').matches?'darkmode':'standaard';
  try{
    const r=await fetch(`${ACHTERGROND}${naam}__webmercatorquad?f=mapbox`,{referrerPolicy:'no-referrer',signal:AbortSignal.timeout(8000)});
    if(!r.ok) return;
    const s=await r.json() as StyleSpecification;
    for(const bron of Object.values(s.sources)) if(bron.type==='vector') bron.attribution='Kaart: Kadaster, PDOK (CC BY 4.0)';
    return s;
  }catch{ return; }
}
const locale={
  'NavigationControl.ZoomIn':'Inzoomen','NavigationControl.ZoomOut':'Uitzoomen','Popup.Close':'Sluiten','Map.Title':'Kaart',
  'AttributionControl.ToggleAttribution':'Bron van de kaart',
  'CooperativeGesturesHandler.WindowsHelpText':'Gebruik Ctrl en scrollen om te zoomen',
  'CooperativeGesturesHandler.MacHelpText':'Gebruik ⌘ en scrollen om te zoomen',
  'CooperativeGesturesHandler.MobileHelpText':'Gebruik twee vingers om de kaart te verschuiven',
};

type Staand={sleutel:string;vlak:HTMLElement;kaart?:Kaart;punten?:ZaakPunt[];filter?:string;venster?:Popup};
let staand:Staand|undefined;
/** Frees the map; a browser allows only a few at a time. */
export function weg(){ staand?.kaart?.remove(); staand?.vlak.remove(); staand=undefined; }
function meld(vlak:HTMLElement,tekst:string){
  if(vlak.querySelector('.melding')) return;
  const p=document.createElement('p'); p.className='melding'; p.setAttribute('role','status'); p.textContent=tekst; vlak.append(p);
}
/** The same map again after the page refreshed itself: keep it, with zoom and position. */
function hergebruik(doel:HTMLElement,sleutel:string){
  if(staand?.sleutel!==sleutel) return false;
  doel.replaceChildren(staand.vlak); staand.kaart?.resize();
  return true;
}
async function maak(doel:HTMLElement,sleutel:string,midden:Punt,zoom:number,rustig:boolean){
  weg();
  const vlak=document.createElement('div'); vlak.className='kaartvlak'; doel.replaceChildren(vlak);
  const dit:Staand=staand={sleutel,vlak};
  const style=await achtergrond();
  if(staand!==dit) return;
  if(!style) meld(vlak,'De achtergrondkaart laadt nu niet.');
  try{
    const kaart=dit.kaart=new Kaart({container:vlak,style:style??{version:8,sources:{},layers:[]},center:[midden.lon,midden.lat],zoom,maxZoom:18,
      dragRotate:false,pitchWithRotate:false,cooperativeGestures:rustig,locale,attributionControl:{compact:false},
      transformRequest:url=>({url,referrerPolicy:'no-referrer'})});
    kaart.touchZoomRotate.disableRotation();
    kaart.addControl(new NavigationControl({showCompass:false}),'top-right');
    kaart.on('error',()=>meld(vlak,'Een deel van de kaart laadt nu niet.'));
    return kaart;
  }catch{ meld(vlak,'Deze browser kan de kaart niet tonen.'); return; }
}

/** One place, in a case. */
export async function zaakkaart(doel:HTMLElement,punt:Punt){
  const sleutel=`${punt.lon},${punt.lat}`;
  if(hergebruik(doel,sleutel)) return;
  const kaart=await maak(doel,sleutel,punt,16,true);
  if(kaart) new Marker({color:'#154273'}).setLngLat([punt.lon,punt.lat]).addTo(kaart);
}

const data=(punten:ZaakPunt[])=>({type:'FeatureCollection' as const,features:punten.map((p,i)=>({type:'Feature' as const,
  geometry:{type:'Point' as const,coordinates:[p.lon,p.lat]},properties:{i}}))});

function pas(kaart:Kaart,punten:ZaakPunt[]){
  const lon=punten.map(p=>p.lon), lat=punten.map(p=>p.lat);
  if(punten.length) kaart.fitBounds([[Math.min(...lon),Math.min(...lat)],[Math.max(...lon),Math.max(...lat)]],{padding:60,maxZoom:15,animate:false});
}
/** Every case with a place. Cases close together are one button with a number. Another filter
 * moves the same map to what is left; a refresh leaves it where the reader put it. */
export async function zakenkaart(doel:HTMLElement,punten:ZaakPunt[],sleutel:string,filter:string){
  if(hergebruik(doel,sleutel)){
    const s=staand!, anders=s.filter!==filter;
    s.punten=punten; s.filter=filter;
    s.kaart?.getSource<GeoJSONSource>('zaken')?.setData(data(punten));
    if(anders&&s.kaart){ s.venster?.remove(); pas(s.kaart,punten); }
    return;
  }
  const kaart=await maak(doel,sleutel,{lon:5.3,lat:52.15},6.5,false);
  if(!kaart||!staand) return;
  const dit=staand; dit.punten??=punten; dit.filter??=filter;
  pas(kaart,dit.punten);
  const toon=(plek:[number,number],wat:ZaakPunt[],meer=0)=>{
    const div=document.createElement('div');
    for(const z of wat){
      const p=document.createElement('p'), a=document.createElement('a');
      a.href=z.href; a.textContent=z.titel; p.append(a,document.createElement('br'),z.onder); div.append(p);
    }
    if(meer>0) div.append(`En nog ${meer}. Gebruik de lijst om alles te zien.`);
    dit.venster?.remove();
    dit.venster=new Popup({maxWidth:'300px',offset:14}).setLngLat(plek).setDOMContent(div).addTo(kaart);
  };
  let spelden=new Map<string,Marker>();
  const teken=()=>{
    const bron=kaart.getSource<GeoJSONSource>('zaken');
    if(!bron||!kaart.isSourceLoaded('zaken')) return;
    const nu=new Map<string,Marker>();
    for(const f of kaart.querySourceFeatures('zaken')){
      if(f.geometry.type!=='Point') continue;
      const p=f.properties, plek=f.geometry.coordinates as [number,number], zaak=dit.punten![p.i as number];
      if(!p.cluster&&!zaak) continue;
      const id=p.cluster?`c${p.cluster_id}-${p.point_count}-${plek}`:zaak!.href+zaak!.onder;
      if(nu.has(id)) continue;
      let m=spelden.get(id);
      if(!m){
        const knop=document.createElement('button'); knop.type='button';
        knop.className='speld'+(p.cluster?'':' een');
        m=new Marker({element:knop}).setLngLat(plek).addTo(kaart);
        knop.setAttribute('aria-label',p.cluster?`${p.point_count} zaken, inzoomen`:`${zaak!.titel}, ${zaak!.onder}`);
        if(p.cluster) knop.textContent=String(p.point_count);
        knop.onclick=async e=>{
          e.stopPropagation();
          if(!p.cluster) return toon(plek,[zaak!]);
          const zoom=await bron.getClusterExpansionZoom(p.cluster_id);
          if(zoom<=17) return void kaart.easeTo({center:plek,zoom});
          // On the same spot: zooming in does not pull them apart.
          const blad=await bron.getClusterLeaves(p.cluster_id,10,0);
          toon(plek,blad.map(b=>dit.punten![b.properties!.i as number]!).filter(Boolean),p.point_count-blad.length);
        };
      }
      nu.set(id,m);
    }
    for(const [id,m] of spelden) if(!nu.has(id)) m.remove();
    spelden=nu;
  };
  kaart.once('styledata',()=>{
    kaart.addSource('zaken',{type:'geojson',data:data(dit.punten!),cluster:true,clusterRadius:40,clusterMaxZoom:17});
    // Draws nothing; a source only loads when a layer uses it.
    kaart.addLayer({id:'zaken',type:'circle',source:'zaken',paint:{'circle-opacity':0}});
  });
  kaart.on('render',teken);
}

/** Pick a place: a click on the map moves the pin. Its own map, next to the one of the case. */
export async function kiesPlek(doel:HTMLElement,start:Punt|undefined,opKeuze:(p:Punt)=>void){
  const vlak=document.createElement('div'); vlak.className='kaartvlak'; doel.replaceChildren(vlak);
  const style=await achtergrond();
  if(!style) meld(vlak,'De achtergrondkaart laadt nu niet.');
  let kaart:Kaart;
  try{
    kaart=new Kaart({container:vlak,style:style??{version:8,sources:{},layers:[]},center:start?[start.lon,start.lat]:[5.3,52.15],zoom:start?16:7,maxZoom:19,
      dragRotate:false,pitchWithRotate:false,cooperativeGestures:true,locale,attributionControl:{compact:false},
      transformRequest:url=>({url,referrerPolicy:'no-referrer'})});
  }catch{ meld(vlak,'Deze browser kan de kaart niet tonen.'); return {zet(){}}; }
  kaart.addControl(new NavigationControl({showCompass:false}),'top-right');
  vlak.style.cursor='crosshair';
  let speld:Marker|undefined;
  const zet=(p:Punt,zoom=false)=>{
    speld??=new Marker({color:'#e17000'}).setLngLat([p.lon,p.lat]).addTo(kaart);
    speld.setLngLat([p.lon,p.lat]);
    if(zoom) kaart.easeTo({center:[p.lon,p.lat],zoom:Math.max(kaart.getZoom(),16)});
  };
  if(start) zet(start);
  kaart.on('click',e=>{ const p={lon:+e.lngLat.lng.toFixed(6),lat:+e.lngLat.lat.toFixed(6)}; zet(p); opKeuze(p); });
  return {zet:(p:Punt)=>zet(p,true)};
}
