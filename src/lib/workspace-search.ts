import { UNIVERSE } from "./universe.js";
import type { Listing } from "./market-catalogue.js";

export type WorkspaceLink = {id:string;label:string};
export type SearchItem = {kind:"workspace"|"stock";id:string;label:string;detail:string};
export function isResearchTicker(value:string):boolean {
  return /^[A-Z0-9&-]{1,20}$/.test(value);
}
const normalize = (value:string) => value.trim().toUpperCase().replace(/\.NS$/,"");
export function workspaceSearch(query:string, pages:readonly WorkspaceLink[], listings:readonly Listing[]):SearchItem[]{
  const q=normalize(query);
  const modules=pages.filter(p=>!q||p.label.toUpperCase().includes(q)).slice(0, q?4:6)
    .map(p=>({kind:"workspace" as const,id:p.id,label:p.label,detail:"Workspace"}));
  if(!q)return modules;
  const stocks=new Map<string,SearchItem>();
  for(const listing of listings) {
    if(listing.exchange!=="NSE"||!isResearchTicker(listing.symbol)||!listing.name.trim())continue;
    stocks.set(listing.symbol,{kind:"stock",id:listing.symbol,label:listing.symbol,detail:listing.name});
  }
  for(const stock of UNIVERSE){
    const symbol=normalize(stock.symbol);
    stocks.set(symbol,{kind:"stock",id:symbol,label:symbol,detail:stock.name});
  }
  const score=(item:SearchItem)=>item.id===q?0:item.detail.toUpperCase()===q?1:item.id.startsWith(q)?2:item.detail.toUpperCase().startsWith(q)?3:item.detail.toUpperCase().includes(q)||item.id.includes(q)?4:Infinity;
  const found=[...stocks.values()].filter(item=>Number.isFinite(score(item))).sort((a,b)=>score(a)-score(b)||a.id.localeCompare(b.id)).slice(0,8);
  return [...found,...modules];
}
export function exactSearchItem(query:string,items:readonly SearchItem[]):SearchItem|undefined{
  const q=normalize(query);
  if(!q)return;
  const exact=items.filter(item=>item.kind==="stock"?(item.id===q||item.detail.toUpperCase()===q):item.label.toUpperCase()===q);
  return exact.length===1?exact[0]:undefined;
}
