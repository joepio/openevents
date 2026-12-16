/** De bestanden van een dienst in `diensten/<id>/`, zoals GET /diensten/{id} ze geeft. */
export type Stap = {
  id:string; fase:string; bouwblok:string;
  klant?:string; frontstage?:string; backstage?:string; ondersteunend?:string;
  handelingen:string[]; vragen?:string[]; werkstap:string|null; kanalen?:string[];
  pijnpunt?:string; ontbreekt?:string;
  kpis?:string[]; systemen?:string[]; gegevens?:string[];
};
export type Blueprint = {
  dienst:string; titel:string; versie:string; status:string; module?:string; profiel?:string;
  lanes:Record<string,string>; lagen?:Record<string,string>; fasen:string[]; stappen:Stap[];
};
export type Toegang = {read?:string; fields?:string|string[]};
export type Doel = {
  id:string; version:string; title:string; description?:string;
  legalBasis?:{type:string;title:string;url?:string}[]; actor?:string;
  access?:Record<string,Toegang>;
};
export type Doelbindingen = {purposes:Doel[]; bindings:{workflow:string;purpose:string;version:string;processingActivity?:string}[]};
export type Bron = {id:string; titel:string; soort?:string; url?:string; gecontroleerd?:string; opmerking?:string};
export type Regel = {
  id:string; tekst:string; soort?:string; status?:string; bronnen?:string[];
  stappen?:string[]; handelingen?:string[]; parameters?:Record<string,unknown>;
  uitleg?:Record<string,string>;
};
export type Juridisch = {doelgroepen?:Record<string,string>; bronnen:Bron[]; regels:Regel[]};
export type Bouwblok = {id:string; titel:string; omschrijving?:string; openevents?:string};
export type Dienst = {
  id:string; blueprint:Blueprint; doelbindingen?:Doelbindingen|null; juridisch?:Juridisch|null;
  bouwblokken?:{bouwblokken:Bouwblok[]}|null;
};
export type DienstInfo = {id:string; titel:string; versie:string; status:string; profiel?:string; fasen:string[]; stappen:number};
export type Handeling = {title?:string; rule?:string; module?:string; op?:string};
export type DienstenProps = {
  id?:string;
  request:(path:string,opts?:RequestInit)=>Promise<Response>;
};
