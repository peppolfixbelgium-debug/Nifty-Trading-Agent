import test from "node:test";
import assert from "node:assert/strict";
import { buildPitMembershipArchiveId } from "../src/lib/pit-membership-archive-store.js";
import { sha256Hex } from "../src/lib/nse-bhavcopy-archive-store.js";

const hashA = "a".repeat(64);
const hashB = "b".repeat(64);
const config = {
  indexId: "NIFTY_50",
  targetSize: 50,
  requestedStartDate: "2020-01-01",
  requestedEndDate: "2024-01-10",
  sourceCoverageFrom: "2020-01-01",
  baselineDate: "2024-01-10",
  baselineTitle: "Official current constituent snapshot",
  baselineUrl: "https://www.niftyindices.com/IndexConstituent/ind_nifty50list.csv",
  baselinePublishedDate: "2024-01-10"
};
const files = [
  { role: "baseline" as const, name: "baseline.csv", sha256: hashA },
  { role: "event-ledger" as const, name: "events.csv", sha256: hashB },
  { role: "circular" as const, name: "circular.pdf", sha256: "c".repeat(64) }
];

test("PIT archive ID is deterministic and independent of file selection order", async () => {
  const first = await buildPitMembershipArchiveId(config, files);
  const reordered = await buildPitMembershipArchiveId(config, [...files].reverse());
  assert.equal(first, reordered);
  assert.match(first, /^[a-f0-9]{64}$/);
});

test("PIT archive ID changes with the reconstruction window or any source bytes", async () => {
  const first = await buildPitMembershipArchiveId(config, files);
  assert.notEqual(first, await buildPitMembershipArchiveId({ ...config, requestedStartDate: "2021-01-01" }, files));
  assert.notEqual(first, await buildPitMembershipArchiveId(config, files.map((file, index) =>
    index === 2 ? { ...file, sha256: "d".repeat(64) } : file
  )));
});

test("PIT archive requires a baseline, event ledger, and original circular source", async () => {
  await assert.rejects(() => buildPitMembershipArchiveId(config, files.slice(0, 2)));
  await assert.rejects(() => buildPitMembershipArchiveId(config, [
    files[0]!, files[0]!, files[2]!
  ]));
});

test("PIT archive ID rejects invalid calendar dates, request-after-baseline, and bad checksums", async () => {
  await assert.rejects(() => buildPitMembershipArchiveId({ ...config, requestedStartDate: "2020-02-31" }, files));
  await assert.rejects(() => buildPitMembershipArchiveId({ ...config, requestedEndDate: "2024-01-11" }, files));
  await assert.rejects(() => buildPitMembershipArchiveId(config, [
    files[0]!, files[1]!, { ...files[2]!, sha256: "invalid" }
  ]));
});

test("source SHA-256 is calculated from exact evidence document bytes", async () => {
  const pdfA = new Blob(["official circular version A"]);
  const pdfB = new Blob(["official circular version B"]);
  assert.notEqual(await sha256Hex(pdfA), await sha256Hex(pdfB));
  assert.equal(await sha256Hex(pdfA), await sha256Hex(new Blob(["official circular version A"])));
});
