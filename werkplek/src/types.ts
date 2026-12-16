export type Actor = {id:string; claims?: {rol?:string; team?:string}};
export type Taak = {
  _meta:{subject:string}; zaak:string; titel?:string; naam?:string; module?:string;
  toelichting?:string; behandelaar?:string; team?:string; deadline?:string; prioriteit?:string;
};
type Zaak = {_meta:{type:string}; status?:string; team?:string; horen?:{status:string;datum?:string;locatie?:string}; besluit?:string; gronden?:string};
/** An open task in a case. `mijn`: for me or my team. */
export type OpenTaak = {titel:string; toelichting?:string; handeling?:string; deadline?:string; mijn:boolean; wie:string; behandelaar?:string};
/** One letter in a case, as the server lists them. */
export type BriefInfo = {id:string; sjabloon:string; titel:string; open:boolean; verzonden:boolean; log:{type:string;versie?:number;op:string;door?:string}[]; beslissing?:Record<string,unknown>|null};
export type ZaakProps = {
  z: Zaak; subject:string; me:Actor; handelingen:{type:string; title:string}[]; taken:OpenTaak[]; opBrieven?:(lijst:BriefInfo[])=>void;
  request:(path:string,opts?:RequestInit)=>Promise<Response>;
  brieven:boolean; brp:boolean;
};
export type LijstProps = {
  lijst:Taak[]; totaal:number; me:Actor; naam:(id:string)=>string; kort:(id:string)=>string; nu:string;
};
export type SjabloonProps = {
  me:Actor; request:ZaakProps['request']; naam:(id:string)=>string;
};
/** A deadline is the last second of a day in UTC; as a local time that is the next day. */
export const kalender=(iso:string)=>/T23:59:59(\.\d+)?Z$/.test(iso)?iso.slice(0,10):iso;
export function datum(iso?:string){
  return iso ? new Date(kalender(iso)).toLocaleDateString('nl-NL',{day:'numeric', month:'short',year:'numeric'}) : 'Niet gepland';
}
