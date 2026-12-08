export const HEATMAP_SCOPES = ["NIFTY TOTAL MARKET","NIFTY 50","NIFTY NEXT 50","NIFTY 100","NIFTY 200","NIFTY 500","NIFTY MIDCAP 150","NIFTY SMALLCAP 250","NIFTY BANK","NIFTY IT","NIFTY PHARMA","NIFTY AUTO","NIFTY FMCG","NIFTY METAL","NIFTY ENERGY","NIFTY REALTY","NIFTY FINANCIAL SERVICES"] as const;
export type HeatmapRow={symbol:string;name:string;change:number|null;volume:number|null};
export function parseIndexHeatmap(payload:unknown,scope:string):HeatmapRow[]{
 const data=(payload as {data?:unknown})?.data;
 if(!Array.isArray(data))throw Error("Invalid index snapshot");
 const seen=new Set<string>();
 return data.flatMap(r=>{
 if(!r||typeof r.symbol!=="string"||r.symbol===scope||r.symbol.includes(" ")||!/^[A-Z0-9&.-]{1,30}$/.test(r.symbol)||seen.has(r.symbol))return [];
 seen.add(r.symbol);
 const num=(x:unknown)=>typeof x==="number"&&Number.isFinite(x)?x:null;
 return [{symbol:r.symbol,name:typeof r.meta?.companyName==="string"?r.meta.companyName:r.symbol,change:num(r.pChange),volume:num(r.totalTradedVolume)}];
 });
}

export function joinListingCoverage(listings:readonly {symbol:string;name:string}[],quotes:readonly HeatmapRow[]):HeatmapRow[]{
 const lookup=new Map(quotes.map(r=>[r.symbol,r]));
 return listings.map(r=>({...r,change:lookup.get(r.symbol)?.change??null,volume:lookup.get(r.symbol)?.volume??null}));
}
