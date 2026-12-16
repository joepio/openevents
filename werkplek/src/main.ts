import {mount,unmount} from 'svelte';
import Dossier from './Dossier.svelte';
import Werkvoorraad from './Werkvoorraad.svelte';
import Sjablonen from './sjablonen/Sjablonen.svelte';
import type {ZaakProps, LijstProps, SjabloonProps} from './types';

let mounted: ReturnType<typeof mount> | undefined;
export function clear(){
  if(mounted) void unmount(mounted);
  mounted = undefined;
}
export function zaak(target: HTMLElement, props: ZaakProps){
  clear();
  mounted = mount(Dossier,{target,props});
}
export function taken(target: HTMLElement, props: LijstProps){
  clear();
  target.replaceChildren();
  mounted = mount(Werkvoorraad,{target,props});
}
export function sjablonen(target: HTMLElement, props: SjabloonProps){
  clear();
  target.replaceChildren();
  mounted = mount(Sjablonen,{target,props});
}
export {gebeurtenis} from './tijdlijn';
