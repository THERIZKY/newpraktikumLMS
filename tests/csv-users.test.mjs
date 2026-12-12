import assert from "node:assert/strict";
import { test } from "node:test";
import {
  getBatchCsvTemplate,
  parseBatchUsersText,
  parseIdentifierLines,
} from "../src/lib/csv-users.ts";

test("parseBatchUsersText parses comma CSV, skips header row, and trims quotes", () => {
  const input = [
    "NIM, Nama Lengkap, Email, No HP",
    '"21120120140010", "Ahmad Fauzan", ahmad@kampus.ac.id, 08123456789',
    "21120120140011, Budi Santoso",
  ].join("\n");

  const parsed = parseBatchUsersText(input);
  assert.equal(parsed.length, 2);
  assert.deepEqual(parsed[0], {
    identifier: "21120120140010",
    fullName: "Ahmad Fauzan",
    email: "ahmad@kampus.ac.id",
    phone: "08123456789",
    nim: undefined,
  });
  assert.deepEqual(parsed[1], {
    identifier: "21120120140011",
    fullName: "Budi Santoso",
    email: undefined,
    phone: undefined,
    nim: undefined,
  });
});

test("parseBatchUsersText supports Excel tab-separated and semicolon paste", () => {
  const tsv = "21120121130081\tNadya Putri\tnadya@student.ac.id\t0812999999";
  const semi = "kalab.rpl;Dr. Andi Wijaya;andi@lab.ac.id;0811223344";

  assert.equal(parseBatchUsersText(tsv)[0]?.fullName, "Nadya Putri");
  assert.equal(parseBatchUsersText(semi)[0]?.identifier, "kalab.rpl");
});

test("parseIdentifierLines and getBatchCsvTemplate handle headers and CSV templates", () => {
  assert.deepEqual(
    parseIdentifierLines("NIM\n21120120140001, 21120120140002\n21120120140001"),
    ["21120120140001", "21120120140002"]
  );
  const tpl = getBatchCsvTemplate("STUDENT");
  assert.equal(tpl.fileName, "template_batch_praktikan.csv");
  assert.ok(tpl.content.includes("NIM,Nama Lengkap,Email,No HP"));
});
