import { useState } from "react";
import { UNIVERSE } from "../lib/universe";
import type { ResearchNote } from "../lib/research-notebook";
export default function ResearchNotebook({notes,onSave,onRemove,onResearch,onChart,storageAvailable}:{
 notes:ResearchNote[];onSave:(symbol:string,note:string)=>void;onRemove:(symbol:string)=>void;onResearch:(symbol:string)=>void;onChart:(symbol:string)=>void;storageAvailable:boolean;
}){
 const [query,setQuery]=useState("");
 const [editing,setEditing]=useState<string|null>(null);
 const [draft,setDraft]=useState("");
 const [filter,setFilter]=useState("");
 const suggestions=UNIVERSE.filter(s=>query.trim()&&(s.symbol+" "+s.name).toLowerCase().includes(query.trim().toLowerCase())&&!notes.some(n=>n.symbol===s.symbol)).slice(0,6);
 const visible=notes.filter(n=>(n.symbol+" "+n.note+" "+UNIVERSE.find(s=>s.symbol===n.symbol)?.name).toLowerCase().includes(filter.toLowerCase()));
 return <section className="v2-notebook" aria-labelledby="notebook-title">
   <header className="v2-notebook-intro"><div><div className="section-kicker">PERSONAL RESEARCH</div><h1 id="notebook-title">Research notebook</h1><p>Save instruments worth revisiting. Record hypotheses, evidence gaps and questions before your next review.</p></div><div className="v2-notebook-total"><small>Saved instruments</small><strong>{notes.length}</strong></div></header>
   {!storageAvailable&&<p className="inline-warning" role="status">Browser storage unavailable. Changes last only for this session.</p>}
   <div className="v2-notebook-tools"><div><label htmlFor="notebook-add">Add an instrument</label><input id="notebook-add" placeholder="Search ticker or company" value={query} onChange={e=>setQuery(e.target.value)}/>{query.trim()&&<div className="v2-notebook-suggestions">{suggestions.map(s=><button key={s.symbol} onClick={()=>{onSave(s.symbol,"");setQuery("");}}><strong>{s.symbol.replace(".NS","")}</strong><span>{s.name}</span><b>+</b></button>)}{!suggestions.length&&<p>No unsaved matching instruments.</p>}</div>}</div><div><label htmlFor="notebook-filter">Find in notebook</label><input id="notebook-filter" value={filter} onChange={e=>setFilter(e.target.value)} placeholder="Search saved research"/></div></div>
   <div className="v2-notebook-grid">
   {visible.map(n=><article key={n.symbol} className="v2-note-card"><div className="v2-note-heading"><div><h2>{n.symbol.replace(".NS","")}</h2><p>{UNIVERSE.find(s=>s.symbol===n.symbol)?.name}</p></div><span className="v2-note-tag">Research</span></div>
    {editing===n.symbol?<form onSubmit={e=>{e.preventDefault();onSave(n.symbol,draft);setEditing(null);}}><label htmlFor="note-edit">Research thesis</label><textarea id="note-edit" maxLength={2000} rows={5} value={draft} onChange={e=>setDraft(e.target.value)}/><small>{draft.length} / 2000</small><div className="v2-note-actions"><button className="scan-button" type="submit">Save note</button><button type="button" onClick={()=>setEditing(null)}>Cancel</button></div></form>:<><p className="v2-note-body">{n.note||"No thesis recorded yet. Add your research hypothesis."}</p><small className="v2-note-date">Updated {new Date(n.savedAt).toLocaleDateString("en-IN")}</small><div className="v2-note-actions"><button onClick={()=>{setEditing(n.symbol);setDraft(n.note);}}>Edit note</button><button onClick={()=>onChart(n.symbol)}>Chart ↗</button><button onClick={()=>onResearch(n.symbol.replace(".NS",""))}>Research ↗</button><button className="v2-note-remove" onClick={()=>onRemove(n.symbol)}>Remove</button></div></>}
   </article>)}
   {!visible.length&&<div className="v2-notebook-empty"><strong>{notes.length?"No matching research":"Start your research collection"}</strong><p>{notes.length?"Try a different search.":"Add an instrument above or save one from the market scanner."}</p></div>}
   </div><p className="v2-notebook-foot">Private to this browser. No orders, live positions, or cloud synchronization.</p>
 </section>;
}
