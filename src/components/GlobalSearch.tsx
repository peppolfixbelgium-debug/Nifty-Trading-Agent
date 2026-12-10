import {useEffect,useId,useRef,useState} from "react";
import {exactSearchItem,workspaceSearch,type SearchItem,type WorkspaceLink} from "../lib/workspace-search";
import type {Listing} from "../lib/market-catalogue";

type Props={pages:readonly WorkspaceLink[];onResearch:(symbol:string)=>void;onNavigate:(id:string)=>void};
type DirectoryState="idle"|"loading"|"ready"|"stale"|"error";
export default function GlobalSearch({pages,onResearch,onNavigate}:Props){
  const [query,setQuery]=useState(""),[open,setOpen]=useState(false),[active,setActive]=useState<string|null>(null);
  const [directory,setDirectory]=useState<Listing[]>([]),[state,setState]=useState<DirectoryState>("idle"),[message,setMessage]=useState("");
  const input=useRef<HTMLInputElement>(null),root=useRef<HTMLFormElement>(null);
  const listId=useId(),statusId=useId();
  const options=workspaceSearch(query,pages,directory);
  const key=(item:SearchItem)=>item.kind+":"+item.id;
  const selected=options.find(item=>key(item)===active);
  const index=selected?options.indexOf(selected):-1;
  useEffect(()=>{
    if(open&&index>=0)document.getElementById(listId+"-"+index)?.scrollIntoView({block:"nearest"});
  },[open,index,listId]);
  useEffect(()=>{
    const onKey=(event:KeyboardEvent)=>{
      if((event.metaKey||event.ctrlKey)&&event.key.toLowerCase()==="k"&&!root.current?.closest("[aria-hidden=true]")){
        event.preventDefault();input.current?.focus();setOpen(true);
      }
    };
    document.addEventListener("keydown",onKey);
    return()=>document.removeEventListener("keydown",onKey);
  },[]);
  useEffect(()=>{
    const q=query.trim().replace(/\.NS$/i,"");
    setDirectory([]);setState("idle");
    if(!open||q.length<2)return;
    const controller=new AbortController();
    setState("loading");
    const timer=setTimeout(async()=>{
      try{
        const response=await fetch("/api/market-catalogue?"+new URLSearchParams({q,page:"1"}),{signal:controller.signal});
        if(!response.ok)throw Error("Directory unavailable");
        const body=await response.json() as {rows?:Listing[];stale?:boolean};
        if(!Array.isArray(body.rows))throw Error("Invalid directory");
        if(!controller.signal.aborted){setDirectory(body.rows);setState(body.stale?"stale":"ready");}
      }catch{if(!controller.signal.aborted)setState("error");}
    },250);
    return()=>{clearTimeout(timer);controller.abort();};
  },[query,open]);
  function choose(item:SearchItem){
    setOpen(false);setQuery("");setActive(null);setMessage("");input.current?.blur();
    if(item.kind==="stock")onResearch(item.id);else onNavigate(item.id);
  }
  return <form ref={root} className="v2-search v2-global-search" role="search" onBlur={event=>{if(!event.currentTarget.contains(event.relatedTarget)){setOpen(false);setActive(null);}}} onSubmit={event=>{
    event.preventDefault();const match=selected??exactSearchItem(query,options);
    if(match)choose(match);else{setOpen(true);setMessage("Choose a matching stock or workspace.");}
  }}>
    <span aria-hidden="true" className="v2-search-symbol">⌕</span>
    <input ref={input} role="combobox" aria-label="Search NSE stocks and workspaces" aria-autocomplete="list" aria-expanded={open} aria-controls={listId} aria-activedescendant={open&&index>=0?listId+"-"+index:undefined} aria-describedby={open?statusId:undefined} placeholder="Search stocks or tools" value={query} autoComplete="off" onFocus={()=>setOpen(true)} onChange={event=>{setQuery(event.target.value);setDirectory([]);setActive(null);setMessage("");setOpen(true);}} onKeyDown={event=>{
      if(event.key==="Escape"){event.preventDefault();setOpen(false);setActive(null);return;}
      if(event.key==="ArrowDown"||event.key==="ArrowUp"){event.preventDefault();setOpen(true);if(options.length){const next=event.key==="ArrowDown"?(index+1)%options.length:(index<=0?options.length-1:index-1);setActive(key(options[next]));}}
    }}/>
    <button type="submit" disabled={!query.trim()} aria-label="Open search match">Go</button>
    <kbd aria-hidden="true">Ctrl K</kbd>
    {open&&<div className="v2-command-popup">
      <div className="v2-command-heading">Quick search <span>↑ ↓ · Enter</span></div>
      <div id={listId} role="listbox" aria-label="Search results" className="v2-command-options">
        {options.map((item,i)=><div id={listId+"-"+i} key={key(item)} role="option" aria-selected={key(item)===active} className="v2-command-option" onMouseDown={event=>event.preventDefault()} onClick={()=>choose(item)}>
          <span className="v2-command-icon" aria-hidden="true">{item.kind==="stock"?"↗":"▦"}</span><span className="v2-command-copy"><strong>{item.label}</strong><small>{item.detail}</small></span><span className="v2-command-kind">{item.kind==="stock"?"NSE":"Tool"}</span>
        </div>)}
      </div>
      <p id={statusId} role="status" className="v2-command-status">{message|| (state==="loading"?"Searching NSE directory…":state==="error"?"NSE directory unavailable · curated stocks only.":state==="stale"?"Cached NSE listings · refresh unavailable.":!options.length?"No matching stock or workspace.":state==="ready"?"NSE directory + curated stocks · research availability varies.":"Search by ticker, company or workspace.")}</p>
    </div>}
  </form>;
}
