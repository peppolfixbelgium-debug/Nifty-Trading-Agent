export type Listing = {exchange:"NSE"|"BSE";symbol:string;name:string;series:string};
export type Ipo = {name:string;exchange:string;opens:string;closes:string;priceLow:number|null;priceHigh:number|null;gmp:number|null;gmpSource:string|null;gmpAsOf:string|null};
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
 const date=(v:unknown):v is string=>typeof v==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v));
 const num=(v:unknown)=>typeof v==="number"&&Number.isFinite(v)?v:null;
 return input.flatMap((r: any)=>{if(!r||typeof r.name!=="string"||!r.name.trim()||typeof r.exchange!=="string"||!date(r.opens)||!date(r.closes)||r.opens>r.closes)return [];
 const attributed=typeof r.gmpSource==="string"&&r.gmpSource.trim()&&typeof r.gmpAsOf==="string"&&Number.isFinite(Date.parse(r.gmpAsOf));
 return [{name:r.name,exchange:r.exchange,opens:r.opens,closes:r.closes,priceLow:num(r.priceLow),priceHigh:num(r.priceHigh),gmp:attributed?num(r.gmp):null,gmpSource:attributed?r.gmpSource:null,gmpAsOf:attributed?r.gmpAsOf:null}];});
}
