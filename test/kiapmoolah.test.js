// Unit tests for the pure helpers in kiapmoolah.gs.
//
// The script targets Google Apps Script, so it cannot be require()d.
// Instead we evaluate it in a vm context: top-level code is only config
// constants and function declarations, so loading it has no side effects
// and needs no Apps Script globals. Helpers that call Apps Script APIs
// (SpreadsheetApp, UrlFetchApp, ...) are intentionally not covered here.
"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const source = fs.readFileSync(
  path.join(__dirname, "..", "kiapmoolah.gs"),
  "utf8"
);

const context = vm.createContext({ console });
vm.runInContext(source, context, { filename: "kiapmoolah.gs" });

const {
  buildKeyboard,
  escapeMd,
  extractField,
  formatMccResults,
  isValidSubcategory,
  normalizeAmount,
  sanitizeSheetCell,
  singleLine,
} = context;

test("script parses and exposes its helpers", () => {
  for (const fn of [
    buildKeyboard,
    escapeMd,
    extractField,
    formatMccResults,
    isValidSubcategory,
    normalizeAmount,
    sanitizeSheetCell,
    singleLine,
  ]) {
    assert.equal(typeof fn, "function");
  }
});

test("escapeMd escapes legacy Markdown metacharacters", () => {
  assert.equal(escapeMd("a_b*c`d[e"), "a\\_b\\*c\\`d\\[e");
  assert.equal(escapeMd("plain text"), "plain text");
  assert.equal(escapeMd(42), "42");
});

test("singleLine collapses whitespace and newlines", () => {
  assert.equal(singleLine("  Kopi\n  O\tKosong "), "Kopi O Kosong");
  assert.equal(singleLine(null), "");
  assert.equal(singleLine(undefined), "");
});

test("isValidSubcategory only accepts the three buckets", () => {
  assert.equal(isValidSubcategory("Variable Monthly Needs"), true);
  assert.equal(isValidSubcategory("Variable Investments"), true);
  assert.equal(isValidSubcategory("Variable Monthly Wants"), true);
  assert.equal(isValidSubcategory("Needs"), false);
  assert.equal(isValidSubcategory(""), false);
  assert.equal(isValidSubcategory(undefined), false);
});

test("normalizeAmount rounds to cents and rejects unusable values", () => {
  assert.equal(normalizeAmount(1.5), 1.5);
  assert.equal(normalizeAmount(1.005), 1);
  assert.equal(normalizeAmount("12.30"), 12.3);
  assert.equal(normalizeAmount(0), null);
  assert.equal(normalizeAmount(-5), null);
  assert.equal(normalizeAmount(0.001), null);
  assert.equal(normalizeAmount(Number.NaN), null);
  assert.equal(normalizeAmount("abc"), null);
  assert.equal(normalizeAmount(1000001), null);
});

test("sanitizeSheetCell neutralises formula injection", () => {
  assert.equal(sanitizeSheetCell("=IMPORTXML(A1)"), "'=IMPORTXML(A1)");
  assert.equal(sanitizeSheetCell("+6591234567"), "'+6591234567");
  assert.equal(sanitizeSheetCell("-5"), "'-5");
  assert.equal(sanitizeSheetCell("@SUM(A1)"), "'@SUM(A1)");
  assert.equal(sanitizeSheetCell("Kopi"), "Kopi");
  assert.equal(sanitizeSheetCell(null), "");
});

test("extractField reads a labelled line from a logged message", () => {
  const msg = [
    "✅ Logged Expense!",
    "",
    "📝 Item: Kopi",
    "🏪 Merchant: Toast Box",
    "🔎 MCC: 5814 (Toast Box - Fast Food)",
    "💰 Amount: $1.50",
  ].join("\n");

  assert.equal(extractField(msg, "Merchant"), "Toast Box");
  assert.equal(extractField(msg, "MCC"), "5814 (Toast Box - Fast Food)");
  assert.equal(extractField(msg, "Payment Method"), "");
  assert.equal(extractField("", "Merchant"), "");
});

test("formatMccResults formats matches and the empty case", () => {
  assert.equal(formatMccResults([]), "No match found");
  assert.equal(
    formatMccResults([
      { mcc: "5411", name: "NTUC FairPrice", category: "Grocery" },
      { mcc: "5499", name: "", category: "" },
    ]),
    "5411 (NTUC FairPrice - Grocery) | 5499"
  );
});

test("buildKeyboard embeds the row number and optional MCC button", () => {
  const withMcc = buildKeyboard(7, true);
  assert.equal(withMcc[0][0].callback_data, "mcc_7");
  assert.equal(
    withMcc[1][0].callback_data,
    "reclass_7_Variable Monthly Needs"
  );
  assert.equal(withMcc[2][1].callback_data, "delete_7");

  const withoutMcc = buildKeyboard(7, false);
  assert.equal(withoutMcc[0][0].callback_data, "reclass_7_Variable Monthly Needs");
});
