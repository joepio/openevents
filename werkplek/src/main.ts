import {mount,unmount} from 'svelte';
import Dossier from './Dossier.svelte';
import Sjablonen from './sjablonen/Sjablonen.svelte';
import Diensten from './diensten/Diensten.svelte';
import type {ZaakProps, SjabloonProps} from './types';
import type {DienstenProps} from './diensten/types';

let mounted: ReturnType<typeof mount> | undefined;
export function clear(){
  if(mounted) void unmount(mounted);
  mounted = undefined;
}
export function zaak(target: HTMLElement, props: ZaakProps){
  clear();
  mounted = mount(Dossier,{target,props});
}
export function sjablonen(target: HTMLElement, props: SjabloonProps){
  clear();
  target.replaceChildren();
  mounted = mount(Sjablonen,{target,props});
}
export function diensten(target: HTMLElement, props: DienstenProps){
  clear();
  target.replaceChildren();
  mounted = mount(Diensten,{target,props});
}
export {gebeurtenis} from './tijdlijn';
