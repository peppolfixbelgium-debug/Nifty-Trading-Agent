import test from "node:test";
import assert from "node:assert/strict";
import {
  buildNseArchiveId,
  sha256Hex
} from "../src/lib/nse-bhavcopy-archive-store.js";

const checksumA = "a".repeat(64);
const checksumB = "b".repeat(64);

test("archive id is deterministic and independent of file selection order", async () => {
  const first = await buildNseArchiveId("2024-01-01", "2024-01-31", [
    { name: "sec_bhavdata_full_02012024.csv", checksumSha256: checksumA },
    { name: "sec_bhavdata_full_03012024.csv", checksumSha256: checksumB }
  ]);
  const reordered = await buildNseArchiveId("2024-01-01", "2024-01-31", [
    { name: "sec_bhavdata_full_03012024.csv", checksumSha256: checksumB },
    { name: "sec_bhavdata_full_02012024.csv", checksumSha256: checksumA }
  ]);
  assert.equal(first, reordered);
  assert.match(first, /^[a-f0-9]{64}$/);
});

test("archive id changes when the period, name or content checksum changes", async () => {
  const base = await buildNseArchiveId("2024-01-01", "2024-01-31", [
    { name: "day.csv", checksumSha256: checksumA }
  ]);
  assert.notEqual(base, await buildNseArchiveId("2024-01-02", "2024-01-31", [
    { name: "day.csv", checksumSha256: checksumA }
  ]));
  assert.notEqual(base, await buildNseArchiveId("2024-01-01", "2024-01-31", [
    { name: "renamed.csv", checksumSha256: checksumA }
  ]));
  assert.notEqual(base, await buildNseArchiveId("2024-01-01", "2024-01-31", [
    { name: "day.csv", checksumSha256: checksumB }
  ]));
});

test("archive id rejects invalid date ranges, empty files and malformed checksums", async () => {
  await assert.rejects(() => buildNseArchiveId("2024-02-31", "2024-03-01", [
    { name: "day.csv", checksumSha256: checksumA }
  ]));
  await assert.rejects(() => buildNseArchiveId("2024-02-02", "2024-02-01", [
    { name: "day.csv", checksumSha256: checksumA }
  ]));
  await assert.rejects(() => buildNseArchiveId("2024-01-01", "2024-01-31", []));
  await assert.rejects(() => buildNseArchiveId("2024-01-01", "2024-01-31", [
    { name: "day.csv", checksumSha256: "not-a-checksum" }
  ]));
});

test("source file SHA-256 checksum is calculated from exact binary content", async () => {
  const first = new Blob(["NSE,EQ,01-JAN-2024"]);
  const second = new Blob(["NSE,EQ,02-JAN-2024"]);
  assert.equal(await sha256Hex(first), "38e0341be14966968e6dcfac4cce0290a27539eeb84c2309e084355c3ae67bab");
  assert.notEqual(await sha256Hex(first), await sha256Hex(second));
});
