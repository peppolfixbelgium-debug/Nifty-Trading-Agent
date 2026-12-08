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
   for (const view of ["overview","scanner","institutional","research","charts","options","strategy","backtest","activity"]) {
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
  await page.close();
  }
 }
} finally { await browser.close(); }
assert.deepEqual(failures, [], "Responsive layout violations");
