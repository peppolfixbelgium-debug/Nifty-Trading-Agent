import { useEffect, useState } from "react";
import { toCsv, downloadCsvFile, csvFilename } from "../lib/csv-export";
import { directoryNote, filterNotebook, notebookName, type ResearchNote } from "../lib/research-notebook";
import { workspaceSearch } from "../lib/workspace-search";
import type { Listing } from "../lib/market-catalogue";
type Directory = { rows: Listing[]; asOf: string; stale: boolean };
export default function ResearchNotebook({notes,onSave,onRemove,onResearch,onChart,onPinListing,storageAvailable,storageError}:{
 notes:ResearchNote[];onSave:(symbol:string,note:string)=>void;onRemove:(symbol:string)=>void;onResearch:(symbol:string)=>void;onChart:(symbol:string)=>void;onPinListing:(listing:Listing,asOf:string)=>void;storageAvailable:boolean;storageError:boolean;
}){
 const [query,setQuery]=useState("");
 const [editing,setEditing]=useState<string|null>(null);
 const [draft,setDraft]=useState("");
 const [filter,setFilter]=useState("");
 const [review,setReview]=useState<"all"|"todo"|"recorded">("all");
 const [directory,setDirectory]=useState<Directory|null>(null);
 const [lookup,setLookup]=useState<"idle"|"loading"|"ready"|"stale"|"error">("idle");
 const [removing,setRemoving]=useState<string|null>(null);
 useEffect(()=>{
   setDirectory(null);setLookup("idle");
   const q=query.trim().replace(/\.NS$/i,"");
   if(q.length<2)return;
   const controller=new AbortController();
   setLookup("loading");
   const timer=setTimeout(async()=>{
     try {
       const response=await fetch("/api/market-catalogue?"+new URLSearchParams({q,page:"1"}),{signal:controller.signal});
       if(!response.ok)throw Error("Directory unavailable");
       const body=await response.json();
       if(!Array.isArray(body.rows)||typeof body.stale!=="boolean"||typeof body.asOf!=="string"||!Number.isFinite(Date.parse(body.asOf)))throw Error("Invalid directory");
       if(!controller.signal.aborted){setDirectory(body);setLookup(body.stale?"stale":"ready");}
     }catch{if(!controller.signal.aborted)setLookup("error");}
   },250);
   return()=>{clearTimeout(timer);controller.abort();};
 },[query]);
 const eligible=(directory&&!directory.stale?directory.rows:[]).filter(r=>r&&typeof r==="object"&&directoryNote(r,directory!.asOf));
 const suggestions=query.trim()?workspaceSearch(query,[],eligible).filter(s=>!notes.some(n=>n.symbol===s.id+".NS")):[];
 const visible=filterNotebook(notes,filter,review);
 const recorded=notes.filter(n=>n.note.trim()).length;
 return <section className="v2-notebook" aria-labelledby="notebook-title">
   <header className="v2-notebook-intro"><div><div className="section-kicker">Personal research</div><h1 id="notebook-title">Research notebook</h1><p>Build a research shortlist across eligible NSE equities. Record your hypothesis, evidence gaps and next review questions.</p></div></header>
   <div className="notebook-metrics" aria-label="Notebook overview">{([["all","Saved instruments",notes.length],["todo","Needs thesis",notes.length-recorded],["recorded","Thesis recorded",recorded]] as const).map(([id,label,value])=><button type="button" key={id} aria-pressed={review===id} onClick={()=>setReview(id)}><span>{label}</span><strong>{value}</strong></button>)}</div>
   {storageError?<p className="inline-warning" role="alert">Saved notebook data could not be read. The original data is preserved; edits are disabled to prevent data loss.</p>:!storageAvailable&&<p className="inline-warning" role="status">Browser storage unavailable. Changes last only for this session.</p>}
   <div className="v2-notebook-tools"><div><label htmlFor="notebook-add">Add an instrument</label><input id="notebook-add" placeholder="Search NSE ticker or company" value={query} disabled={storageError} onChange={e=>{setQuery(e.target.value);setDirectory(null);}}/><p className="notebook-hint" role="status">{lookup==="loading"?"Searching NSE directory…":lookup==="error"?"Directory unavailable · curated stocks only.":lookup==="stale"?"Directory cached · new non-curated saves unavailable.":lookup==="ready"?"NSE EQ listings + curated stocks.":"Search at least two characters to discover NSE listings."}</p>{query.trim()&&<div className="v2-notebook-suggestions">{suggestions.map(s=><button key={s.id} onClick={()=>{const match=eligible.find(r=>r.symbol===s.id);if(match&&directory)onPinListing(match,directory.asOf);else onSave(s.id+".NS","");setQuery("");}}><strong>{s.id}</strong><span>{s.detail}</span><b aria-hidden="true">+</b></button>)}{!suggestions.length&&lookup!=="loading"&&<p>No unsaved matching instruments.</p>}</div>}</div><div><label htmlFor="notebook-filter">Find in notebook</label><input id="notebook-filter" value={filter} onChange={e=>setFilter(e.target.value)} placeholder="Search saved research"/><p className="notebook-hint">{visible.length} of {notes.length} instruments displayed</p></div></div>
   <div className="v2-notebook-grid">
   {visible.map(n=><article key={n.symbol} className="v2-note-card"><div className="v2-note-heading"><div><h2>{n.symbol.replace(".NS","")}</h2><p>{notebookName(n)}</p></div><span className="v2-note-tag">{n.note.trim()?"Thesis recorded":"Needs thesis"}</span></div>
    {n.directory&&<p className="notebook-hint">NSE EQ listing saved from {new Date(n.directory.listedAt).toLocaleDateString("en-IN")} catalogue · chart coverage rechecked on open.</p>}
    {editing===n.symbol?<form onSubmit={e=>{e.preventDefault();onSave(n.symbol,draft);setEditing(null);}}><label htmlFor="note-edit">Research thesis</label><textarea id="note-edit" maxLength={2000} rows={5} value={draft} onChange={e=>setDraft(e.target.value)}/><small>{draft.length} / 2000</small><div className="v2-note-actions"><button className="scan-button" type="submit">Save note</button><button type="button" onClick={()=>setEditing(null)}>Cancel</button></div></form>:<><p className="v2-note-body">{n.note||"No thesis recorded yet. Add your research hypothesis."}</p><small className="v2-note-date">Updated {new Date(n.savedAt).toLocaleDateString("en-IN")}</small><div className="v2-note-actions"><button disabled={storageError} onClick={()=>{setEditing(n.symbol);setDraft(n.note);}}>Edit note</button><button onClick={()=>onChart(n.symbol)}>Chart ↗</button><button onClick={()=>onResearch(n.symbol.replace(".NS",""))}>Research ↗</button>{removing===n.symbol?<><button className="v2-note-remove" onClick={()=>{onRemove(n.symbol);setRemoving(null);}}>Confirm remove</button><button onClick={()=>setRemoving(null)}>Cancel</button></>:<button className="v2-note-remove" disabled={storageError} onClick={()=>setRemoving(n.symbol)}>Remove</button>}</div></>}
   </article>)}
   {!visible.length&&<div className="v2-notebook-empty"><strong>{notes.length?"No matching research":"Start your research collection"}</strong><p>{notes.length?"Try a different search or select Saved instruments.":"Add an instrument above or save one from the market directory or scanner."}</p></div>}
   </div><div className="export-row"><button type="button" className="export-button" disabled={!notes.length} onClick={() => downloadCsvFile(csvFilename("notebook"), toCsv(["symbol","name","note","saved_at"], notes.map(n=>[n.symbol,notebookName(n),n.note,n.savedAt])))}>↓ Export notebook CSV</button><span>Your notes, your file. Export any time — no lock-in.</span></div>
   <p className="v2-notebook-foot">Private to this browser. No orders, live positions, or cloud synchronization.</p>
 </section>;
}
