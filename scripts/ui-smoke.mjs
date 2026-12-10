import {scanFixture,chartFixture,strategyFixture} from "./ui-fixtures.mjs";
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
const browser = await chromium.launch({headless:true});
await mkdir("ui-evidence",{recursive:true});
const failures=[];
try {
 for (const width of [320,390,768,1440]) {
  for (const theme of ["dark","light"]) {
  const page=await browser.newPage({viewport:{width,height:900}});
  await page.route("**/api/**",route=>route.fulfill({status:503,contentType:"application/json",body:JSON.stringify({error:"Fixture: provider unavailable"})}));
   await page.addInitScript(theme=>localStorage.setItem("nifty-v2-theme",theme),theme);
   for (const view of ["overview","scanner","institutional","research","charts","options","strategy","backtest","activity","notebook","paper","heatmap","directory","ipo"]) {
    await page.goto("http://127.0.0.1:4173/?view="+view);
    await page.locator(".v2-header").waitFor();
    await page.locator(".v2-main").waitFor();
    await page.waitForTimeout(100);
    const contrastFailures=await page.evaluate(()=>{
      const rgb=s=>s.match(/[\d.]+/g)?.slice(0,4).map(Number);
      const luminance=c=>c.slice(0,3).map(v=>{v/=255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4;}).reduce((a,v,i)=>a+v*[.2126,.7152,.0722][i],0);
      const results=[];
      for(const el of document.querySelectorAll(".v2-main h2,.v2-main .section-kicker,.v2-main .scan-button,.v2-main .backtest-run-button,.v2-main .lt-primary-btn,.v2-main .filter-tab.selected,.v2-main .premium-select-trigger")){
        if(!el.getClientRects().length || el.disabled)continue;
        const foreground=rgb(getComputedStyle(el).color);
        let background;
        for(let parent=el;parent;parent=parent.parentElement){const value=rgb(getComputedStyle(parent).backgroundColor);if(value && (value.length===3 || value[3]===1)){background=value;break;}}
        if(!foreground || !background)continue;
        const a=luminance(foreground),b=luminance(background),ratio=(Math.max(a,b)+.05)/(Math.min(a,b)+.05);
        if(ratio<4.5)results.push({label:el.textContent.trim().slice(0,80),ratio:Math.round(ratio*100)/100});
      }
      return results;
    });
    if(contrastFailures.length)failures.push({width,theme,view,contrastFailures});
    const dimensions=await page.evaluate(()=>({viewport:innerWidth,document:document.documentElement.scrollWidth}));
    if (dimensions.document>dimensions.viewport+1) failures.push({width,theme,view,...dimensions});
    await page.screenshot({path:`ui-evidence/${width}-${theme}-${view}.png`,fullPage:true});
    if (view==="institutional") {
     await page.getByRole("button",{name:/date preset:/i}).click();
     const menu=page.getByRole("listbox",{name:"date preset"});
     await menu.waitFor();
     const box=await menu.boundingBox();
     if (!(box && box.x>=0 && box.x+box.width<=width+1 && box.y>=0 && box.y+box.height<=901)) failures.push({width,theme,view,dropdown:box});
     await page.screenshot({path:`ui-evidence/${width}-${theme}-dropdown.png`});
     await page.keyboard.press("Escape");
     assert.equal(await menu.count(),0);
    }
   }
   // Exercise the new global search, including a symbol outside the curated scanner.
   await page.route("**/api/market-catalogue?q=**",route=>route.fulfill({json:{rows:[{symbol:"NEWCO",name:"New Company Fixture",exchange:"NSE",series:"EQ"}],total:1,universeSize:2500,stale:false}}));
   await page.goto("http://127.0.0.1:4173/?view=overview");
   const globalSearch=page.getByRole("combobox",{name:"Search NSE stocks and workspaces"});
   await globalSearch.fill("NEWCO");
   const newCompany=page.getByRole("option",{name:/NEWCO New Company Fixture/});
   await newCompany.waitFor();
   const searchBounds=await page.locator(".v2-command-popup").boundingBox();
   if(!searchBounds||searchBounds.x<0||searchBounds.x+searchBounds.width>width+1||searchBounds.y+searchBounds.height>901)failures.push({width,theme,view:"global search",searchBounds});
   await page.screenshot({path:`ui-evidence/${width}-${theme}-global-search.png`});
   await globalSearch.press("ArrowDown");
   await globalSearch.press("Enter");
   await page.waitForURL("**/?view=research");
   await page.getByPlaceholder("e.g. RELIANCE, INFY, HDFCBANK").waitFor();
   assert.equal(await page.getByPlaceholder("e.g. RELIANCE, INFY, HDFCBANK").inputValue(),"NEWCO");
   await globalSearch.fill("IPO intelligence");
   await globalSearch.press("Enter");
   await page.waitForURL("**/?view=ipo");
   await page.unroute("**/api/market-catalogue?q=**");
   await globalSearch.fill("RELIANCE");
   await page.getByText("NSE directory unavailable · curated stocks only.",{exact:true}).waitFor();
   await globalSearch.press("Escape");
   assert.equal(await page.getByRole("listbox",{name:"Search results"}).count(),0);
   if(width<=900){
     await page.getByRole("button",{name:"Open navigation"}).click();
     const drawer=page.getByRole("dialog",{name:"Main workspace navigation"});
     await drawer.waitFor();
     await drawer.getByRole("button",{name:"Market heatmaps"}).click();
     await page.waitForURL("**/?view=heatmap");
     assert.equal(await drawer.count(),0);
   }
   // Populated research states are checked separately from provider failures.
   await page.route("**/api/scan?**",route=>route.fulfill({json:scanFixture}));
   await page.route("**/api/chart?**",route=>route.fulfill({json:chartFixture(new URL(route.request().url()))}));
   const pulseUrl="**/api/market-catalogue?kind=heatmap&scope=ALL+NSE&summary=1";
   const pulseFixture={scope:"ALL NSE",retrievedAt:"2026-12-09T20:00:00Z",sourceTime:"2026-12-09",quoteSource:"nse-cash-eod",quoteStatus:"available",stale:false,catalogueAt:"2026-12-09T19:00:00Z",catalogueStale:false,coverage:{total:2644,quoted:2635,up:1123,down:1476,flat:36,missing:9},gainers:Array.from({length:5},(_,i)=>({symbol:"UP"+i,name:"Long company name fixture "+i,change:10-i,volume:10})),losers:Array.from({length:5},(_,i)=>({symbol:"DOWN"+i,name:"Decliner fixture "+i,change:i-10,volume:20}))};
   await page.route(pulseUrl,route=>route.fulfill({json:pulseFixture}));
   for (const view of ["overview","scanner","charts"]) {
     await page.goto("http://127.0.0.1:4173/?view="+view);
     if(view==="scanner") {
       await page.getByRole("button",{name:/watch 1/i,exact:true}).waitFor();
       await page.getByRole("button",{name:/watch 1/i,exact:true}).click();
       await page.getByRole("button",{name:"Clear filters"}).click();
       await page.getByRole("textbox",{name:"Search ticker or company"}).fill("INFY");
       assert.equal(await page.locator(".v2-scan-summary").innerText().then(s=>s.includes("1 displayed")),true);
       await page.getByRole("button",{name:"Clear filters"}).click();
     } else { await page.locator(".terminal-svg-chart").waitFor(); }
     if(view==="overview"){
       const pulse=page.getByRole("region",{name:"All-NSE market pulse"});
       await pulse.getByText("99.7% quote coverage",{exact:true}).waitFor();
       assert.equal(await pulse.getByRole("region",{name:"Top gainers"}).getByRole("button").count(),5);
       assert.equal(await pulse.getByRole("region",{name:"Top losers"}).getByRole("button").count(),5);
       await pulse.getByText("0.76",{exact:false}).waitFor();
       await page.screenshot({path:`ui-evidence/${width}-${theme}-market-pulse.png`,fullPage:true});
       await pulse.getByRole("button",{name:/Explore all stocks/}).click();
       await page.waitForURL("**/?view=heatmap");
       await page.goBack();
       await pulse.getByText("99.7% quote coverage",{exact:true}).waitFor();
       await pulse.getByRole("button",{name:"UP0 +10.00%, open chart"}).click();
       await page.waitForURL("**/?view=charts");
       await page.goBack();
       await pulse.getByText("99.7% quote coverage",{exact:true}).waitFor();
       await page.unroute(pulseUrl);
       await pulse.getByRole("button",{name:/Refresh breadth/}).click();
       await pulse.getByText("Refresh failed · previous market pulse displayed.",{exact:true}).waitFor();
       await page.route(pulseUrl,route=>route.fulfill({json:{...pulseFixture,quoteSource:"none",quoteStatus:"unavailable",sourceTime:null,coverage:{total:2644,quoted:0,up:0,down:0,flat:0,missing:2644},gainers:[],losers:[]}}));
       await pulse.getByRole("button",{name:/Refresh breadth/}).click();
       await pulse.getByText("0.0% quote coverage",{exact:true}).waitFor();
       assert.equal(await pulse.getByRole("region",{name:"Top gainers"}).count(),0);
       await page.unroute(pulseUrl);
       await page.route(pulseUrl,route=>route.fulfill({json:pulseFixture}));
       await pulse.getByRole("button",{name:/Refresh breadth/}).click();
       await pulse.getByText("99.7% quote coverage",{exact:true}).waitFor();
     }
     const size=await page.evaluate(()=>({viewport:innerWidth,document:document.documentElement.scrollWidth}));
     if(size.document>size.viewport+1)failures.push({width,theme,view,fixture:"populated",...size});
     await page.screenshot({path:`ui-evidence/${width}-${theme}-${view}-populated.png`,fullPage:true});
   }
   // Sector comparison is independent of the scanner, preserves missing rows, and drills into an exact scope.
   const sectorScopes=["NIFTY BANK","NIFTY IT","NIFTY PHARMA","NIFTY AUTO","NIFTY FMCG","NIFTY METAL","NIFTY ENERGY","NIFTY REALTY","NIFTY FINANCIAL SERVICES"];
   const sectorFixture={session:"2026-12-09",retrievedAt:"2026-12-09T20:00:00Z",stale:false,rows:sectorScopes.map((scope,i)=>({scope,membershipAt:i===8?null:"2026-12-09T19:00:00Z",total:i===8?null:10,quoted:i===8?0:i===7?8:10,up:i===8?0:i===7?4:i<4?7:2,down:i===8?0:i===7?4:i<4?3:8,flat:0,mean:i>=7?null:3-i}))};
   await page.route("**/api/market-catalogue?kind=sectors",route=>route.fulfill({json:sectorFixture}));
   await page.goto("http://127.0.0.1:4173/?view=overview");
   const sectorPanel=page.getByRole("region",{name:"Sector comparison"});
   await sectorPanel.getByText("7 / 9",{exact:true}).waitFor();
   assert.equal(await sectorPanel.getByText("Unranked",{exact:true}).count(),2);
   assert.equal(await sectorPanel.locator(".sector-row").count(),9);
   assert.match(await sectorPanel.locator(".sector-row").first().innerText(),/Bank/);
   const sectorOverviewWidth=await page.evaluate(()=>document.documentElement.scrollWidth);if(sectorOverviewWidth>width+1)failures.push({width,theme,view:"sector comparison",sectorOverviewWidth});
   await page.screenshot({path:`ui-evidence/${width}-${theme}-sector-comparison.png`,fullPage:true});
   await sectorPanel.getByRole("button",{name:/Open NIFTY BANK heatmap/}).click();
   await page.waitForURL(u=>u.searchParams.get("view")==="heatmap"&&u.searchParams.get("scope")==="NIFTY BANK");
   await page.getByRole("button",{name:"Market universe: NIFTY BANK"}).waitFor();
   await page.goBack();await sectorPanel.getByText("7 / 9",{exact:true}).waitFor();
   await page.unroute("**/api/market-catalogue?kind=sectors");
   await sectorPanel.getByRole("button",{name:/Refresh sectors/}).click();
   await sectorPanel.getByText("Refresh failed · previous sector comparison displayed.",{exact:true}).waitFor();
   await page.unroute(pulseUrl);
   // Full-directory heatmap: coverage is not the listing count; filters/pagination use the whole result.
   const heatmapRows=[{symbol:"ABC",name:"Alpha Fixture",change:2,volume:100},{symbol:"DEF",name:"Delta Fixture",change:-1,volume:50},{symbol:"FLAT",name:"Flat Fixture",change:0,volume:20},...Array.from({length:120},(_,i)=>({symbol:"ZZ"+String(i).padStart(3,"0"),name:"Unquoted Fixture "+i,change:null,volume:null}))];
   const heatmapSnapshot={rows:heatmapRows,scope:"ALL NSE",retrievedAt:"2026-12-09T10:00:00Z",sourceTime:"2026-12-09",quoteSource:"nse-cash-eod",stale:false,quoteStatus:"available",catalogueAt:"2026-12-09T09:00:00Z",catalogueStale:false};
   await page.route("**/api/market-catalogue?kind=heatmap&scope=**",route=>route.fulfill({json:heatmapSnapshot}));
   await page.goto("http://127.0.0.1:4173/?view=heatmap");
   await page.getByText("2.4%",{exact:true}).waitFor();
   await page.getByText("NSE cash-market close · end of day",{exact:true}).waitFor();
   await page.getByText("Trading session (IST)",{exact:true}).waitFor();
   assert.equal(await page.locator(".index-heatmap .v2-heatmap button").count(),120);
   await page.getByRole("navigation",{name:"Heatmap pages"}).getByRole("button",{name:"Next"}).click();
   assert.equal(await page.locator(".index-heatmap .v2-heatmap button").count(),3);
   await page.getByRole("group",{name:"Index movement"}).getByRole("button",{name:"Unchanged 1"}).click();
   assert.equal(await page.locator(".index-heatmap .v2-heatmap button").count(),1);
   await page.getByRole("button",{name:"Clear filters"}).click();
   await page.getByLabel("Find stock").fill("ZZ119");
   await page.getByRole("button",{name:/ZZ119, Unquoted Fixture 119/}).waitFor();
   await page.getByRole("button",{name:"Clear filters"}).click();
   const heatmapSize=await page.evaluate(()=>document.documentElement.scrollWidth);
   if(heatmapSize>width+1)failures.push({width,theme,view:"full directory heatmap",heatmapSize});
   await page.screenshot({path:`ui-evidence/${width}-${theme}-heatmap-populated.png`,fullPage:true});
   await page.unroute("**/api/market-catalogue?kind=heatmap&scope=**");
   await page.route("**/api/market-catalogue?kind=heatmap&scope=**",route=>route.fulfill({json:{...heatmapSnapshot,sourceTime:null,quoteSource:"none",quoteStatus:"unavailable",rows:heatmapRows.map(r=>({...r,change:null,volume:null}))}}));
   await page.getByRole("button",{name:/Refresh/}).click();
   await page.getByText("Listing directory only · quotes unavailable",{exact:true}).waitFor();
   await page.getByText("0.0%",{exact:true}).waitFor();
   await page.unroute("**/api/market-catalogue?kind=heatmap&scope=**");
   // Sector fallback: current constituent membership is distinct from the cash session.
   const sectorSnapshot={...heatmapSnapshot,scope:"NIFTY BANK",rows:heatmapRows.slice(0,3).map(r=>r.symbol==="DEF"?{...r,change:-4}:r),catalogueAt:null,membershipAt:"2026-12-09T20:00:00Z"};
   await page.route("**/api/market-catalogue?kind=heatmap&scope=**",route=>route.fulfill({json:sectorSnapshot}));
   await page.getByRole("button",{name:/Market universe:/}).click();
   await page.getByRole("option",{name:/^NIFTY BANK/}).click();
   await page.getByText("Constituents retrieved",{exact:true}).waitFor();
   await page.getByText("100.0%",{exact:true}).waitFor();
   await page.getByRole("link",{name:/NSE constituent file/}).waitFor();
   await page.getByLabel("Color intensity legend").waitFor();
   assert.equal(await page.locator(".index-heatmap .v2-heatmap button.down[data-strength=high]").count(),1);
   const sectorWidth=await page.evaluate(()=>document.documentElement.scrollWidth);
   if(sectorWidth>width+1)failures.push({width,theme,view:"sector heatmap",sectorWidth});
   await page.screenshot({path:`ui-evidence/${width}-${theme}-sector-heatmap.png`,fullPage:true});
   await page.unroute("**/api/market-catalogue?kind=heatmap&scope=**");
   await page.route("**/api/market-catalogue?kind=heatmap&scope=**",route=>route.fulfill({json:{...sectorSnapshot,sourceTime:null,quoteSource:"none",quoteStatus:"unavailable",rows:sectorSnapshot.rows.map(r=>({...r,change:null,volume:null}))}}));
   await page.getByRole("button",{name:/Refresh/}).click();
   await page.getByText("Index constituents only · quotes unavailable",{exact:true}).waitFor();
   await page.unroute("**/api/market-catalogue?kind=heatmap&scope=**");
   // Last usable scan persists through reload and remains explicitly historical on failure.
   await page.route("**/api/scan?**",route=>route.fulfill({json:{...scanFixture,generatedAt:new Date().toISOString()}}));
   await page.goto("http://127.0.0.1:4173/?view=scanner");
   await page.getByText("3 of 4 instruments usable",{exact:true}).waitFor();
   await page.unroute("**/api/scan?**");
   await page.route("**/api/scan?**",route=>route.fulfill({status:503,json:{error:"Synthetic refresh failure"}}));
   await page.reload();
   await page.getByText("Previous snapshot shown. Refresh failed; values are not current.",{exact:true}).waitFor();
   assert.equal(await page.getByRole("button",{name:/Export CSV/}).isEnabled(),false);
   await page.getByText(/Snapshot:.*saved browser snapshot/).waitFor();
   await page.screenshot({path:`ui-evidence/${width}-${theme}-scanner-retained.png`,fullPage:true});
   await page.unroute("**/api/scan?**");
   await page.route("**/api/scan?**",route=>route.fulfill({json:scanFixture}));
   // Directory-to-chart workflow and direct exact-ticker chart lookup.
   await page.route("**/api/market-catalogue?q=**",route=>route.fulfill({json:{rows:[{symbol:"NEWCO",name:"New Company Fixture",exchange:"NSE",series:"EQ"}],total:1,universeSize:2500,asOf:"2026-12-08T10:00:00Z",source:"Fixture NSE listing",stale:false}}));
   await page.goto("http://127.0.0.1:4173/?view=directory");
   await page.getByRole("button",{name:"Open chart ↗",exact:true}).click();
   await page.waitForURL("**/?view=charts");
   await page.getByRole("img",{name:/New Company Fixture candlestick chart/}).waitFor();
   await page.getByText("NSE directory verified",{exact:true}).waitFor();
   const chartLookup=page.getByLabel("Look up any eligible NSE equity");
   await chartLookup.fill("bad/ticker");
   await page.getByRole("button",{name:"Open chart",exact:true}).click();
   await page.getByText("Enter an NSE equity ticker, such as RELIANCE.",{exact:true}).waitFor();
   await chartLookup.fill("NEWCO");
   await page.getByRole("button",{name:"Open chart",exact:true}).click();
   await page.getByRole("img",{name:/New Company Fixture candlestick chart/}).waitFor();
   const lookupSize=await page.evaluate(()=>document.documentElement.scrollWidth);if(lookupSize>width+1)failures.push({width,theme,view:"directory chart",lookupSize});
   await page.screenshot({path:`ui-evidence/${width}-${theme}-directory-chart.png`,fullPage:true});
   await page.route("**/api/chart?symbol=MISSING.NS&**",route=>route.fulfill({status:400,json:{detail:"No matching NSE EQ listing was verified."}}));
   await chartLookup.fill("MISSING");
   await page.getByRole("button",{name:"Open chart",exact:true}).click();
   await page.getByText("No matching NSE EQ listing was verified.").waitFor();
   assert.equal(await page.locator(".terminal-svg-chart").count(),0);
   await page.unroute("**/api/chart?symbol=MISSING.NS&**");
   await page.unroute("**/api/market-catalogue?q=**");
   for (const active of [false,true]) {
     await page.route("**/api/opportunities?**",route=>route.fulfill({json:strategyFixture(new URL(route.request().url()),active)}));
     await page.goto("http://127.0.0.1:4173/?view=strategy");
     await page.getByRole("button",{name:/run opportunity scan/i}).click();
     const shortlist=page.locator(".recommended-section");
     await shortlist.waitFor();
     await shortlist.locator(active?".recommendation-card":".no-recommendations").waitFor();
     const violations=await shortlist.evaluate(root=>{
       const errors=[];
       const rgb=s=>s.match(/[\d.]+/g)?.slice(0,4).map(Number);
       const lum=c=>c.slice(0,3).map(v=>{v/=255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4;}).reduce((a,v,i)=>a+v*[.2126,.7152,.0722][i],0);
       for(const el of [root,...root.querySelectorAll("*")]){
         const css=getComputedStyle(el);
         if(css.backgroundImage!=="none")errors.push("Unverified background image: "+el.className);
         if(!el.getClientRects().length || ![...el.childNodes].some(n=>n.nodeType===3&&n.textContent.trim()))continue;
         const fg=rgb(css.color);let bg;
         for(let p=el;p;p=p.parentElement){const c=rgb(getComputedStyle(p).backgroundColor);if(c&&(c.length===3||c[3]===1)){bg=c;break;}}
         if(fg&&bg){const a=lum(fg),b=lum(bg),ratio=(Math.max(a,b)+.05)/(Math.min(a,b)+.05);if(ratio<4.5)errors.push(el.textContent.trim().slice(0,60)+": "+ratio.toFixed(2));}
       }
       if(document.documentElement.scrollWidth>innerWidth+1)errors.push("Page overflow");
       return errors;
     });
     if(violations.length)failures.push({width,theme,view:"strategy",active,violations});
     await shortlist.screenshot({path:`ui-evidence/${width}-${theme}-strategy-${active?"active":"empty"}.png`});
     await page.unroute("**/api/opportunities?**");
   }
   await page.goto("http://127.0.0.1:4173/?view=paper");
   await page.getByText("Start with a research hypothesis").waitFor();
   await page.getByLabel("Ticker").fill("RELIANCE");
   await page.getByLabel("Shares").fill("10");
   await page.getByLabel("Entry price (₹)").fill("100.00");
   await page.getByLabel("Entry fees (₹)").fill("5");
   await page.getByLabel("Research thesis (optional)").fill("Synthetic manual scenario");
   await page.getByRole("button",{name:"Record hypothetical entry"}).click();
   await page.getByText("Hypothetical entry recorded.").waitFor();
   await page.getByRole("button",{name:"Record exit",exact:true}).click();
   await page.getByLabel("Exit price (₹)").fill("110");
   await page.getByLabel("Exit fees (₹)").fill("2");
   await page.getByRole("button",{name:"Record hypothetical exit"}).click();
   await page.getByText("Hypothetical exit recorded.").waitFor();
   await page.reload();
   await page.getByText("Synthetic manual scenario").waitFor();
   assert.equal(await page.locator(".paper-record-metrics dd").last().innerText(),"₹93.00");
   await page.getByRole("group",{name:"Filter simulations"}).getByRole("button",{name:"Open",exact:true}).click();
   await page.getByText("No simulations in this view").waitFor();
   await page.getByRole("group",{name:"Filter simulations"}).getByRole("button",{name:"Closed",exact:true}).click();
   await page.locator(".paper-record").waitFor();
   const paperSize=await page.evaluate(()=>document.documentElement.scrollWidth);if(paperSize>width+1)failures.push({width,theme,view:"paper populated",paperSize});
   await page.screenshot({path:`ui-evidence/${width}-${theme}-paper-populated.png`,fullPage:true});
   await page.getByRole("button",{name:"Remove",exact:true}).click();
   await page.getByRole("button",{name:"Confirm remove"}).click();
   await page.getByText("Start with a research hypothesis").waitFor();
   await page.goto("http://127.0.0.1:4173/?view=notebook");
   await page.getByLabel("Add an instrument").fill("Reliance");
   await page.getByRole("button",{name:/RELIANCE Reliance Industries/}).click();
   await page.getByRole("button",{name:"Edit note"}).click();
   await page.getByLabel("Research thesis").fill("Synthetic research note, no trading instruction.");
   await page.getByRole("button",{name:"Save note"}).click();
   await page.reload();
   await page.getByText("Synthetic research note, no trading instruction.",{exact:true}).waitFor();
   await page.getByRole("button",{name:/Needs thesis/}).click();
   await page.getByText("No matching research",{exact:true}).waitFor();
   await page.getByRole("button",{name:/Saved instruments/}).click();
   const notebookSize=await page.evaluate(()=>({viewport:innerWidth,document:document.documentElement.scrollWidth}));
   if(notebookSize.document>notebookSize.viewport+1)failures.push({width,theme,view:"notebook",...notebookSize});
   await page.screenshot({path:`ui-evidence/${width}-${theme}-notebook-populated.png`,fullPage:true});
   await page.getByRole("button",{name:"Remove",exact:true}).click();
   await page.getByRole("button",{name:"Confirm remove"}).click();
   await page.getByText("Start your research collection").waitFor();
   // Save an eligible non-curated equity directly from the directory, then edit and reload.
   await page.route("**/api/market-catalogue?q=**",route=>route.fulfill({json:{rows:[{symbol:"NEWCO",name:"New Company Fixture",exchange:"NSE",series:"EQ"},{symbol:"BLOCKED",name:"Unsupported Fixture",exchange:"NSE",series:"BE"}],total:2,universeSize:2500,asOf:"2026-12-09T10:00:00Z",source:"Fixture NSE listing",stale:false}}));
   await page.goto("http://127.0.0.1:4173/?view=directory");
   await page.getByRole("button",{name:"＋ Save to notebook",exact:true}).click();
   await page.getByRole("button",{name:"Saved to notebook",exact:true}).waitFor();
   await page.goto("http://127.0.0.1:4173/?view=notebook");
   await page.getByRole("heading",{name:"NEWCO",exact:true}).waitFor();
   await page.getByRole("button",{name:"Edit note"}).click();
   await page.getByLabel("Research thesis").fill("Non-curated research fixture");
   await page.getByRole("button",{name:"Save note"}).click();
   await page.reload();
   await page.getByText("Non-curated research fixture",{exact:true}).waitFor();
   await page.getByLabel("Find in notebook").fill("New Company");
   await page.getByRole("heading",{name:"NEWCO",exact:true}).waitFor();
   await page.screenshot({path:`ui-evidence/${width}-${theme}-notebook-directory.png`,fullPage:true});
   await page.getByLabel("Add an instrument").fill("BLOCKED");
   await page.getByText("No unsaved matching instruments.").waitFor();
   await page.getByRole("button",{name:"Remove",exact:true}).click();
   await page.getByRole("button",{name:"Confirm remove"}).click();
   await page.getByText("Start your research collection").waitFor();
   await page.getByLabel("Add an instrument").fill("NEWCO");
   await page.getByRole("button",{name:/NEWCO New Company Fixture/}).click();
   await page.getByRole("heading",{name:"NEWCO",exact:true}).waitFor();
   await page.getByRole("button",{name:"Remove",exact:true}).click();
   await page.getByRole("button",{name:"Confirm remove"}).click();
   await page.getByText("Start your research collection").waitFor();
   await page.unroute("**/api/market-catalogue?q=**");
   await page.evaluate(()=>localStorage.setItem("nifty-v2-notebook-v1","{broken"));
   await page.reload();
   await page.getByText(/original data is preserved/).waitFor();
   assert.equal(await page.evaluate(()=>localStorage.getItem("nifty-v2-notebook-v1")),"{broken");
   await page.evaluate(()=>localStorage.removeItem("nifty-v2-notebook-v1"));
   const gmpAt=new Date().toISOString();
   const gmpObservation={minimum:10,maximum:15,trackers:4,providerName:"Fixture SME Ltd.",sourceUrl:"https://gmptoday.in/ipo/fixture-sme/",sample:true};
   const gmpIssue={name:"Fixture SME",slug:"fixture-sme",exchange:"NSE",opens:"2026-12-10",closes:"2026-12-12",board:"sme",status:"Upcoming",subscription:null,priceBand:"50",gmp:12.5,gmpSource:"GMP Today fixture",gmpAsOf:gmpAt,gmpObservation};
   const ipoFixture={source:"Synthetic IPO fixture",fetchedAt:gmpAt,rows:[{name:"Fixture Mainboard",exchange:"NSE",opens:"2026-12-07",closes:"2026-12-09",board:"mainboard",status:"Open",subscription:2,priceBand:"100–110",gmp:null},{...gmpIssue}],gmpSample:{rows:[{...gmpIssue,name:"Fixture SME Ltd."},{...gmpIssue,name:"Unmatched short name",gmp:5,gmpObservation:{...gmpObservation,providerName:"Unmatched short name",minimum:4,maximum:6}}],tracked:20,asOf:gmpAt}};
   await page.route("**/api/ipos",route=>route.fulfill({json:ipoFixture}));
   await page.goto("http://127.0.0.1:4173/?view=ipo");
   await page.getByText("2 matching issues · 2 in calendar").waitFor();
   await page.getByText("2 sample issues of 20 tracked · 1 matched calendar issues.",{exact:false}).waitFor();
   await page.locator(".ipo-issue-grid").getByText("₹12.5",{exact:true}).waitFor();
   await page.locator(".ipo-issue-grid").getByText("₹10 – ₹15",{exact:true}).waitFor();
   await page.getByRole("region",{name:"Unofficial GMP sample"}).getByText("Not matched to calendar",{exact:true}).waitFor();
   await page.getByRole("group",{name:"IPO board"}).getByRole("button",{name:"SME",exact:true}).click();
   await page.getByText("1 matching issues · 2 in calendar").waitFor();
   await page.getByLabel("Find an IPO").fill("no match");
   await page.getByText("No IPO records match these filters.").waitFor();
   await page.getByLabel("Find an IPO").fill("");
   await page.screenshot({path:`ui-evidence/${width}-${theme}-ipo-populated.png`,fullPage:true});
   const ipoSize=await page.evaluate(()=>({viewport:innerWidth,document:document.documentElement.scrollWidth}));
   if(ipoSize.document>ipoSize.viewport+1)failures.push({width,theme,view:"ipo",...ipoSize});
   await page.route("**/api/market-catalogue?kind=ipo&issue=fixture-sme",route=>route.fulfill({json:{pending:true,exchangeOnly:false,basis:"unknown",total:null,final:false,venue:"Fixture",asOf:null,bid:100,offered:null,categories:[{code:"RII",times:null,bid:100,offered:null,applications:12}]}}));
   await page.route("**/api/market-catalogue?kind=ipo&profile=fixture-sme",route=>route.fulfill({json:{slug:"fixture-sme",name:"Fixture SME",opens:"2026-12-10",closes:"2026-12-12",listing:null,allotment:"2026-12-15",updatedAt:"2026-12-09T10:00:00Z",board:"sme",sector:"Fixture manufacturing",registrar:"Fixture registrar",managers:["Fixture Lead Manager"],priceLow:50,priceHigh:50,lotSize:100,lotValue:5000,issueSizeCr:25,sizeEstimated:true,freshCr:20,ofsCr:5,prospectusParsed:true,financials:{revenueCr:40,profitCr:-2,eps:-1,netWorthCr:20,borrowingsCr:0,margin:-5,pe:null},objects:[{purpose:"Working capital fixture",amountCr:10}],documents:[{label:"SEBI RHP filing",url:"https://www.sebi.gov.in/filings/public-issues.html"}]}}));
   await page.getByRole("button",{name:"Explore IPO research ↗"}).click();
   await page.getByText("Matched provider name: Fixture SME Ltd.",{exact:false}).waitFor();
   await page.getByText("₹5,000",{exact:true}).waitFor();
   await page.getByText("₹-2 Cr",{exact:true}).waitFor();
   await page.getByText("Working capital fixture",{exact:true}).waitFor();
   await page.getByRole("link",{name:/SEBI RHP filing/}).waitFor();
   await page.getByText("12 applications",{exact:false}).waitFor();
   await page.getByText("Partial book",{exact:true}).waitFor();
   assert.equal(await page.locator(".ipo-demand-track").count(),0);
   const detailSize=await page.evaluate(()=>document.documentElement.scrollWidth);if(detailSize>width+1)failures.push({width,theme,view:"ipo detail",detailSize});
   await page.screenshot({path:`ui-evidence/${width}-${theme}-ipo-detail.png`,fullPage:true});
   await page.unroute("**/api/market-catalogue?kind=ipo&profile=fixture-sme");
   await page.route("**/api/market-catalogue?kind=ipo&profile=fixture-sme",route=>route.fulfill({status:502,json:{error:"Fixture provider unavailable"}}));
   await page.getByRole("button",{name:"Refresh offer"}).click();
   await page.getByText("Offer research record unavailable. Try again.",{exact:true}).waitFor();
   assert.equal(await page.getByText("₹5,000",{exact:true}).count(),0);
   await page.getByText("Partial book",{exact:true}).waitFor();
   await page.getByRole("button",{name:"← Back to IPO calendar"}).click();
   await page.unroute("**/api/ipos");
   const oldGmp="2020-12-09T10:00:00Z";
   await page.route("**/api/ipos",route=>route.fulfill({json:{...ipoFixture,rows:[ipoFixture.rows[0],{...gmpIssue,gmpAsOf:oldGmp}],gmpSample:{...ipoFixture.gmpSample,asOf:oldGmp,rows:ipoFixture.gmpSample.rows.map(r=>({...r,gmpAsOf:oldGmp}))}}}));
   await page.getByRole("button",{name:"Refresh",exact:true}).click();
   await page.getByText("GMP sample outside freshness window",{exact:true}).waitFor();
   assert.equal(await page.locator(".ipo-issue-grid").getByText("₹12.5",{exact:true}).count(),0);
   await page.close();
  }
 }
} finally { await browser.close(); }
assert.deepEqual(failures, [], "Responsive layout violations");

