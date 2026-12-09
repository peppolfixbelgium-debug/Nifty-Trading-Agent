export type Listing = {exchange:"NSE"|"BSE";symbol:string;name:string;series:string};
export type GmpObservation={minimum:number|null;maximum:number|null;trackers:number|null;providerName:string;sourceUrl:string;sample:true};
export type Ipo = {name:string;exchange:string;opens:string;closes:string;priceLow:number|null;priceHigh:number|null;gmp:number|null;gmpSource:string|null;gmpAsOf:string|null;gmpObservation?:GmpObservation};
export function parseCsv(text:string):string[][] {
 const rows:string[][]=[];let row:string[]=[],field="",quoted=false;
 for(let i=0;i<text.length;i++){const c=text[i];if(c==='"'){if(quoted&&text[i+1]==='"'){field+='"';i++;}else quoted=!quoted;}else if(!quoted&&c===','){row.push(field);field="";}else if(!quoted&&c==='\n'){row.push(field.replace(/\r$/,""));rows.push(row);row=[];field="";}else field+=c;}
 if(field||row.length){row.push(field.replace(/\r$/,""));rows.push(row);}return rows;
}
export function parseNseListings(text:string):Listing[]{
 const [header,...rows]=parseCsv(text); if(!header)return [];
 const keys=header.map(s=>s.replace(/^\uFEFF/,"").trim().toUpperCase());
 const symbol=keys.indexOf("SYMBOL"),name=keys.indexOf("NAME OF COMPANY"),series=keys.indexOf("SERIES");
 if([symbol,name,series].some(i=>i<0))return [];
 const seen=new Set<string>();return rows.flatMap(r=>{const s=r[symbol]?.trim(),n=r[name]?.trim(),t=r[series]?.trim();if(!s||!n||!t||seen.has(s)||!/^[A-Z0-9&.-]{1,30}$/.test(s))return [];seen.add(s);return [{exchange:"NSE" as const,symbol:s,name:n,series:t}];});
}
export function searchListings(rows:Listing[],q:string,page:number,size=30){
 const needle=q.trim().toLowerCase();const found=rows.filter(r=>!needle||(r.symbol+" "+r.name+" "+r.series).toLowerCase().includes(needle));
 return {total:found.length,rows:found.slice((page-1)*size,page*size),page,pageSize:size};
}
export function parseIpos(input:unknown):Ipo[]{
 if(!Array.isArray(input))return [];
 const date=(v:unknown):v is string=>typeof v==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
 const num=(v:unknown)=>typeof v==="number"&&Number.isFinite(v)?v:null;
 return input.flatMap((r: any)=>{if(!r||typeof r.name!=="string"||!r.name.trim()||typeof r.exchange!=="string"||!date(r.opens)||!date(r.closes)||r.opens>r.closes)return [];
 const attributed=typeof r.gmpSource==="string"&&r.gmpSource.trim()&&typeof r.gmpAsOf==="string"&&Number.isFinite(Date.parse(r.gmpAsOf));
 return [{name:r.name,exchange:r.exchange,opens:r.opens,closes:r.closes,priceLow:num(r.priceLow),priceHigh:num(r.priceHigh),gmp:attributed?num(r.gmp):null,gmpSource:attributed?r.gmpSource:null,gmpAsOf:attributed?r.gmpAsOf:null}];});
}

export type PublicIpo = Ipo & {slug?:string;listingDate?:string;board:string;status:string;subscription:number|null;priceBand:string|null};
const finite = (n:unknown):number|null => typeof n==="number"&&Number.isFinite(n)?n:null;
const str = (v:unknown):string => typeof v==="string"?v:"";
export function parsePublicIpoIndex(payload:unknown,today:string):PublicIpo[]{
 const data=payload as {issues?:unknown};if(!Array.isArray(data?.issues))throw Error("Invalid IPO index");
 const cutoff=new Date(today+"T00:00:00Z");cutoff.setUTCDate(cutoff.getUTCDate()-45);
 return data.issues.flatMap(r=>{
  if(!r||r.offer_type!=="ipo"||typeof r.close!=="string"||r.close<cutoff.toISOString().slice(0,10))return [];
  const parsed=parseIpos([{name:r.name,exchange:"Indian exchanges",opens:r.open,closes:r.close,priceLow:null,priceHigh:null}])[0];
  if(!parsed)return [];
  // Contradictory historical listing dates indicate an unreliable issue record.
  if(typeof r.listing==="string"&&r.listing<parsed.closes)return [];
  return [{...parsed,slug:typeof r.slug==="string"?r.slug:undefined,listingDate:typeof r.listing==="string"?r.listing:undefined,board:str(r.board),status:parsed.opens>today?"Upcoming":parsed.closes>=today?"Open":r.listing&&r.listing<=today?"Listed":"Closed",subscription:finite(r.sub),priceBand:str(r.band)||null}];
 }).sort((a,b)=>a.opens.localeCompare(b.opens));
}
export type GmpSample={rows:PublicIpo[];tracked:number|null;asOf:string};
const boardKey=(s:string)=>s.trim().toLowerCase();
const legalNameKey=(s:string)=>s.trim().toLowerCase().replace(/\s+/g," ").replace(/\s+(?:limited|ltd\.?)$/,"").trim();
const count=(n:unknown):number|null=>typeof n==="number"&&Number.isSafeInteger(n)&&n>=0?n:null;
export function parseGmpSample(payload:unknown):GmpSample{
 const data=payload as {ipos?:unknown;updated_at?:unknown;n_ipos_tracked?:unknown;sample?:unknown};
 if(!Array.isArray(data?.ipos)||data.sample!==true||typeof data.updated_at!=="string"||!Number.isFinite(Date.parse(data.updated_at)))throw Error("Invalid GMP sample");
 const asOf=data.updated_at;
 return {asOf,tracked:count(data.n_ipos_tracked),rows:data.ipos.flatMap(r=>{
  if(!r)return [];
  const parsed=parseIpos([{name:r.name,exchange:"Indian exchanges",opens:r.open_date,closes:r.close_date,priceLow:null,priceHigh:null,gmp:r.gmp_median,gmpSource:"GMP Today (median of reported trackers; sample)",gmpAsOf:asOf}])[0];
  if(!parsed)return [];
  const min=finite(r.gmp_min),max=finite(r.gmp_max),rangeValid=parsed.gmp!==null&&min!==null&&max!==null&&min<=parsed.gmp&&parsed.gmp<=max;
  const slug=typeof r.slug==="string"&&/^[a-z0-9][a-z0-9-]{0,149}$/.test(r.slug)?r.slug:null;
  return [{...parsed,board:str(r.type),status:str(r.status),subscription:finite(r.subscription),priceBand:finite(r.price_band)===null?null:"Reported reference ₹"+r.price_band,
    gmpObservation:{minimum:rangeValid?min:null,maximum:rangeValid?max:null,trackers:count(r.gmp_sources),providerName:parsed.name,sourceUrl:slug?"https://gmptoday.in/ipo/"+slug+"/":"https://gmptoday.in",sample:true as const}}];
 })};
}
// A feed timestamp is not an individual trade timestamp. Reject future and old observations
// for current calendar attachment; the standalone sample may still show its original date.
export function isCurrentGmpSample(sample:Pick<GmpSample,"asOf">,now=Date.now()){
 const age=now-Date.parse(sample.asOf);return Number.isFinite(age)&&age>=-5*60_000&&age<=24*60*60_000;
}
export function currentCalendarGmp<T extends Ipo>(issue:T,now=Date.now()):T {
 if(!issue.gmpObservation||issue.gmpAsOf&&isCurrentGmpSample({asOf:issue.gmpAsOf},now))return issue;
 const {gmpObservation:_,...rest}=issue;
 return {...rest,gmp:null,gmpSource:null,gmpAsOf:null} as T;
}
function identityKey(r:PublicIpo){
 const name=legalNameKey(r.name),board=boardKey(r.board);
 return name&&["sme","mainboard"].includes(board)?[name,board,r.opens,r.closes].join("|"):null;
}
export function attachGmpSample(calendar:readonly PublicIpo[],sample:GmpSample,now=Date.now()):PublicIpo[]{
 if(!isCurrentGmpSample(sample,now))return [...calendar];
 const counts=new Map<string,number>(),matches=new Map<string,PublicIpo[]>();
 for(const r of calendar){const key=identityKey(r);if(key)counts.set(key,(counts.get(key)??0)+1);}
 for(const r of sample.rows){const key=identityKey(r);if(key)matches.set(key,[...(matches.get(key)??[]),r]);}
 return calendar.map(r=>{
   const key=identityKey(r);if(!key||counts.get(key)!==1||matches.get(key)?.length!==1||!["open","upcoming"].includes(r.status.toLowerCase()))return r;
   const source=matches.get(key)![0];
   if(source.gmp===null||!source.gmpObservation||!source.gmpAsOf||!source.gmpSource||r.gmp!==null)return r;
   return {...r,gmp:source.gmp,gmpAsOf:source.gmpAsOf,gmpSource:source.gmpSource,gmpObservation:source.gmpObservation};
 });
}

export function filterIpos<T extends Ipo>(rows:readonly T[],query:string,status:string,board:string):T[]{
 const needle=query.trim().toLowerCase();
 return rows.filter(r=>{
  const item=r as T & Partial<PublicIpo>;
  return (!needle||r.name.toLowerCase().includes(needle))&&(status==="all"||(status==="active"?["open","upcoming"].includes(item.status?.toLowerCase()??""):item.status?.toLowerCase()===status))&&(board==="all"||item.board?.toLowerCase()===board);
 });
}

export function prioritizeIpos<T extends Ipo>(rows:readonly T[]):T[]{
 const rank=(r:T)=>({open:0,upcoming:1,closed:2,listed:3}[((r as T & Partial<PublicIpo>).status??"").toLowerCase()]??4);
 return [...rows].sort((a,b)=>rank(a)-rank(b)||(rank(a)<2?a.opens.localeCompare(b.opens):b.closes.localeCompare(a.closes))||a.name.localeCompare(b.name));
}

export function classifyIpoWindow(opens:string,closes:string,today:string):"Upcoming"|"Open"|"Closed"{return opens>today?"Upcoming":closes>=today?"Open":"Closed";}

