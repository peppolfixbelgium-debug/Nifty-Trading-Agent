import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import handler from "../api/market-catalogue.js";
import type { ApiRequest, ApiResponse } from "../src/lib/api-types.js";

test("Vercel Hobby API function budget and IPO compatibility rewrite", () => {
  const functions = readdirSync(new URL("../api/", import.meta.url)).filter(name => name.endsWith(".ts"));
  assert.ok(functions.length <= 12, `Hobby function limit exceeded: ${functions.length}`);
  const config = JSON.parse(readFileSync(new URL("../vercel.json", import.meta.url), "utf8"));
  assert.ok(config.rewrites.some((r: {source:string;destination:string}) => r.source === "/api/ipos" && r.destination === "/api/market-catalogue?kind=ipo"));
});
test("combined handler rejects non-GET for both resources", async () => {
  for (const query of [{}, {kind:"ipo"}]) {
    let status = 0;
    const res = {status(code:number){status=code;return this;},json(body:unknown){return body;}} as unknown as ApiResponse;
    await handler({method:"POST",query} as unknown as ApiRequest,res);
    assert.equal(status,405);
  }
});
