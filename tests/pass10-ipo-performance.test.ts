import test from "node:test";
import assert from "node:assert/strict";
import { applicationTable, debtToEquity, derivedPe, growthPct, marginPct, parseManualGmp, registrarLink, validateCuratedIpo } from "../src/lib/ipo-curated.js";
import { CURATED_IPOS, curatedIpo } from "../src/lib/ipo-curated-data.js";
test("curated records validate and carry provenance", () => {
  const all = Object.values(CURATED_IPOS);
  assert.equal(all.length, 5);
  for (const c of all) {
    assert.deepEqual(validateCuratedIpo(c), [], c.slug);
    assert.ok(c.sourceUrl.startsWith("https://"));
    assert.ok(c.periods.filter(p => p.kind === "year").length >= 3, c.slug);
  }
});
test("derived growth, margins, PE and leverage are arithmetic only", () => {
  const lal = curatedIpo("lalbaba-engineering-limited")!;
  assert.ok(Math.abs(growthPct(1093.73, 771.61)! - 41.75) < 0.05);
  assert.ok(Math.abs(marginPct(150.34, 1093.73)! - 13.75) < 0.05);
  assert.ok(Math.abs(derivedPe(lal)! - 72.76) < 0.05);
  const atom = curatedIpo("atomberg-technologies-limited")!;
  assert.equal(derivedPe(atom), null); // losses: P/E not meaningful
  assert.ok(debtToEquity(lal.periods[2])! > 1.5);
  assert.equal(growthPct(null, 10), null);
});
test("application table respects category amount bands", () => {
  const rows = applicationTable(curatedIpo("atomberg-technologies-limited")!, "mainboard");
  assert.equal(rows[0].minAmount, 118 * 127);
  assert.ok(rows[0].maxAmount! < 200000);
  assert.ok(rows[1].minAmount > 200000 && rows[1].maxAmount! <= 1000000 + 118 * 127);
  const sme = applicationTable(curatedIpo("govindah-nutrition-limited")!, "sme");
  assert.equal(sme[0].minLots, 2);
  assert.equal(sme[0].minAmount, 2 * 800 * 178);
});
test("registrar link-out matches known registrars only", () => {
  assert.match(registrarLink("MUFG Intime India Private Limited")!.url, /mufg\.com/);
  assert.match(registrarLink("Bigshare Services Private Limited")!.url, /bigshareonline\.com/);
  assert.match(registrarLink("KFin Technologies Limited")!.url, /kfintech\.com/);
  assert.equal(registrarLink("Unknown Registrar"), null);
  assert.equal(registrarLink(null), null);
});
test("manual GMP notes parse defensively", () => {
  const notes = parseManualGmp([{ value: 45, source: "Example", at: "2026-12-12T10:00:00Z" }, { value: "x" }, null]);
  assert.equal(notes.length, 1);
  assert.equal(parseManualGmp("nope").length, 0);
});
