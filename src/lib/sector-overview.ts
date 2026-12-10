import {heatmapCoverage,joinListingCoverage,type HeatmapRow} from "./index-heatmap.js";
export const SECTOR_SCOPES=["NIFTY BANK","NIFTY IT","NIFTY PHARMA","NIFTY AUTO","NIFTY FMCG","NIFTY METAL","NIFTY ENERGY","NIFTY REALTY","NIFTY FINANCIAL SERVICES"] as const;
export type SectorScope=(typeof SECTOR_SCOPES)[number];
export type SectorRow={scope:SectorScope;membershipAt:string|null;total:number|null;quoted:number;up:number;down:number;flat:number;mean:number|null};
export type SectorOverview={session:string|null;retrievedAt:string;stale:boolean;rows:SectorRow[]};
export function summarizeSector(scope:SectorScope,membership:{rows:readonly {symbol:string;name:string}[];at:string}|null,quotes:readonly HeatmapRow[]):SectorRow{
 if(!membership)return {scope,membershipAt:null,total:null,quoted:0,up:0,down:0,flat:0,mean:null};
 const rows=joinListingCoverage(membership.rows,quotes),c=heatmapCoverage(rows);
 // Comparable ranking uses complete coverage only: missing membership or prices are not zeros.
 const mean=c.total>0&&c.quoted===c.total?rows.reduce((sum,r)=>sum+(r.change??0),0)/c.total:null;
 return {scope,membershipAt:membership.at,total:c.total,quoted:c.quoted,up:c.up,down:c.down,flat:c.flat,mean};
}
export function rankedSectors(rows:readonly SectorRow[]){
 return [...rows].sort((a,b)=>(b.mean??-Infinity)-(a.mean??-Infinity)||a.scope.localeCompare(b.scope));
}
export function validSectorOverview(value:unknown):value is SectorOverview{
 if(!value||typeof value!=="object")return false;const s=value as SectorOverview;
 const date=(v:unknown)=>typeof v==="string"&&Number.isFinite(Date.parse(v));
 const day=(v:unknown)=>date(v)&&typeof v==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&new Date(v).toISOString().slice(0,10)===v;
 const count=(v:unknown)=>typeof v==="number"&&Number.isSafeInteger(v)&&v>=0;
 return date(s.retrievedAt)&&typeof s.stale==="boolean"&&(s.session===null||day(s.session))&&Array.isArray(s.rows)&&s.rows.length===SECTOR_SCOPES.length&&new Set(s.rows.map(r=>r?.scope)).size===SECTOR_SCOPES.length&&s.rows.every(r=>{
  if(!r||!SECTOR_SCOPES.includes(r.scope)||!count(r.quoted)||!count(r.up)||!count(r.down)||!count(r.flat)||r.up+r.down+r.flat!==r.quoted)return false;
  if(r.total===null)return r.membershipAt===null&&r.quoted===0&&r.mean===null;
  if(!count(r.total)||r.total<1||!date(r.membershipAt)||r.quoted>r.total)return false;
  return r.quoted===r.total?typeof r.mean==="number"&&Number.isFinite(r.mean):r.mean===null;
 })&&(s.session!==null?s.rows.some(r=>r.quoted>0):s.rows.every(r=>r.quoted===0));
}
