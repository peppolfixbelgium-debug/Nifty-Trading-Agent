import type {Ipo} from "../lib/market-catalogue";
const rupee=(n:number|null)=>n===null?"Unavailable":"₹"+n.toLocaleString("en-IN",{maximumFractionDigits:2});
export default function IpoGmpObservation({issue,compact=false}:{issue:Ipo;compact?:boolean}){
 const observation=issue.gmpObservation;
 if(issue.gmp===null||!issue.gmpSource||!issue.gmpAsOf)return <p className="ipo-gmp-missing">No attributed grey-market quote for this issue yet — GMP is unofficial and many issues never have one.</p>;
 return <div className={"ipo-gmp-observation"+(compact?" compact":"")}>
   <div className="ipo-gmp-observation-head"><span>Unofficial reported premium</span><strong>{rupee(issue.gmp)}</strong></div>
   {observation&&(observation.minimum!==null&&observation.maximum!==null||observation.trackers!==null)&&<dl>{observation.minimum!==null&&observation.maximum!==null&&<div><dt>Reported range</dt><dd>{rupee(observation.minimum)+" – "+rupee(observation.maximum)}</dd></div>}{observation.trackers!==null&&<div><dt>Trackers reporting</dt><dd>{observation.trackers}</dd></div>}</dl>}
   <p>{observation?<a href={observation.sourceUrl} target="_blank" rel="noreferrer">GMP Today ↗</a>:issue.gmpSource} · {observation?"Sample feed update":"Source timestamp"} {new Date(issue.gmpAsOf).toLocaleString("en-IN",{timeZone:"Asia/Kolkata"})} IST</p>
   {!compact&&observation&&<p>Matched provider name: {observation.providerName}. The reported range is not a forecast and does not represent exchange-traded prices.</p>}
 </div>;
}
