import {parseCsv,type Listing} from "./market-catalogue.js";
import type {HEATMAP_SCOPES} from "./index-heatmap.js";

// Fixed official archive filenames. Never construct a provider URL from arbitrary user input.
const FILES:Record<(typeof HEATMAP_SCOPES)[number],string>={
 "NIFTY TOTAL MARKET":"ind_niftytotalmarket_list.csv","NIFTY 50":"ind_nifty50list.csv","NIFTY NEXT 50":"ind_niftynext50list.csv",
 "NIFTY 100":"ind_nifty100list.csv","NIFTY 200":"ind_nifty200list.csv","NIFTY 500":"ind_nifty500list.csv",
 "NIFTY MIDCAP 150":"ind_niftymidcap150list.csv","NIFTY SMALLCAP 250":"ind_niftysmallcap250list.csv",
 "NIFTY BANK":"ind_niftybanklist.csv","NIFTY IT":"ind_niftyitlist.csv","NIFTY PHARMA":"ind_niftypharmalist.csv",
 "NIFTY AUTO":"ind_niftyautolist.csv","NIFTY FMCG":"ind_niftyfmcglist.csv","NIFTY METAL":"ind_niftymetallist.csv",
 "NIFTY ENERGY":"ind_niftyenergylist.csv","NIFTY REALTY":"ind_niftyrealtylist.csv","NIFTY FINANCIAL SERVICES":"ind_niftyfinancelist.csv"
};
export function indexConstituentUrl(scope:string):string|null{
 if(!Object.hasOwn(FILES,scope))return null;
 return "https://archives.nseindia.com/content/indices/"+FILES[scope as keyof typeof FILES];
}
export function parseIndexConstituents(csv:string):Listing[]{
 const [header,...records]=parseCsv(csv);if(!header)return [];
 const keys=header.map(s=>s.replace(/^\uFEFF/,"").trim().toUpperCase());
 const cols=["COMPANY NAME","SYMBOL","SERIES","ISIN CODE"].map(k=>keys.indexOf(k));
 if(cols.some(i=>i<0))return [];
 const rows:Listing[]=[];const seen=new Set<string>();
 for(const row of records){
  if(row.every(c=>!c.trim()))continue;
  const [name,symbol,series,isin]=cols.map(i=>row[i]?.trim()??"");
  // Exchange-published corporate-action dummy rows are not tradable instruments.
  if(/^DUMMY[A-Z0-9&.-]+$/.test(symbol)&&/^DUM[A-Z0-9]{9}$/.test(isin)&&/^Dummy\s/i.test(name))continue;
  // Reject malformed/duplicate lists in full, rather than silently understate coverage.
  if(!name||!/^[A-Z0-9&.-]{1,30}$/.test(symbol)||!/^[A-Z0-9]{1,3}$/.test(series)||!/^IN[A-Z0-9]{10}$/.test(isin)||seen.has(symbol))return [];
  seen.add(symbol);rows.push({exchange:"NSE",symbol,name,series});
 }
 return rows;
}
export async function fetchIndexConstituents(fetcher:typeof fetch,scope:string,now:()=>number){
 const url=indexConstituentUrl(scope);if(!url)return null;
 try{
  const response=await fetcher(url,{signal:AbortSignal.timeout(6000)});if(!response.ok)return null;
  const csv=await response.text();if(csv.length>1_000_000)return null;
  const rows=parseIndexConstituents(csv);if(!rows.length)return null;
  return {rows,at:new Date(now()).toISOString()};
 }catch{return null;}
}
