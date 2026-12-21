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
  adjustAmount,
  buildAmountKeyboard,
  buildBucketKeyboard,
  buildCallbackData,
  buildCategoryKeyboard,
  buildEditCallbackData,
  buildEditKeyboard,
  buildRecentKeyboard,
  buildRecentMessage,
  applyBulkEntryEdit,
  batchFingerprint,
  buildBatchRows,
  buildBulkAmountKeyboard,
  buildBulkCallbackData,
  buildBulkCategoryKeyboard,
  buildBulkEditKeyboard,
  buildBulkPreviewKeyboard,
  buildBulkPreviewMessage,
  buildBulkSummaryMessage,
  aggregatePeriod,
  alertDeltasForChange,
  budgetAlertKey,
  budgetPace,
  buildBudgetKeyboard,
  buildTemplateCallbackData,
  buildTemplateRow,
  buildTemplatesKeyboard,
  buildTemplatesMessage,
  copiedExpenseFields,
  decideQuickTemplateLog,
  findTemplateByName,
  planTemplateSave,
  selectRepeatEntry,
  templateFromRow,
  templateFromSnapshot,
  validateTemplateName,
  buildRecurringCallbackData,
  buildRecurringDayKeyboard,
  buildRecurringKeyboard,
  buildRecurringMessage,
  buildRecurringPromptKeyboard,
  buildRecurringPromptMessage,
  buildRecurringRow,
  isRecurringDue,
  monthlyDueDate,
  nextDueAfter,
  normalizeDateCell,
  planRecurringSave,
  planRecurringTransition,
  recurringFromRow,
  recurringFromSnapshot,
  recurringLogDate,
  selectDueRecurring,
  buildBudgetMessage,
  buildHelpMessage,
  decideBudgetAlerts,
  formatBudgetAlerts,
  periodRange,
  resolveBucketBudget,
  buildUndoBatchCallbackData,
  bulkTotals,
  descriptionsSimilar,
  findDuplicateIndexes,
  normalizeBulkEntry,
  selectBatchRows,
  validateBulkExpenses,
  decidePendingEdit,
  formatChangeNote,
  paginateRecent,
  parseEditValue,
  recentEntryLabel,
  buildExpenseParserPayload_,
  buildKeyboard,
  buildTrackerRow,
  chooseMccToPersist,
  isValidCategory,
  planSchemaHeaders,
  planTransactionIdBackfill,
  resolveOpenAIModel_,
  buildMccUrl,
  largestPhoto,
  mimeFromPath,
  resolveExpenseDate,
  decideUpdateClaim,
  fingerprintRow,
  parseCallbackData,
  validateParsedExpense,
  escapeHtml,
  findDashboardColumns,
  formatMoney,
  monthMath,
  extractField,
  formatMccResults,
  isValidSubcategory,
  normalizeAmount,
  sanitizeSheetCell,
  singleLine,
} = context;

// Top-level const declarations do not attach to the vm context object.
const VALID_CATEGORIES = vm.runInContext("VALID_CATEGORIES", context);

test("script parses and exposes its helpers", () => {
  for (const fn of [
    buildKeyboard,
    decideUpdateClaim,
    escapeHtml,
  findDashboardColumns,
  formatMoney,
  monthMath,
    fingerprintRow,
    parseCallbackData,
    validateParsedExpense,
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

test("escapeHtml escapes HTML metacharacters only", () => {
  assert.equal(escapeHtml("a<b>&c_d*e"), "a&lt;b&gt;&amp;c_d*e");
  assert.equal(escapeHtml(null), "");
});


test("help message is valid Telegram HTML", () => {
  const help = buildHelpMessage();
  assert.match(help, /\/t &lt;name&gt;/);
  assert.doesNotMatch(help, /<name>/);
  const withoutAllowedTags = help.replace(/<\/?(?:b|i)>/g, "");
  assert.doesNotMatch(withoutAllowedTags, /<[^>]+>/);
});

test("dynamic values in HTML messages are escaped", () => {
  const currency = validateParsedExpense({
    amount: 5,
    subcategory: "Variable Monthly Needs",
    category: "Food & Drink",
    currency: "<b>USD</b>",
    confidence: 1,
    date: "2026-12-20"
  }, "2026-12-20");
  assert.match(currency.message, /&lt;B&gt;USD&lt;\/B&gt;/);
  assert.doesNotMatch(currency.message, /<b>USD<\/b>/);

  const category = parseEditValue("category", "nope", "2026-12-20");
  assert.match(category.message, /Food &amp; Drink/);
  assert.doesNotMatch(category.message, /Food & Drink/);
});

test("formatMoney adds separators and handles negatives", () => {
  assert.equal(formatMoney(1234.5), "$1,234.50");
  assert.equal(formatMoney(0), "$0.00");
  assert.equal(formatMoney(-12.3), "-$12.30");
});

test("monthMath computes days left in month", () => {
  assert.deepEqual({ ...monthMath("2026-12-16") }, { totalDays: 31, daysLeft: 16 });
  assert.deepEqual({ ...monthMath("2026-02-28") }, { totalDays: 28, daysLeft: 1 });
});

test("findDashboardColumns prefers headers, falls back to positional", () => {
  assert.deepEqual(
    { ...findDashboardColumns([["Bucket", "Remaining", "Quota"]]) },
    { subcategory: 0, remaining: 1, quota: 2, monthlyBudget: -1, actualSpent: -1 }
  );
  assert.deepEqual(
    { ...findDashboardColumns([["x", "y"]]) },
    { subcategory: 1, remaining: 4, quota: 5, monthlyBudget: -1, actualSpent: -1 }
  );
});

test("findDashboardColumns separates monthly budget from daily quota", () => {
  // Explicit monthly budget header is found; daily quota stays quota.
  assert.deepEqual(
    { ...findDashboardColumns([[
      "Bucket", "Remaining", "Daily Quota", "Monthly Budget",
    ]]) },
    { subcategory: 0, remaining: 1, quota: 2, monthlyBudget: 3, actualSpent: -1 }
  );
  assert.equal(
    findDashboardColumns([["Bucket", "Remaining", "Allocated"]]).monthlyBudget,
    2
  );
  // "Budget Remaining" is remaining, "Daily Budget" is quota: neither
  // may be mistaken for the monthly budget.
  const tricky = findDashboardColumns([[
    "Bucket", "Budget Remaining", "Daily Budget",
  ]]);
  assert.equal(tricky.remaining, 1);
  assert.equal(tricky.quota, 2);
  assert.equal(tricky.monthlyBudget, -1);
});

test("findDashboardColumns: Steve's exact Dashboard headers", () => {
  // Regression: "Daily Quota Left" contains quota+left and used to
  // overwrite Remaining Balance; "Allocated Quota" was read as daily
  // quota instead of the monthly budget. No new sheet column needed.
  const headers = [[
    "Category", "Subcategory", "Allocated Quota", "Actual Spent",
    "Remaining Balance", "Daily Quota Left",
  ]];
  assert.deepEqual(
    { ...findDashboardColumns(headers) },
    {
      subcategory: 1, monthlyBudget: 2, actualSpent: 3,
      remaining: 4, quota: 5,
    }
  );

  // Sheet values from Steve's 2026-12-21 screenshot.
  const rows = [
    ["Needs", "Variable Monthly Needs", 1000, 488.22, 511.78, 46.53],
    ["Savings & Investments", "Variable Investments", 3000, 0, 3000, "—"],
    ["Wants", "Variable Monthly Wants", 530.43, 826.9, -296.47, "—"],
  ];
  const cols = findDashboardColumns(headers);
  const buckets = rows.map(row => {
    const entry = {
      remaining: row[cols.remaining],
      monthlyBudget: row[cols.monthlyBudget],
    };
    const spent = row[cols.actualSpent];
    return {
      name: row[cols.subcategory], spent,
      ...resolveBucketBudget(entry, spent),
    };
  });
  // Order for display: Needs, Wants, Investments.
  const ordered = [buckets[0], buckets[2], buckets[1]];
  assert.equal(ordered[0].budget, 1000);
  assert.equal(ordered[0].remaining, 511.78);
  assert.equal(ordered[1].budget, 530.43);
  assert.equal(ordered[1].remaining, -296.47);
  assert.equal(ordered[2].budget, 3000);
  assert.equal(ordered[2].remaining, 3000);

  const msg = buildBudgetMessage(
    "month", ordered, {}, "2026-12-21", 1315.12
  );
  assert.match(msg, /Needs.*\$488\.22 of \$1,000\.00 \(49% used\)/);
  assert.match(msg, /Remaining \$511\.78/);
  assert.match(msg, /Wants.*\$826\.90 of \$530\.43 \(156% used\)/);
  assert.match(msg, /Over by \$296\.47/);
  assert.match(msg, /Investments.*\$0\.00 of \$3,000\.00 \(0% used\)/);
  assert.match(msg, /Remaining \$3,000\.00/);
});

test("resolveBucketBudget: explicit, derived, at/over, unknown", () => {
  // Explicit budget exceeded: negative remaining, >100% downstream.
  assert.deepEqual(
    { ...resolveBucketBudget({ remaining: 0, monthlyBudget: 800 }, 826.9) },
    {
      budget: 800, remaining: -26.9, budgetKnown: true,
      budgetSource: "explicit", atOrOver: false,
    }
  );
  // Explicit budget exactly used (fully utilized).
  const exact = resolveBucketBudget({ remaining: 0, monthlyBudget: 500 }, 500);
  assert.equal(exact.budget, 500);
  assert.equal(exact.remaining, 0);
  assert.equal(exact.budgetKnown, true);
  // Explicit zero allocation is known, not unknown.
  const zeroAlloc = resolveBucketBudget(
    { remaining: 0, monthlyBudget: 0 }, 0
  );
  assert.equal(zeroAlloc.budget, 0);
  assert.equal(zeroAlloc.budgetKnown, true);
  // Derived from a positive remaining: exact as before.
  assert.deepEqual(
    { ...resolveBucketBudget({ remaining: 46.53, monthlyBudget: null }, 488.22) },
    {
      budget: 534.75, remaining: 46.53, budgetKnown: true,
      budgetSource: "derived", atOrOver: false,
    }
  );
  // Clamped remaining with spend: at/over, budget at most spent.
  const over = resolveBucketBudget({ remaining: 0, monthlyBudget: null }, 826.9);
  assert.equal(over.atOrOver, true);
  assert.equal(over.budgetKnown, false);
  assert.equal(over.budget, 826.9);
  // 0/0 with no explicit budget: unknown, never "unused".
  const unknown = resolveBucketBudget(
    { remaining: 0, monthlyBudget: null }, 0
  );
  assert.equal(unknown.budget, null);
  assert.equal(unknown.budgetKnown, false);
  assert.equal(unknown.budgetSource, "unknown");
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
  assert.equal(normalizeAmount(0), 0); // explicit $0 charge is valid
  assert.equal(normalizeAmount("0.00"), 0);
  assert.equal(normalizeAmount(null), null);
  assert.equal(normalizeAmount(""), null);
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
  assert.equal(withMcc[2][1].callback_data, "e:7::o0");
  assert.equal(withMcc[2][2].callback_data, "delete_7");

  const withoutMcc = buildKeyboard(7, false);
  assert.equal(withoutMcc[0][0].callback_data, "reclass_7_Variable Monthly Needs");
});

test("validateParsedExpense logs $0 but clarifies unknown amounts", () => {
  const zero = validateParsedExpense({ amount: 0, subcategory: "Variable Monthly Needs", category: "Food & Drink" });
  assert.deepEqual({ ok: zero.ok, amount: zero.amount }, { ok: true, amount: 0 });

  const unknown = validateParsedExpense({ amount: null, subcategory: "Variable Monthly Needs", category: "Food & Drink" });
  assert.equal(unknown.ok, false);
  assert.match(unknown.message, /identify an amount/);

  const badBucket = validateParsedExpense({ amount: 5, subcategory: "Needs", category: "Food & Drink" });
  assert.equal(badBucket.ok, false);
  assert.match(badBucket.message, /bucket/);
});

test("decideUpdateClaim dedupes retries but allows stale claims", () => {
  const now = 1000000;
  assert.equal(decideUpdateClaim("", now), "claim");
  assert.equal(decideUpdateClaim(JSON.stringify({ state: "done", at: now }), now), "duplicate");
  assert.equal(decideUpdateClaim(JSON.stringify({ state: "processing", at: now - 1000 }), now), "duplicate");
  assert.equal(decideUpdateClaim(JSON.stringify({ state: "processing", at: now - 121000 }), now), "claim");
  assert.equal(decideUpdateClaim("not json", now), "duplicate");
});

test("fingerprintRow is stable and changes with the expense", () => {
  const a = fingerprintRow("2026-12-16", "Variable Monthly Needs", 1.5, "Kopi", "DBS Visa");
  assert.equal(a, fingerprintRow("2026-12-16", "Variable Monthly Needs", "1.50", "Kopi", "DBS Visa"));
  assert.notEqual(a, fingerprintRow("2026-12-16", "Variable Monthly Needs", 2.5, "Kopi", "DBS Visa"));
  assert.match(a, /^[0-9a-f]{8}$/);
});

test("parseCallbackData handles fingerprinted and legacy buttons", () => {
  assert.deepEqual(
    { ...parseCallbackData("delete_7_abcd1234") },
    { action: "delete", rowNum: 7, transactionId: "", fingerprint: "abcd1234", subcategory: "", category: "", field: "", value: "", origin: "", page: 0, previewId: "", index: -1, view: "", batchId: "", batchFingerprint: "", templateId: "", recurringId: "", cadence: "", day: -1, dueDate: "" }
  );
  assert.deepEqual(
    { ...parseCallbackData("reclass_7_abcd1234_Variable Monthly Wants") },
    { action: "reclass", rowNum: 7, transactionId: "", fingerprint: "abcd1234", subcategory: "Variable Monthly Wants", category: "", field: "", value: "", origin: "", page: 0, previewId: "", index: -1, view: "", batchId: "", batchFingerprint: "", templateId: "", recurringId: "", cadence: "", day: -1, dueDate: "" }
  );
  assert.deepEqual(
    { ...parseCallbackData("reclass_7_Variable Monthly Needs") },
    { action: "reclass", rowNum: 7, transactionId: "", fingerprint: "", subcategory: "Variable Monthly Needs", category: "", field: "", value: "", origin: "", page: 0, previewId: "", index: -1, view: "", batchId: "", batchFingerprint: "", templateId: "", recurringId: "", cadence: "", day: -1, dueDate: "" }
  );
  assert.equal(parseCallbackData("delete_7_extra"), null);
  assert.equal(parseCallbackData("nonsense"), null);
});

test("buildKeyboard embeds the fingerprint when given", () => {
  const kb = buildKeyboard(7, true, "abcd1234");
  assert.equal(kb[0][0].callback_data, "mcc_7_abcd1234");
  assert.equal(kb[2][1].callback_data, "e:7:abcd1234:o0");
  assert.equal(kb[2][2].callback_data, "delete_7_abcd1234");
  assert.ok(kb.flat().every((b) => b.callback_data.length <= 64));
});

test("validateParsedExpense gates currency, confidence and date", () => {
  const base = { amount: 5, subcategory: "Variable Monthly Needs", category: "Food & Drink", confidence: 0.95, date: "", currency: "SGD" };
  assert.equal(validateParsedExpense(base, "2026-12-16").dateStr, "2026-12-16");
  assert.match(validateParsedExpense({ ...base, currency: "USD" }, "2026-12-16").message, /only log SGD/);
  assert.match(validateParsedExpense({ ...base, confidence: 0.4 }, "2026-12-16").message, /not confident/);
  assert.match(validateParsedExpense({ ...base, confidence: 0.7 }, "2026-12-16").warning, /Low-confidence/);
  assert.equal(validateParsedExpense({ ...base, date: "2026-12-01" }, "2026-12-16").dateStr, "2026-12-01");
  assert.equal(validateParsedExpense({ ...base, date: "2027-01-01" }, "2026-12-16").ok, false);
});

test("resolveExpenseDate rejects impossible and stale dates", () => {
  assert.equal(resolveExpenseDate("", "2026-12-16"), "2026-12-16");
  assert.equal(resolveExpenseDate("2026-02-30", "2026-12-16"), null);
  assert.equal(resolveExpenseDate("2020-01-01", "2026-12-16"), null);
  assert.equal(resolveExpenseDate("16/12/2026", "2026-12-16"), null);
});

test("buildMccUrl handles endpoint shapes", () => {
  assert.equal(buildMccUrl("https://x.test/mcc?q=", "Toast Box"), "https://x.test/mcc?q=Toast+Box");
  assert.equal(buildMccUrl("https://x.test/mcc", "Toast Box"), "https://x.test/mcc?q=Toast+Box");
  assert.equal(buildMccUrl("https://x.test/mcc?a=1", "Toast Box"), "https://x.test/mcc?a=1&q=Toast+Box");
});

test("largestPhoto and mimeFromPath pick the best image", () => {
  const photos = [
    { file_id: "s", width: 90, height: 90 },
    { file_id: "l", width: 1280, height: 960 },
    { file_id: "m", width: 320, height: 240 },
  ];
  assert.equal(largestPhoto(photos).file_id, "l");
  assert.equal(mimeFromPath("photos/file_1.png"), "image/png");
  assert.equal(mimeFromPath("photos/file_1"), "image/jpeg");
});

test("parser defaults to Luna with reasoning off and strict schema intact", () => {
  assert.equal(resolveOpenAIModel_(), "gpt-6-luna");

  const userContent = [
    { type: "text", text: "Extract transaction details from this image." },
    {
      type: "image_url",
      image_url: { url: "data:image/jpeg;base64,AAAA", detail: "high" },
    },
  ];
  const payload = buildExpenseParserPayload_("system", userContent, "gpt-6-luna");

  assert.equal(payload.model, "gpt-6-luna");
  assert.equal(payload.reasoning_effort, "none");
  assert.equal(payload.temperature, 0.1);
  assert.deepEqual(JSON.parse(JSON.stringify(payload.messages)), [
    { role: "system", content: "system" },
    { role: "user", content: userContent },
  ]);
  const format = payload.response_format;
  assert.equal(format.type, "json_schema");
  assert.equal(format.json_schema.strict, true);
  assert.equal(format.json_schema.schema.additionalProperties, false);
  assert.deepEqual([...format.json_schema.schema.required], ["expenses"]);
  const expenses = format.json_schema.schema.properties.expenses;
  assert.equal(expenses.type, "array");
  assert.equal(expenses.minItems, 1);
  // One past the 10-entry cap so overflow is detected, not truncated.
  assert.equal(expenses.maxItems, 11);
  assert.equal(expenses.items.additionalProperties, false);
  assert.deepEqual(
    [...expenses.items.required],
    [
      "subcategory", "category", "amount", "description", "merchant",
      "payment_method", "confidence", "date", "currency",
    ]
  );
  assert.deepEqual(
    [...expenses.items.properties.category.enum],
    [...VALID_CATEGORIES]
  );
});

test("OPENAI_MODEL override to a non-reasoning model omits reasoning_effort", () => {
  const payload = buildExpenseParserPayload_("system", [], "some-other-model");
  assert.equal(payload.model, "some-other-model");
  assert.equal("reasoning_effort" in payload, false);
});

const TXN_ID = "123e4567-e89b-12d3-a456-426614174000";

test("category enum is exactly the agreed taxonomy", () => {
  assert.deepEqual([...VALID_CATEGORIES], [
    "Food & Drink", "Groceries", "Transport", "Shopping", "Entertainment",
    "Health", "Home", "Bills & Utilities", "Travel", "Education",
    "Gifts & Social", "Investments", "Other",
  ]);
  assert.equal(isValidCategory("Food & Drink"), true);
  assert.equal(isValidCategory("Food"), false);
  assert.equal(isValidCategory(""), false);
  assert.equal(isValidCategory(undefined), false);
});

test("validateParsedExpense rejects an invalid or missing category", () => {
  const bad = validateParsedExpense(
    { amount: 5, subcategory: "Variable Monthly Needs", category: "Food" },
    "2026-12-16"
  );
  assert.equal(bad.ok, false);
  assert.match(bad.message, /category/);

  const missing = validateParsedExpense(
    { amount: 5, subcategory: "Variable Monthly Needs" },
    "2026-12-16"
  );
  assert.equal(missing.ok, false);

  const good = validateParsedExpense(
    { amount: 5, subcategory: "Variable Monthly Wants", category: "Food & Drink" },
    "2026-12-16"
  );
  assert.equal(good.ok, true);
  assert.equal(good.category, "Food & Drink");
});

test("buildTrackerRow writes A-K in schema order with sanitised cells", () => {
  const row = buildTrackerRow({
    dateStr: "2026-12-20",
    subcategory: "Variable Monthly Needs",
    category: "Food & Drink",
    amount: 1.5,
    description: "=Kopi",
    merchant: "Toast Box",
    paymentMethod: "DBS Visa",
    transactionId: TXN_ID,
    batchId: "",
  });

  assert.deepEqual([...row], [
    "2026-12-20", "Variable Monthly Needs", 1.5, "'=Kopi", "Telegram Bot",
    "DBS Visa", "Food & Drink", "Toast Box", "", TXN_ID, "",
  ]);
});

test("transaction ID callbacks round-trip within the 64-byte limit", () => {
  const cases = [
    ["confirm", undefined, "confirm", ""],
    ["delete", undefined, "delete", ""],
    ["mcc", undefined, "mcc", ""],
    ["reclass", "Variable Monthly Needs", "reclass", "Variable Monthly Needs"],
    ["reclass", "Variable Monthly Wants", "reclass", "Variable Monthly Wants"],
    ["reclass", "Variable Investments", "reclass", "Variable Investments"],
  ];

  for (const [action, subcategory, expectedAction, expectedBucket] of cases) {
    const data = buildCallbackData(action, TXN_ID, "abcd1234", subcategory);
    assert.ok(Buffer.byteLength(data, "utf8") <= 64, data);
    assert.deepEqual(
      { ...parseCallbackData(data) },
      {
        action: expectedAction,
        rowNum: 0,
        transactionId: TXN_ID,
        fingerprint: "abcd1234",
        subcategory: expectedBucket,
        category: "", field: "", value: "", origin: "", page: 0,
        previewId: "", index: -1, view: "", batchId: "", batchFingerprint: "", templateId: "", recurringId: "", cadence: "",
      day: -1, dueDate: "",
      recurringId: "", cadence: "", day: -1, dueDate: "",
      }
    );
  }

  assert.equal(parseCallbackData(`r:${TXN_ID}:abcd1234`), null);
  assert.equal(parseCallbackData(`c:${TXN_ID}:abcd1234:n`), null);
  assert.equal(parseCallbackData(`y:${TXN_ID}:abcd1234`), null);
});

test("buildKeyboard uses transaction ID callbacks for new messages", () => {
  const kb = buildKeyboard(TXN_ID, true, "abcd1234");
  assert.equal(kb[0][0].callback_data, `m:${TXN_ID}:abcd1234`);
  assert.equal(kb[1][0].callback_data, `r:${TXN_ID}:abcd1234:n`);
  assert.equal(kb[2][1].callback_data, `e:${TXN_ID}:abcd1234:o0`);
  assert.equal(kb[2][2].callback_data, `d:${TXN_ID}:abcd1234`);
  assert.ok(kb.flat().every((b) => Buffer.byteLength(b.callback_data, "utf8") <= 64));
});

test("planSchemaHeaders only fills blank G-K headers", () => {
  assert.deepEqual(
    [...planSchemaHeaders(["", "", "", "", ""])],
    ["Category", "Merchant", "MCC", "Transaction ID", "Batch ID"]
  );
  assert.deepEqual(
    [...planSchemaHeaders(["Category", "Merchant", "MCC", "Transaction ID", "Batch ID"])],
    ["", "", "", "", ""]
  );
  assert.deepEqual(
    [...planSchemaHeaders(["My Category", "", "  ", "", ""])],
    ["", "Merchant", "MCC", "Transaction ID", "Batch ID"]
  );
  assert.deepEqual(
    [...planSchemaHeaders([])],
    ["Category", "Merchant", "MCC", "Transaction ID", "Batch ID"]
  );
});

test("planTransactionIdBackfill fills blanks and preserves existing IDs", () => {
  let n = 0;
  const planned = planTransactionIdBackfill(
    ["", TXN_ID, "  ", null],
    () => `generated-${++n}`
  );
  assert.deepEqual([...planned], ["generated-1", TXN_ID, "generated-2", "generated-3"]);

  const again = planTransactionIdBackfill(planned, () => "should-not-be-used");
  assert.deepEqual([...again], [...planned]);
});

test("chooseMccToPersist only persists a real 4-digit MCC", () => {
  assert.equal(chooseMccToPersist([{ mcc: "5814", name: "Toast Box" }]), "5814");
  assert.equal(chooseMccToPersist([]), "");
  assert.equal(chooseMccToPersist(null), "");
  assert.equal(chooseMccToPersist([{ mcc: "" }]), "");
  assert.equal(chooseMccToPersist([{ mcc: "No match found" }]), "");
});


test("edit callbacks round-trip within the 64-byte limit", () => {
  const cases = [
    ["edit", "", "o", 0, { action: "edit", origin: "o", page: 0 }],
    ["edit", "", "l", 2, { action: "edit", origin: "l", page: 2 }],
    ["field", "a", "o", 0, { action: "field", field: "amount" }],
    ["field", "s", "l", 1, { action: "field", field: "description" }],
    ["field", "t", "o", 0, { action: "field", field: "date" }],
    ["field", "p", "o", 0, { action: "field", field: "paymentMethod" }],
    ["field", "h", "o", 0, { action: "field", field: "merchant" }],
    ["setBucket", "w", "l", 3, { action: "setBucket", subcategory: "Variable Monthly Wants" }],
    ["setCategory", "4", "o", 0, { action: "setCategory", category: "Entertainment" }],
    ["setCategory", "c", "o", 0, { action: "setCategory", category: "Other" }],
    ["amountAdjust", "m", "o", 0, { action: "amountAdjust", value: "m" }],
    ["amountAdjust", "u", "l", 0, { action: "amountAdjust", value: "u" }],
    ["back", "m", "l", 2, { action: "back", value: "m", origin: "l", page: 2 }],
    ["back", "", "o", 0, { action: "back", value: "", origin: "o" }],
    ["cancelEdit", "", "", 0, { action: "cancelEdit" }],
  ];

  for (const [action, arg, origin, page, expected] of cases) {
    const data = buildEditCallbackData(action, TXN_ID, "abcd1234", arg, origin, page);
    assert.ok(Buffer.byteLength(data, "utf8") <= 64, data);
    const parsed = parseCallbackData(data);
    assert.equal(parsed.transactionId, TXN_ID, data);
    assert.equal(parsed.fingerprint, "abcd1234", data);
    for (const [key, value] of Object.entries(expected)) {
      assert.equal(parsed[key], value, `${data} ${key}`);
    }
  }

  // Row-number refs for entries without a transaction ID.
  const legacyRef = parseCallbackData(
    buildEditCallbackData("edit", 7, "abcd1234", "", "l", 1)
  );
  assert.equal(legacyRef.rowNum, 7);
  assert.equal(legacyRef.transactionId, "");

  // Malformed shapes never act.
  assert.equal(parseCallbackData(`e:${TXN_ID}:abcd1234`), null);
  assert.equal(parseCallbackData(`f:${TXN_ID}:abcd1234:z:o0`), null);
  assert.equal(parseCallbackData(`G:${TXN_ID}:abcd1234:d:o0`), null);
  assert.equal(parseCallbackData(`A:${TXN_ID}:abcd1234:x:o0`), null);
  assert.equal(parseCallbackData(`B:${TXN_ID}:abcd1234:q:o0`), null);
  assert.deepEqual(
    { ...parseCallbackData("L:2") },
    {
      action: "recent", rowNum: 0, transactionId: "", fingerprint: "",
      subcategory: "", category: "", field: "", value: "", origin: "", page: 2,
      previewId: "", index: -1, view: "", batchId: "", batchFingerprint: "", templateId: "", recurringId: "", cadence: "",
      day: -1, dueDate: "",
    }
  );
});

test("parseEditValue validates amount like logging", () => {
  assert.deepEqual({ ...parseEditValue("amount", "12.50", "2026-12-20") }, { ok: true, value: 12.5 });
  assert.deepEqual({ ...parseEditValue("amount", "$0", "2026-12-20") }, { ok: true, value: 0 });
  assert.deepEqual({ ...parseEditValue("amount", "1,234.5", "2026-12-20") }, { ok: true, value: 1234.5 });
  assert.equal(parseEditValue("amount", "-5", "2026-12-20").ok, false);
  assert.equal(parseEditValue("amount", "kopi 1.50", "2026-12-20").ok, false);
  assert.equal(parseEditValue("amount", "12.345", "2026-12-20").ok, false);
  assert.equal(parseEditValue("amount", "", "2026-12-20").ok, false);
});

test("parseEditValue validates dates including today and yesterday", () => {
  assert.deepEqual({ ...parseEditValue("date", "today", "2026-12-20") }, { ok: true, value: "2026-12-20" });
  assert.deepEqual({ ...parseEditValue("date", "Yesterday", "2026-12-20") }, { ok: true, value: "2026-12-19" });
  assert.deepEqual({ ...parseEditValue("date", "2026-12-01", "2026-12-20") }, { ok: true, value: "2026-12-01" });
  assert.equal(parseEditValue("date", "2026-12-21", "2026-12-20").ok, false);
  assert.equal(parseEditValue("date", "2026-02-30", "2026-12-20").ok, false);
  assert.equal(parseEditValue("date", "tomorrow", "2026-12-20").ok, false);
});

test("parseEditValue handles text fields, clearing and bucket/category", () => {
  assert.deepEqual(
    { ...parseEditValue("description", "  Chicken\nrice ", "2026-12-20") },
    { ok: true, value: "Chicken rice" }
  );
  assert.equal(parseEditValue("description", "", "2026-12-20").ok, false);
  assert.deepEqual({ ...parseEditValue("merchant", "-", "2026-12-20") }, { ok: true, value: "" });
  assert.deepEqual({ ...parseEditValue("paymentMethod", "none", "2026-12-20") }, { ok: true, value: "" });
  assert.deepEqual(
    { ...parseEditValue("bucket", "wants", "2026-12-20") },
    { ok: true, value: "Variable Monthly Wants" }
  );
  assert.deepEqual(
    { ...parseEditValue("category", "food & drink", "2026-12-20") },
    { ok: true, value: "Food & Drink" }
  );
  assert.equal(parseEditValue("category", "Food", "2026-12-20").ok, false);
});

test("adjustAmount never goes below zero", () => {
  assert.equal(adjustAmount(1.5, 1), 2.5);
  assert.equal(adjustAmount(1.5, -1), 0.5);
  assert.equal(adjustAmount(0.5, -1), null);
  assert.equal(adjustAmount(1, -1), 0);
  assert.equal(adjustAmount(0, -1), null);
});

test("decidePendingEdit only treats prompt replies as edits", () => {
  const pending = { field: "amount", promptMessageId: 42, expiresAt: 10000 };
  const at = (incoming, now) => decidePendingEdit(pending, incoming, now || 5000);

  assert.equal(decidePendingEdit(null, { text: "Kopi 1.50" }, 5000), "none");
  assert.equal(at({ text: "12.50", replyToMessageId: 42 }), "edit");
  assert.equal(at({ text: "Kopi 1.50" }), "process-clear");
  assert.equal(at({ text: "/today", command: "today" }), "process-clear");
  assert.equal(at({ text: "/cancel", command: "cancel" }), "cancel");
  assert.equal(at({ text: "cancel", replyToMessageId: 42 }), "cancel");
  assert.equal(at({ text: "12.50", replyToMessageId: 42 }, 20000), "expired-reply");
  assert.equal(at({ text: "Kopi 1.50" }, 20000), "process-clear");
});

test("formatChangeNote shows before and after", () => {
  assert.equal(
    formatChangeNote("amount", 15, 1.5),
    "✏️ <b>Amount:</b> $15.00 -> $1.50"
  );
  assert.equal(
    formatChangeNote("merchant", "", "Toast Box"),
    "✏️ <b>Merchant:</b> (blank) -> Toast Box"
  );
});

test("edit keyboards mark current values and stay within limits", () => {
  const menu = buildEditKeyboard(TXN_ID, "abcd1234", "o", 0);
  assert.equal(menu.flat().length, 8);
  assert.ok(menu.every((row) => row.length <= 2));

  const buckets = buildBucketKeyboard(TXN_ID, "abcd1234", "Variable Monthly Wants", "o", 0);
  assert.match(buckets[0][1].text, /^✓ Wants$/);

  const categories = buildCategoryKeyboard(TXN_ID, "abcd1234", "Food & Drink", "l", 1);
  assert.equal(categories.flat().length, 14);
  assert.match(categories[0][0].text, /^✓ Food$/);

  const amount = buildAmountKeyboard(TXN_ID, "abcd1234", "o", 0);
  assert.equal(amount[0][0].callback_data, `A:${TXN_ID}:abcd1234:m:o0`);

  for (const kb of [menu, buckets, categories, amount]) {
    assert.ok(kb.flat().every((b) => Buffer.byteLength(b.callback_data, "utf8") <= 64));
  }
});

test("paginateRecent clamps pages and labels entries", () => {
  const entries = Array.from({ length: 14 }, (_, i) => ({
    rowNum: 20 - i,
    transactionId: i === 0 ? "" : TXN_ID,
    fingerprint: "abcd1234",
    date: "2026-12-20",
    description: "Kopi O Kosong with a very long description here",
    amount: 1.5,
    subcategory: "Variable Monthly Needs",
    category: "Food & Drink",
  }));

  const first = paginateRecent(entries, 0, 6);
  assert.equal(first.entries.length, 6);
  assert.equal(first.totalPages, 3);
  assert.equal(first.hasOlder, true);
  assert.equal(first.hasNewer, false);

  const clamped = paginateRecent(entries, 99, 6);
  assert.equal(clamped.page, 2);
  assert.equal(clamped.entries.length, 2);

  assert.match(recentEntryLabel(entries[0]), /^20 Dec · Kopi/);
  assert.ok(recentEntryLabel(entries[0]).length <= 60);

  const kb = buildRecentKeyboard(first);
  assert.equal(kb[0][0].callback_data, "e:20:abcd1234:l0");
  assert.equal(kb[kb.length - 1][0].callback_data, "L:1");
  assert.match(buildRecentMessage(first), /page 1 of 3/);
  assert.match(buildRecentMessage(paginateRecent([], 0, 6)), /Nothing logged yet/);
});

const bulkEntry = (overrides) => ({
  subcategory: "Variable Monthly Needs",
  category: "Food & Drink",
  amount: 1.5,
  description: "Kopi",
  merchant: "Toast Box",
  payment_method: "DBS Visa",
  confidence: 0.95,
  date: "",
  currency: "SGD",
  ...overrides,
});

test("validateBulkExpenses normalises a mixed-bucket batch", () => {
  const result = validateBulkExpenses({
    expenses: [
      bulkEntry({}),
      bulkEntry({
        subcategory: "Variable Monthly Wants",
        category: "Entertainment",
        amount: 20,
        description: "Movie",
        merchant: "",
        payment_method: "",
      }),
      bulkEntry({
        category: "Transport",
        amount: 12.3,
        description: "Grab",
        merchant: "Grab",
        date: "2026-12-19",
      }),
    ],
  }, "2026-12-20");

  assert.equal(result.ok, true);
  assert.equal(result.entries.length, 3);
  assert.equal(result.entries[0].dateStr, "2026-12-20");
  assert.equal(result.entries[2].dateStr, "2026-12-19");
  assert.ok(result.entries.every((entry) => entry.error === ""));
});

test("validateBulkExpenses caps at 10 and rejects empty parses whole", () => {
  const eleven = validateBulkExpenses(
    { expenses: Array.from({ length: 11 }, () => bulkEntry({})) },
    "2026-12-20"
  );
  assert.equal(eleven.ok, false);
  assert.equal(eleven.entries.length, 0);
  assert.match(eleven.message, /more than 10 entries/);

  const ten = validateBulkExpenses(
    { expenses: Array.from({ length: 10 }, () => bulkEntry({})) },
    "2026-12-20"
  );
  assert.equal(ten.entries.length, 10);

  assert.equal(validateBulkExpenses({ expenses: [] }, "2026-12-20").entries.length, 0);
  assert.equal(validateBulkExpenses(null, "2026-12-20").entries.length, 0);
  assert.equal(validateBulkExpenses({ amount: 5 }, "2026-12-20").entries.length, 0);
});

test("bulk validation is all-or-nothing with the bad entry identified", () => {
  const result = validateBulkExpenses({
    expenses: [
      bulkEntry({}),
      bulkEntry({ amount: null, description: "Mystery" }),
      bulkEntry({ amount: 5, description: "Chicken rice" }),
    ],
  }, "2026-12-20");

  assert.equal(result.ok, false);
  assert.equal(result.entries.length, 3);
  assert.equal(result.entries[0].error, "");
  assert.match(result.entries[1].error, /identify an amount/);
  assert.equal(result.entries[2].error, "");
  const totals = bulkTotals(result.entries);
  assert.equal(totals.total, 6.5);
  assert.deepEqual(
    { ...totals.byBucket },
    { "Variable Monthly Needs": 6.5 }
  );
  assert.equal(totals.validCount, 2);
  assert.equal(totals.invalidCount, 1);
});

test("low confidence warns in bulk preview but still gates single entries", () => {
  const bulk = validateBulkExpenses({
    expenses: [bulkEntry({ confidence: 0.4 }), bulkEntry({ amount: 5 })],
  }, "2026-12-20");
  assert.equal(bulk.entries[0].error, "");
  assert.match(bulk.entries[0].warning, /Low-confidence/);

  const single = validateBulkExpenses(
    { expenses: [bulkEntry({ confidence: 0.4 })] },
    "2026-12-20"
  );
  assert.match(single.entries[0].error, /not confident/);
});

test("applyBulkEntryEdit fixes fields and revalidates", () => {
  const bad = normalizeBulkEntry(
    bulkEntry({ amount: null, currency: "USD" }), "2026-12-20", true
  );
  assert.notEqual(bad.error, "");

  const fixed = applyBulkEntryEdit(bad, "amount", 12.5, "2026-12-20");
  assert.equal(fixed.error, "");
  assert.equal(fixed.amount, 12.5);
  assert.equal(fixed.currency, "SGD");

  const moved = applyBulkEntryEdit(fixed, "bucket", "Variable Monthly Wants", "2026-12-20");
  assert.equal(moved.subcategory, "Variable Monthly Wants");

  const dated = applyBulkEntryEdit(moved, "date", "2026-12-19", "2026-12-20");
  assert.equal(dated.dateStr, "2026-12-19");
  assert.equal(dated.error, "");
});

test("bulk preview message shows entries, totals, errors and duplicates", () => {
  const { entries } = validateBulkExpenses({
    expenses: [
      bulkEntry({}),
      bulkEntry({
        subcategory: "Variable Monthly Wants",
        category: "Entertainment",
        amount: 20,
        description: "Movie",
        merchant: "",
        payment_method: "",
      }),
      bulkEntry({ amount: null, description: "Mystery" }),
    ],
  }, "2026-12-20");
  const message = buildBulkPreviewMessage(entries, [0], "2026-12-20");

  assert.match(message, /Bulk log preview.*3 entries, nothing written yet/);
  assert.match(message, /1\. <b>Kopi<\/b> — \$1\.50/);
  assert.match(message, /Needs · Food &amp; Drink/);
  assert.match(message, /looks like a duplicate/i);
  assert.match(message, /identify an amount/);
  assert.match(message, /Total: <b>\$21\.50<\/b>/);
  assert.match(message, /1 entry need fixing/);
});

test("duplicate detection matches recent rows and siblings only", () => {
  const { entries } = validateBulkExpenses({
    expenses: [
      bulkEntry({}),
      bulkEntry({ amount: 5, description: "Chicken rice" }),
      bulkEntry({ amount: 5, description: "Chicken rice set" }),
    ],
  }, "2026-12-20");
  const recent = [{
    date: "2026-12-20",
    amount: 1.5,
    description: "Kopi O",
  }];

  assert.equal(descriptionsSimilar("Chicken rice", "Chicken rice set"), true);
  assert.equal(descriptionsSimilar("Kopi", "Grab ride"), false);
  assert.deepEqual([...findDuplicateIndexes(entries, recent)], [0, 1, 2]);
  assert.deepEqual([...findDuplicateIndexes([entries[0]], [])], []);
});

test("batch rows share the batch ID and undo selects exactly them", () => {
  const { entries } = validateBulkExpenses({
    expenses: [bulkEntry({}), bulkEntry({ amount: 5, description: "Chicken rice" })],
  }, "2026-12-20");
  const logged = entries.map((entry, i) => ({
    ...entry,
    transactionId: `txn-${i}`,
    fingerprint: `fp00000${i}`,
  }));
  const rows = buildBatchRows(logged, "batch-1");

  assert.equal(rows.length, 2);
  assert.ok(rows.every((row) => row[10] === "batch-1"));
  assert.deepEqual(rows.map((row) => row[9]), ["txn-0", "txn-1"]);
  assert.ok(rows.every((row) => row[8] === ""));

  const snapshots = [
    { batchId: "batch-1", transactionId: "txn-0", fingerprint: "fp000000" },
    { batchId: "other", transactionId: "txn-x", fingerprint: "fp000009" },
    { batchId: "batch-1", transactionId: "txn-1", fingerprint: "fp000001" },
  ];
  const selected = selectBatchRows(snapshots, "batch-1");
  assert.deepEqual(selected.map((row) => row.transactionId), ["txn-0", "txn-1"]);
  assert.equal(batchFingerprint(selected), batchFingerprint(logged));
  assert.notEqual(
    batchFingerprint(selected),
    batchFingerprint([{ transactionId: "txn-0", fingerprint: "changed0" }])
  );
});

test("bulk summary shows bucket totals and remaining budget", () => {
  const { entries } = validateBulkExpenses({
    expenses: [
      bulkEntry({}),
      bulkEntry({
        subcategory: "Variable Monthly Wants",
        category: "Entertainment",
        amount: 20,
        description: "Movie",
      }),
    ],
  }, "2026-12-20");
  const message = buildBulkSummaryMessage(entries, {
    "Variable Monthly Needs": { remaining: 100, quotaText: "🎯 quota" },
    "Variable Monthly Wants": { remaining: -5, quotaText: "" },
  });

  assert.match(message, /Batch logged.*2 entries, total <b>\$21\.50<\/b>/);
  assert.match(message, /Needs:<\/b> \$1\.50 logged · \$100\.00 remaining/);
  assert.match(message, /Wants:<\/b> \$20\.00 logged · -\$5\.00 remaining \(over budget\)/);
  assert.match(message, /\/recent/);
});

test("bulk and undo callbacks round-trip within the 64-byte limit", () => {
  const previewId = "abcd1234";
  const cases = [
    ["bulkConfirm", undefined, undefined, { action: "bulkConfirm", index: -1 }],
    ["bulkCancel", undefined, undefined, { action: "bulkCancel", index: -1 }],
    ["bulkEdit", 9, undefined, { action: "bulkEdit", index: 9 }],
    ["bulkRemove", 0, undefined, { action: "bulkRemove", index: 0 }],
    ["bulkField", 2, "a", { action: "bulkField", index: 2, field: "amount" }],
    ["bulkSetBucket", 2, "w", { action: "bulkSetBucket", subcategory: "Variable Monthly Wants" }],
    ["bulkSetCategory", 2, "4", { action: "bulkSetCategory", category: "Entertainment" }],
    ["bulkAmountAdjust", 2, "u", { action: "bulkAmountAdjust", value: "u" }],
    ["bulkBack", 2, "m", { action: "bulkBack", value: "m" }],
    ["bulkBack", 2, undefined, { action: "bulkBack", value: "" }],
  ];

  for (const [action, index, arg, expected] of cases) {
    const data = buildBulkCallbackData(previewId, action, index, arg);
    assert.ok(Buffer.byteLength(data, "utf8") <= 64, data);
    const parsed = parseCallbackData(data);
    assert.equal(parsed.previewId, previewId, data);
    for (const [key, value] of Object.entries(expected)) {
      assert.equal(parsed[key], value, `${data} ${key}`);
    }
  }

  const undo = buildUndoBatchCallbackData(TXN_ID, "abcd1234");
  assert.ok(Buffer.byteLength(undo, "utf8") <= 64);
  const parsedUndo = parseCallbackData(undo);
  assert.equal(parsedUndo.action, "undoBatch");
  assert.equal(parsedUndo.batchId, TXN_ID);
  assert.equal(parsedUndo.batchFingerprint, "abcd1234");

  assert.equal(parseCallbackData(`P:${previewId}:c:0`), null);
  assert.equal(parseCallbackData(`P:${previewId}:e:10`), null);
  assert.equal(parseCallbackData(`P:${previewId}:f:0:z`), null);
  assert.equal(parseCallbackData(`P:${previewId}:G:0:d`), null);
  assert.equal(parseCallbackData(`U:${TXN_ID}`), null);
});

test("bulk keyboards offer per-entry edit/remove and confirm/cancel", () => {
  const { entries } = validateBulkExpenses({
    expenses: [bulkEntry({}), bulkEntry({ amount: 5, description: "Chicken rice" })],
  }, "2026-12-20");
  const preview = buildBulkPreviewKeyboard("abcd1234", entries);
  assert.equal(preview.length, 3);
  assert.equal(preview[0][0].callback_data, "P:abcd1234:e:0");
  assert.equal(preview[0][1].callback_data, "P:abcd1234:r:0");
  assert.equal(preview[2][0].callback_data, "P:abcd1234:c");
  assert.equal(preview[2][1].callback_data, "P:abcd1234:x");

  const menu = buildBulkEditKeyboard("abcd1234", 1);
  assert.ok(menu.flat().some((b) => b.callback_data === "P:abcd1234:f:1:a"));
  assert.ok(menu.flat().some((b) => b.callback_data === "P:abcd1234:r:1"));

  const categories = buildBulkCategoryKeyboard("abcd1234", 0, "Food & Drink");
  assert.match(categories[0][0].text, /^✓ Food$/);

  const amount = buildBulkAmountKeyboard("abcd1234", 0);
  assert.equal(amount[0][0].callback_data, "P:abcd1234:A:0:m");

  for (const kb of [preview, menu, categories, amount]) {
    assert.ok(kb.flat().every((b) => Buffer.byteLength(b.callback_data, "utf8") <= 64));
  }
});


test("periodRange covers today, Monday-Sunday week and month", () => {
  assert.deepEqual(JSON.parse(JSON.stringify(periodRange("today", "2026-12-21"))),
    { start: "2026-12-21", end: "2026-12-21" });
  // 2026-12-21 is a Monday; 2026-12-20 the Sunday before.
  assert.deepEqual(JSON.parse(JSON.stringify(periodRange("week", "2026-12-21"))),
    { start: "2026-12-21", end: "2026-12-27" });
  assert.deepEqual(JSON.parse(JSON.stringify(periodRange("week", "2026-12-20"))),
    { start: "2026-12-14", end: "2026-12-20" });
  assert.deepEqual(JSON.parse(JSON.stringify(periodRange("month", "2026-02-10"))),
    { start: "2026-02-01", end: "2026-02-28" });
});

test("aggregatePeriod sums buckets and categories, blank is Uncategorized", () => {
  const rows = [
    { dateStr: "2026-12-01", subcategory: "Variable Monthly Needs", amount: 10, category: "Food & Drink" },
    { dateStr: "2026-12-02", subcategory: "Variable Monthly Needs", amount: 5, category: "" },
    { dateStr: "2026-12-02", subcategory: "Variable Monthly Wants", amount: 20, category: "Food & Drink" },
    { dateStr: "2026-11-30", subcategory: "Variable Monthly Needs", amount: 99, category: "Food & Drink" },
    { dateStr: "2026-12-03", subcategory: "Bogus", amount: 99, category: "Other" },
  ];
  const agg = aggregatePeriod(rows, periodRange("month", "2026-12-21"));
  assert.equal(agg.byBucket["Variable Monthly Needs"], 15);
  assert.equal(agg.byBucket["Variable Monthly Wants"], 20);
  assert.equal(agg.total, 35);
  assert.equal(agg.count, 3);
  assert.deepEqual(JSON.parse(JSON.stringify(agg.categories)), [
    { name: "Food & Drink", amount: 30 },
    { name: "Uncategorized", amount: 5 },
  ]);
});

test("budgetPace projects, guards early month, overspend and zero budget", () => {
  const pace = budgetPace(310, 155, "2026-12-16");
  assert.equal(pace.pctUsed, 50);
  assert.equal(pace.daysLeft, 16);
  assert.ok(Math.abs(pace.projected - 155 / 16 * 31) < 1e-9);
  assert.ok(Math.abs(pace.safeDaily - 155 / 16) < 1e-9);

  assert.equal(budgetPace(310, 50, "2026-12-01").projected, null);
  assert.equal(budgetPace(310, 50, "2026-12-02").projected, null);
  assert.ok(budgetPace(310, 50, "2026-12-03").projected > 0);

  const over = budgetPace(100, 130, "2026-12-21");
  assert.equal(over.remaining, -30);
  assert.equal(over.overBy, 30);
  assert.equal(over.safeDaily, 0);
  assert.equal(over.pctUsed, 130);

  const zero = budgetPace(0, 10, "2026-12-21");
  assert.equal(zero.pctUsed, null);
});

test("buildBudgetMessage renders month pace and period views", () => {
  const month = buildBudgetMessage("month", [
    { name: "Variable Monthly Needs", budget: 1000, spent: 620, remaining: 380 },
    { name: "Variable Monthly Wants", budget: 500, spent: 550, remaining: -50 },
    { name: "Variable Investments", budget: 2000, spent: 0, remaining: 2000 },
  ], [{ name: "Food & Drink", amount: 300 }, { name: "Uncategorized", amount: 40 }],
  "2026-12-21", 1170);
  assert.match(month, /Budget — Dec 2026/);
  assert.match(month, /Needs<\/b> \$620\.00 of \$1,000\.00 \(62% used\)/);
  assert.match(month, /safe \$/);
  assert.match(month, /projected \$/);
  assert.match(month, /Over by \$50\.00/);
  assert.match(month, /Uncategorized/);

  const week = buildBudgetMessage("week", [
    { name: "Variable Monthly Needs", spent: 30 },
    { name: "Variable Monthly Wants", spent: 12 },
    { name: "Variable Investments", spent: 0 },
  ], [{ name: "Transport", amount: 12 }], "2026-12-21", 42);
  assert.match(week, /This week/);
  assert.match(week, /Total: <b>\$42\.00<\/b>/);
});

test("buildBudgetMessage: exceeded, exact, zero and pace labels", () => {
  const bucket = (name, entry, spent) => ({
    name, spent, ...resolveBucketBudget(entry, spent),
  });
  const msg = buildBudgetMessage("month", [
    // Wants exceeded its explicit budget.
    bucket("Variable Monthly Wants", { remaining: 0, monthlyBudget: 800 }, 826.9),
    // Investments exactly used its explicit budget.
    bucket("Variable Investments", { remaining: 0, monthlyBudget: 500 }, 500),
    // Needs derived as before.
    bucket("Variable Monthly Needs", { remaining: 46.53, monthlyBudget: null }, 488.22),
  ], [], "2026-12-21", 1815.12);
  assert.match(msg, /Month elapsed: 68%/);
  assert.match(msg, /Wants<\/b> \$826\.90 of \$800\.00 \(103% used\)/);
  assert.match(msg, /Over by \$26\.90/);
  assert.match(msg, /Investments<\/b> \$500\.00 of \$500\.00 \(100% used — fully utilized\)/);
  assert.match(msg, /Needs<\/b> \$488\.22 of \$534\.75 \(91% used\)/);
  assert.doesNotMatch(msg, /used vs/);

  // Fallback without an Allocated Quota column: clamped Wants reads
  // at/over at >=100%, never exactly 100%; 0/0 Investments reads
  // fully utilized or not tracked with pace n/a, never projected $0.
  const fallback = buildBudgetMessage("month", [
    bucket("Variable Monthly Wants", { remaining: 0, monthlyBudget: null }, 826.9),
    bucket("Variable Investments", { remaining: 0, monthlyBudget: null }, 0),
  ], [], "2026-12-21", 826.9);
  assert.match(fallback, /Wants<\/b> \$826\.90 spent · at\/over budget \(≥100% used/);
  assert.match(fallback, /over amount unknown/);
  assert.match(fallback, /Pace: ≥100% used · projected \$/);
  assert.doesNotMatch(fallback, /\(100% used\)/);
  assert.match(fallback, /Fully utilized or budget not tracked — remaining \$0\.00/);
  assert.match(fallback, /Pace: n\/a \(budget unknown\)/);
  assert.doesNotMatch(fallback, /— used/);
  assert.doesNotMatch(fallback, /projected \$0\.00/);

  // Explicit zero allocation: known zero, pace n/a.
  const zeroAlloc = buildBudgetMessage("month", [
    bucket("Variable Investments", { remaining: 0, monthlyBudget: 0 }, 0),
  ], [], "2026-12-21", 0);
  assert.match(zeroAlloc, /\$0\.00 of \$0\.00 budget \(no allocation\)/);
  assert.match(zeroAlloc, /Pace: n\/a \(no allocation\)/);
});

test("budget keyboard callbacks parse strictly within 64 bytes", () => {
  const kb = buildBudgetKeyboard("month");
  assert.equal(kb[0].map((b) => b.callback_data).join(","),
    "B:today,B:week,B:month,B:month");
  assert.ok(kb.flat().every((b) => Buffer.byteLength(b.callback_data, "utf8") <= 64));
  assert.equal(parseCallbackData("B:week").action, "budget");
  assert.equal(parseCallbackData("B:week").view, "week");
  assert.equal(parseCallbackData("B:year"), null);
  assert.equal(parseCallbackData("B:week:extra"), null);
  assert.equal(parseCallbackData("B:"), null);
});

test("decideBudgetAlerts fires once per threshold per month", () => {
  const state = (before, after) => [{
    name: "Variable Monthly Wants", budget: 100,
    spentBefore: before, spentAfter: after,
  }];

  let d = decideBudgetAlerts("2026-12", state(79, 81), []);
  assert.equal(d.alerts.length, 1);
  assert.equal(d.alerts[0].threshold, 80);
  assert.equal(d.keysToMark.join(","),
    budgetAlertKey("2026-12", "Variable Monthly Wants", 80));

  // Already fired: no repeat, even after dipping and re-crossing.
  d = decideBudgetAlerts("2026-12", state(79, 85),
    [budgetAlertKey("2026-12", "Variable Monthly Wants", 80)]);
  assert.equal(d.alerts.length, 0);

  // No spam above threshold; already-above does not fire on deploy.
  assert.equal(decideBudgetAlerts("2026-12", state(85, 88), []).alerts.length, 0);
  assert.equal(decideBudgetAlerts("2026-12", state(95, 96), []).alerts.length, 0);

  // Jump across several: one alert at highest, all marked.
  d = decideBudgetAlerts("2026-12", state(70, 105), []);
  assert.equal(d.alerts.length, 1);
  assert.equal(d.alerts[0].threshold, 100);
  assert.equal(d.keysToMark.length, 3);
  assert.match(formatBudgetAlerts(d.alerts), /Wants at 105%.*over by \$5\.00/);

  // Drops and zero budget never alert.
  assert.equal(decideBudgetAlerts("2026-12", state(90, 50), []).alerts.length, 0);
  assert.equal(decideBudgetAlerts("2026-12",
    [{ name: "Variable Monthly Needs", budget: 0, spentBefore: 0, spentAfter: 10 }],
    []).alerts.length, 0);
});

test("alertDeltasForChange tracks bucket moves and month boundaries", () => {
  const today = "2026-12-21";
  assert.deepEqual(JSON.parse(JSON.stringify(alertDeltasForChange(null,
    { date: "2026-12-21", subcategory: "Variable Monthly Needs", amount: 10 }, today))),
    { "Variable Monthly Needs": 10 });
  assert.deepEqual(JSON.parse(JSON.stringify(alertDeltasForChange(
    { date: "2026-12-21", subcategory: "Variable Monthly Needs", amount: 10 },
    { date: "2026-12-21", subcategory: "Variable Monthly Wants", amount: 12 }, today))),
    { "Variable Monthly Needs": -10, "Variable Monthly Wants": 12 });
  // Moving an entry out of the current month cannot alert.
  assert.deepEqual(JSON.parse(JSON.stringify(alertDeltasForChange(
    { date: "2026-12-21", subcategory: "Variable Monthly Needs", amount: 10 },
    { date: "2026-11-21", subcategory: "Variable Monthly Needs", amount: 10 }, today))),
    { "Variable Monthly Needs": -10 });
  assert.deepEqual(JSON.parse(JSON.stringify(alertDeltasForChange(null,
    { date: "2026-11-21", subcategory: "Variable Monthly Needs", amount: 10 }, today))),
    {});
});


const TEMPLATE_FIXTURE = {
  id: "abcd1234",
  name: "kopi",
  amount: 1.5,
  description: "Kopi",
  subcategory: "Variable Monthly Needs",
  category: "Food & Drink",
  paymentMethod: "DBS Visa",
  merchant: "Kopitiam",
  rowNum: 2
};

test("validateTemplateName keeps names typeable and unambiguous", () => {
  assert.equal(validateTemplateName("  kopi ").name, "kopi");
  assert.equal(validateTemplateName("").ok, false);
  assert.equal(validateTemplateName("/kopi").ok, false);
  assert.equal(validateTemplateName("12.50").ok, false);
  assert.equal(validateTemplateName("x".repeat(41)).ok, false);
});

test("template row mapping round-trips and sanitises cells", () => {
  const row = buildTemplateRow(
    Object.assign({}, TEMPLATE_FIXTURE, { description: "=Kopi" })
  );
  assert.equal(row[2], "'=Kopi");
  const parsed = templateFromRow(buildTemplateRow(TEMPLATE_FIXTURE), 2);
  for (const key of Object.keys(TEMPLATE_FIXTURE)) {
    assert.equal(parsed[key], TEMPLATE_FIXTURE[key], key);
  }
  assert.equal(templateFromRow(["", "", "", "", "", "", "", ""], 3).name, "");
});

test("templateFromSnapshot defaults blank category to Other", () => {
  const template = templateFromSnapshot({
    description: "Old entry", subcategory: "Variable Monthly Wants",
    amount: 9, category: "", paymentMethod: "", merchant: ""
  }, "treat", "abcd1234");
  assert.equal(template.category, "Other");
  assert.equal(template.name, "treat");
});

test("planTemplateSave updates same name, caps new names at 20", () => {
  const existing = [TEMPLATE_FIXTURE];
  const update = planTemplateSave(existing,
    Object.assign({}, TEMPLATE_FIXTURE, { id: "ffff0000", name: "KOPI", amount: 2 }));
  assert.equal(update.action, "update");
  assert.equal(update.rowNum, 2);
  assert.equal(update.template.id, "abcd1234");
  assert.equal(update.template.amount, 2);

  const insert = planTemplateSave(existing,
    Object.assign({}, TEMPLATE_FIXTURE, { id: "ffff0000", name: "grab" }));
  assert.equal(insert.action, "insert");

  const full = Array.from({ length: 20 }, (_, i) =>
    Object.assign({}, TEMPLATE_FIXTURE, { name: "t" + i, rowNum: i + 2 }));
  const capped = planTemplateSave(full,
    Object.assign({}, TEMPLATE_FIXTURE, { name: "one-more" }));
  assert.equal(capped.ok, false);
  // Updating an existing name still works at the cap.
  assert.equal(planTemplateSave(full,
    Object.assign({}, TEMPLATE_FIXTURE, { name: "t0" })).action, "update");
});

test("quick template log fires only on exact name match", () => {
  const templates = [TEMPLATE_FIXTURE];
  assert.equal(decideQuickTemplateLog("kopi", templates), TEMPLATE_FIXTURE);
  assert.equal(decideQuickTemplateLog("  KOPI ", templates), TEMPLATE_FIXTURE);
  assert.equal(decideQuickTemplateLog("kopi 2.00", templates), null);
  assert.equal(decideQuickTemplateLog("kopi please", templates), null);
  assert.equal(decideQuickTemplateLog("/kopi", templates), null);
  assert.equal(decideQuickTemplateLog("grab", templates), null);
  assert.equal(findTemplateByName(templates, "Kopi"), TEMPLATE_FIXTURE);
});

test("copiedExpenseFields carries fields and fixes blank category", () => {
  assert.equal(JSON.stringify(copiedExpenseFields(TEMPLATE_FIXTURE)), JSON.stringify({
    description: "Kopi",
    subcategory: "Variable Monthly Needs",
    amount: 1.5,
    category: "Food & Drink",
    paymentMethod: "DBS Visa",
    merchant: "Kopitiam"
  }));
  assert.equal(
    copiedExpenseFields({ description: "X", amount: 1, category: "" }).category,
    "Other"
  );
});

test("selectRepeatEntry picks latest row and flags bulk batches", () => {
  assert.equal(selectRepeatEntry([]), null);
  const single = selectRepeatEntry([
    { description: "Grab", amount: 12.3, batchId: "" },
    { description: "Kopi", amount: 1.5, batchId: "" }
  ]);
  assert.equal(single.entry.description, "Grab");
  assert.equal(single.wasBatch, false);
  const batch = selectRepeatEntry([
    { description: "Lunch", amount: 8.5, batchId: "batch-1" }
  ]);
  assert.equal(batch.wasBatch, true);
});

test("template callbacks and keyboards stay within 64 bytes", () => {
  assert.equal(buildTemplateCallbackData("templates"), "T:list");
  assert.equal(buildTemplateCallbackData("templatesManage"), "T:manage");
  assert.equal(
    parseCallbackData(buildTemplateCallbackData("templateUse", "abcd1234")).action,
    "templateUse"
  );
  assert.equal(
    parseCallbackData(buildTemplateCallbackData("templateDelete", "abcd1234")).templateId,
    "abcd1234"
  );
  assert.equal(parseCallbackData("T:abcd1234:x"), null);
  assert.equal(parseCallbackData("T:nothex!!:u"), null);

  for (const manage of [false, true]) {
    const keyboard = buildTemplatesKeyboard([TEMPLATE_FIXTURE], manage);
    for (const row of keyboard) {
      for (const button of row) {
        assert.ok(Buffer.byteLength(button.callback_data) <= 64);
        assert.ok(parseCallbackData(button.callback_data));
      }
    }
  }

  assert.match(buildTemplatesMessage([], false), /No templates yet/);
  assert.match(buildTemplatesMessage([TEMPLATE_FIXTURE], true), /delete/);

  // Logged-message keyboard gains Save template + Repeat, parseable.
  const keyboard = buildKeyboard(
    "123e4567-e89b-12d3-a456-426614174000", true, "abcd1234"
  );
  const flat = keyboard.flat();
  const save = flat.filter(b => b.text.includes("Save template"))[0];
  const repeat = flat.filter(b => b.text.includes("Repeat"))[0];
  assert.equal(parseCallbackData(save.callback_data).action, "saveTemplate");
  assert.equal(parseCallbackData(repeat.callback_data).action, "repeat");
  const recurring = flat.filter(b => b.text.includes("Make recurring"))[0];
  assert.equal(parseCallbackData(recurring.callback_data).action, "makeRecurring");
  for (const button of flat) {
    assert.ok(Buffer.byteLength(button.callback_data) <= 64);
  }
});


const RECURRING_FIXTURE = {
  id: "abcd1234",
  name: "Netflix",
  amount: 15.98,
  description: "Netflix subscription",
  subcategory: "Variable Monthly Wants",
  category: "Entertainment",
  paymentMethod: "DBS Visa",
  merchant: "Netflix",
  cadence: "monthly",
  day: 31,
  nextDue: "2027-01-31",
  lastPrompted: "",
  lastLogged: "",
  active: true,
  snoozes: 0,
  rowNum: 2
};

test("monthly next due clamps to month-end and returns to stored day", () => {
  assert.equal(monthlyDueDate(2027, 2, 31), "2027-02-28");
  assert.equal(monthlyDueDate(2028, 2, 31), "2028-02-29");
  assert.equal(monthlyDueDate(2027, 4, 31), "2027-04-30");
  // Strictly after: handling Jan 31 advances to clamped Feb 28...
  assert.equal(nextDueAfter("2027-01-31", "monthly", 31), "2027-02-28");
  // ...and handling Feb 28 returns to Mar 31, not Mar 28.
  assert.equal(nextDueAfter("2027-02-28", "monthly", 31), "2027-03-31");
  assert.equal(nextDueAfter("2028-02-29", "monthly", 31), "2028-03-31");
  assert.equal(nextDueAfter("2026-12-21", "monthly", 15), "2027-01-15");
  assert.equal(nextDueAfter("2026-12-14", "monthly", 15), "2026-12-15");
  // Creation on the due day itself schedules next month.
  assert.equal(nextDueAfter("2026-12-15", "monthly", 15), "2027-01-15");
  assert.equal(nextDueAfter("2026-12-21", "monthly", 22), "2026-12-22");
});

test("weekly next due finds the next weekday strictly after", () => {
  // 2026-12-21 is a Monday.
  assert.equal(nextDueAfter("2026-12-21", "weekly", 1), "2026-12-28");
  assert.equal(nextDueAfter("2026-12-21", "weekly", 2), "2026-12-22");
  assert.equal(nextDueAfter("2026-12-21", "weekly", 0), "2026-12-27");
  assert.equal(nextDueAfter("2026-12-31", "weekly", 5), "2027-01-01");
  assert.equal(nextDueAfter("2026-12-21", "daily", 1), "");
  assert.equal(nextDueAfter("junk", "weekly", 1), "");
});

test("recurring row mapping round-trips, normalises date cells", () => {
  const parsed = recurringFromRow(buildRecurringRow(RECURRING_FIXTURE), 2);
  for (const key of Object.keys(RECURRING_FIXTURE)) {
    assert.equal(parsed[key], RECURRING_FIXTURE[key], key);
  }
  const paused = recurringFromRow(
    buildRecurringRow(Object.assign({}, RECURRING_FIXTURE, { active: false })), 2
  );
  assert.equal(paused.active, false);
  assert.equal(normalizeDateCell(new Date(2027, 0, 5)), "2027-01-05");
  assert.equal(normalizeDateCell("2027-01-05"), "2027-01-05");
  assert.equal(normalizeDateCell("05/01/2027"), "");
  assert.equal(normalizeDateCell(""), "");

  const created = recurringFromSnapshot(
    RECURRING_FIXTURE, "Netflix", "ffff0000", "monthly", 31, "2026-12-21"
  );
  assert.equal(created.nextDue, "2026-12-31");
  assert.equal(created.active, true);
});

test("planRecurringSave updates same name, caps and validates schedule", () => {
  const existing = [RECURRING_FIXTURE];
  const update = planRecurringSave(existing,
    Object.assign({}, RECURRING_FIXTURE, { id: "ffff0000", name: "NETFLIX" }));
  assert.equal(update.action, "update");
  assert.equal(update.item.id, "abcd1234");

  const full = Array.from({ length: 20 }, (_, i) =>
    Object.assign({}, RECURRING_FIXTURE, { name: "r" + i, rowNum: i + 2 }));
  assert.equal(planRecurringSave(full,
    Object.assign({}, RECURRING_FIXTURE, { name: "one-more" })).ok, false);
  assert.equal(planRecurringSave(existing,
    Object.assign({}, RECURRING_FIXTURE, { name: "x", day: 32 })).ok, false);
  assert.equal(planRecurringSave(existing,
    Object.assign({}, RECURRING_FIXTURE,
      { name: "x", cadence: "weekly", day: 7 })).ok, false);
});

test("due detection prompts once a day until handled", () => {
  const item = Object.assign({}, RECURRING_FIXTURE, { nextDue: "2026-12-21" });
  assert.equal(isRecurringDue(item, "2026-12-20"), false);
  assert.equal(isRecurringDue(item, "2026-12-21"), true);
  // Ignored: re-prompts tomorrow.
  assert.equal(isRecurringDue(item, "2026-12-22"), true);
  // Already prompted today: same-day rerun does not double-prompt.
  const prompted = Object.assign({}, item, { lastPrompted: "2026-12-21" });
  assert.equal(isRecurringDue(prompted, "2026-12-21"), false);
  assert.equal(isRecurringDue(prompted, "2026-12-22"), true);
  assert.equal(isRecurringDue(
    Object.assign({}, item, { active: false }), "2026-12-21"), false);
  assert.equal(selectDueRecurring([item, prompted], "2026-12-21").length, 1);
});

test("prompt transitions advance, snooze with cap, reject stale taps", () => {
  const item = Object.assign({}, RECURRING_FIXTURE,
    { nextDue: "2027-01-31", snoozes: 2 });

  const logged = planRecurringTransition(item, "log", "2027-01-31", "2027-01-31");
  assert.equal(logged.ok, true);
  assert.equal(logged.logDate, "2027-01-31");
  assert.equal(logged.item.nextDue, "2027-02-28");
  assert.equal(logged.item.lastLogged, "2027-01-31");
  assert.equal(logged.item.snoozes, 0);

  // Late tap after an ignored prompt still logs dated the due date.
  const late = planRecurringTransition(item, "log", "2027-02-03", "2027-01-31");
  assert.equal(late.logDate, "2027-01-31");
  assert.equal(late.item.nextDue, "2027-02-28");

  const skipped = planRecurringTransition(item, "skip", "2027-01-31", "2027-01-31");
  assert.equal(skipped.item.nextDue, "2027-02-28");
  assert.equal(skipped.item.lastLogged, "");

  const snoozed = planRecurringTransition(item, "snooze", "2027-01-31", "2027-01-31");
  assert.equal(snoozed.item.nextDue, "2027-02-01");
  assert.equal(snoozed.item.snoozes, 3);
  assert.equal(snoozed.item.lastPrompted, "2027-01-31");
  // Snoozed log is dated the snoozed date.
  assert.equal(recurringLogDate(snoozed.item, "2027-02-01"), "2027-02-01");
  // Cap reached: no more snoozes.
  assert.equal(planRecurringTransition(
    snoozed.item, "snooze", "2027-02-01", "2027-02-01").ok, false);

  // Stale/already-handled/paused/missing taps write nothing.
  assert.equal(planRecurringTransition(
    logged.item, "log", "2027-01-31", "2027-01-31").ok, false);
  assert.equal(planRecurringTransition(
    Object.assign({}, item, { active: false }),
    "log", "2027-01-31", "2027-01-31").ok, false);
  assert.equal(planRecurringTransition(null, "log", "2027-01-31", "2027-01-31").ok, false);
  assert.equal(planRecurringTransition(item, "bogus", "2027-01-31", "2027-01-31").ok, false);
});

test("recurring callbacks and keyboards stay within 64 bytes", () => {
  assert.equal(buildRecurringCallbackData("recurringList"), "R:list");
  assert.equal(buildRecurringCallbackData("recurringManage"), "R:manage");
  const log = parseCallbackData(
    buildRecurringCallbackData("recurringLog", "abcd1234", "2027-01-31"));
  assert.equal(log.action, "recurringLog");
  assert.equal(log.recurringId, "abcd1234");
  assert.equal(log.dueDate, "2027-01-31");
  assert.equal(parseCallbackData("R:abcd1234:l:20270230"), null);
  assert.equal(parseCallbackData("R:abcd1234:x:20270131"), null);
  assert.equal(parseCallbackData("R:nothex!!:p"), null);
  assert.equal(parseCallbackData("R:day:32"), null);
  assert.equal(parseCallbackData("R:draft:q"), null);
  assert.equal(parseCallbackData("R:draft:m").cadence, "monthly");
  assert.equal(parseCallbackData("R:day:31").day, 31);
  assert.equal(parseCallbackData("R:abcd1234:p").action, "recurringPause");

  const keyboards = [
    buildRecurringKeyboard([RECURRING_FIXTURE], false),
    buildRecurringKeyboard([RECURRING_FIXTURE], true),
    buildRecurringPromptKeyboard(RECURRING_FIXTURE),
    buildRecurringDayKeyboard("monthly"),
    buildRecurringDayKeyboard("weekly")
  ];
  for (const keyboard of keyboards) {
    for (const row of keyboard) {
      for (const button of row) {
        assert.ok(Buffer.byteLength(button.callback_data) <= 64);
        assert.ok(parseCallbackData(button.callback_data), button.callback_data);
      }
    }
  }

  assert.match(buildRecurringMessage([], false), /No recurring items yet/);
  assert.match(buildRecurringMessage([RECURRING_FIXTURE], false), /next due 2027-01-31/);
  assert.match(
    buildRecurringPromptMessage(RECURRING_FIXTURE, "2027-02-02"),
    /due 2027-01-31/
  );
});
