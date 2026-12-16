export type Actor = {id:string; claims?: {rol?:string; team?:string}};
export type Taak = {
  _meta:{subject:string}; zaak:string; titel?:string; naam?:string; module?:string;
  toelichting?:string; behandelaar?:string; team?:string; deadline?:string; prioriteit?:string;
};
type Zaak = {
  _meta:{type:string}; status?:string; nummer?:string; team?:string;
  termijnEinde?:string; besluit?:string; gronden?:string; horen?:{status:string;datum?:string;locatie?:string};
  adres?:string; lon?:number; lat?:number; categorie?:string; fotos?:string[]; beheerder?:string; streefdatum?:string;
};
export type ZaakProps = {
  z: Zaak; subject:string; me:Actor; volgende:string;
  request:(path:string,opts?:RequestInit)=>Promise<Response>;
  brieven:boolean; brp:boolean;
};
export type LijstProps = {
  lijst:Taak[]; totaal:number; me:Actor; naam:(id:string)=>string; kort:(id:string)=>string; nu:string;
};
export type SjabloonProps = {
  me:Actor; request:ZaakProps['request']; naam:(id:string)=>string;
};
export function datum(iso?:string){
  return iso ? new Date(iso).toLocaleDateString('nl-NL',{day:'numeric', month:'short',year:'numeric'}) : 'Niet gepland';
}
