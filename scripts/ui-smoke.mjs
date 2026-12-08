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
