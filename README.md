# Kiap Moolah

AI Telegram budget bot for Singapore spending. Send it an expense as text
("Kopi $1.50 DBS Visa"), several expenses in one bulk message, or a
PayNow/bank screenshot; it parses the amount,
merchant, payment method, budget bucket and category with OpenAI, appends a row to a
Google Sheet, and replies with the remaining budget and daily quota for that
bucket, plus buttons to reclassify, edit any field, confirm, undo, or look up the
merchant's MCC. A daily 8am summary reports Needs/Wants/Investments
remaining. Commands: `/budget`, `/today`, `/summary`, `/recent`, `/edit`,
`/templates`, `/t <name>`, `/recurring`, `/again`, `/undo`, `/help`.

The whole bot is one Google Apps Script file: [`kiapmoolah.gs`](kiapmoolah.gs).
There is no server to run; Telegram delivers messages to the Apps Script web
app via webhook.

Audit findings and planned improvements are tracked in
[issue #1](https://github.com/stevahnes/kiapmoolah/issues/1).

## How it works

1. Telegram POSTs each update to the Apps Script web app (`doPost`).
2. The webhook secret (query parameter) and the sender's chat ID allowlist
   are checked before anything else happens.
3. Text, or a downloaded photo, goes to OpenAI (`gpt-6-luna`, with
   `reasoning_effort: "none"` so extraction spends no thinking tokens)
   which returns strict-schema JSON with an `expenses` array; each entry
   has `subcategory`, `category`, `amount`, `description`, `merchant`,
   `payment_method`, `confidence`, `date`, `currency`. `gpt-4o-mini`
   shuts down on 14 Jan 2027; Luna is its named replacement.
4. A single expense is appended to the tracker tab under a script lock
   with a UUID transaction ID, and the reply message carries inline
   buttons (reclassify / edit / confirm / undo / MCC) that find the row
   by transaction ID via callback queries. Older row-number buttons
   already in chats still work, guarded by a row fingerprint. An MCC
   lookup persists the MCC to the row.
5. Bulk logging: several expenses in one message, one per line or
   comma/semicolon-separated ("Kopi 1.50, Grab 12.30 DBS Visa"), up to
   10 entries. A payment method or date mentioned once applies to all
   entries unless overridden. Nothing is written until the preview is
   confirmed: the preview lists each entry with bucket/category, totals
   by bucket, duplicate warnings, and per-entry Edit/Remove buttons
   (same field edits as a logged expense, applied to the preview).
   Confirm all validates every entry and appends all rows under one
   lock sharing a Batch ID in column K, or writes nothing if an entry
   still needs fixing. The summary message has Undo batch, which
   deletes exactly that batch's rows and refuses if they have changed.
   Previews expire after 5 minutes; a fresh expense or command does not
   swallow the preview, and `/cancel` cancels it. A receipt photo is
   one entry at its total, never split into line items.
6. Editing: tap **Edit** on a logged-expense message, or send `/recent`
   (alias `/edit`) and tap an entry from the paginated list. Amount has
   -1/+1/custom, bucket and category are button choices, and description,
   date, payment method and merchant use a ForceReply prompt. Prompts
   expire after 5 minutes; only a reply to the prompt counts as the new
   value, anything else (a command, a photo, a fresh expense) cancels the
   prompt and is handled normally. `/cancel` cancels explicitly. Every
   edit re-checks the transaction ID, row fingerprint and previous value
   under lock before writing, then updates the original message in place
   with a before -> after note and refreshed budget.
7. Budget stats come from a dashboard tab; the daily summary is a
   time-driven trigger (`sendDailySummary`) and includes a pace line
   for Needs/Wants.
8. `/budget` shows the month per bucket: budget, spent, remaining,
   percent used, pace versus the elapsed month, projected month-end
   spend at the current pace (withheld on day 1-2, where it would be
   noise), days left and safe daily spend, plus a category breakdown
   for the month (blank category shows as Uncategorized, so historical
   rows never distort a real category). Today/Week/Month/Refresh
   buttons switch views in the same message; the week runs Monday to
   Sunday. Month elapsed is labelled separately from each bucket's
   percent used. A bucket's monthly budget comes from an explicit
   `Monthly Budget` column on the dashboard when present (see Sheet
   layout), so overspend shows as over by $X at over 100% and an
   exactly-used bucket shows 100% fully utilized. Without that column
   the budget is derived as dashboard remaining plus this month's
   tracker spend, which cannot see past a remaining formula clamped
   at 0: such a bucket is labelled at/over budget (≥100%, over amount
   unknown), and a $0 remaining / $0 spent bucket is labelled fully
   utilized or budget not tracked with pace n/a, never unused.
9. Quick templates and repeat-last: tap **Save template** on a logged
   expense (or an entry opened from `/recent`) and reply with a name.
   Templates live in their own sheet tab (`Templates` by default,
   `TEMPLATES_TAB` Script Property to rename), auto-created with headers
   on first save, so no manual sheet change is needed and tracker/
   dashboard tabs are never touched. A sheet tab was chosen over Script
   Properties JSON so templates stay visible and editable in Sheets.
   Cap is 20; names are unique case-insensitively and re-saving a name
   updates that template. Log one by tapping it in `/templates`, sending
   `/t <name>`, or sending just the exact name; anything with extra words
   or an amount is a normal expense parse, never hijacked. The manage
   view in `/templates` deletes templates. **Repeat** on a logged
   message, or `/again` (alias `/repeat`), logs the most recent entry
   again today; if that row came from a bulk batch, only that single
   entry repeats. Template and repeat logs get a fresh transaction ID,
   blank MCC/batch, the usual confirmation buttons, and budget alerts.
10. Recurring prompts: tap **Make recurring** on a logged expense (or an
   entry opened from `/recent`), reply with a name, then pick Monthly or
   Weekly and the day. `/recurring add <template name>` starts from a
   saved template instead. Items live in their own sheet tab
   (`Recurring` by default, `RECURRING_TAB` Script Property to rename),
   auto-created with headers on first save, mirroring templates; a
   separate tab keeps template rows simple and pause/next-due state
   independent. Cap is 20; names are unique case-insensitively and
   re-saving a name updates that item. The first due date is the first
   occurrence strictly after today, so making today's expense recurring
   does not immediately re-prompt for it. Monthly day 31 clamps to
   month-end (28 Feb, 29 in a leap year) and returns to 31 the next
   month. Prompting piggybacks the existing daily 8am
   `sendDailySummary` trigger (no extra trigger; `setupDailyTrigger()`
   already removes existing ones before creating its single trigger):
   on or after the due date each item prompts **Log it / Skip /
   Snooze 1 day**. Log writes the entry dated the due date (the snoozed
   date when snoozed) with the usual confirmation buttons and budget
   alerts, and advances the schedule; Skip advances without logging;
   Snooze moves the due date to tomorrow, at most 3 times per cycle.
   An ignored prompt re-prompts the next day, but a same-day rerun
   never double-prompts. Buttons carry the item ID plus the due date
   they were issued for, so stale or double taps fail safe and write
   nothing. `/recurring` lists items with next due dates; the manage
   view pauses/resumes and deletes. `sendRecurringPrompts()` can be run
   manually from the Apps Script editor to smoke-test the prompt path.
11. Budget alerts: when a log, bulk confirm or edit pushes a bucket
   across 80%, 90% or 100% of its monthly budget, an alert line is
   appended to the confirmation showing percent used and remaining or
   over amount. Each threshold fires once per bucket per month (state
   in Script Properties, keyed by month); dipping below and
   re-crossing does not re-fire, and being already above a threshold
   does not spam on deploy. Jumping several thresholds at once alerts
   once, at the highest.

Buckets are exactly three: `Variable Monthly Needs`,
`Variable Monthly Wants`, `Variable Investments`. Category is a second,
independent dimension (what the money was for): `Food & Drink`,
`Groceries`, `Transport`, `Shopping`, `Entertainment`, `Health`, `Home`,
`Bills & Utilities`, `Travel`, `Education`, `Gifts & Social`,
`Investments`, `Other`. Chicken rice is Needs + Food & Drink; a tasting
menu is Wants + Food & Drink.

## Sheet layout

Tracker tab, one expense per row, header in row 1:

| Column | Contents |
| --- | --- |
| A | Date (`yyyy-MM-dd`) |
| B | Subcategory (one of the three buckets) |
| C | Amount |
| D | Description |
| E | Source (`Telegram Bot`) |
| F | Payment method |
| G | Category (one of the thirteen categories above) |
| H | Merchant |
| I | MCC (filled in when an MCC lookup succeeds) |
| J | Transaction ID (UUID, stable identity for buttons) |
| K | Batch ID (shared by bulk-logged entries; blank for single entries) |

Columns G-K are append-only schema v2; A-F are unchanged so dashboard
formulas keep working. Historical rows keep blank category/merchant/MCC/
batch; `setupSchemaV2()` (below) backfills only their transaction IDs.

Templates tab (auto-created on first template save): name, amount,
description, bucket, category, payment method, merchant, template ID.
Editing it by hand is fine; keep names unique.

Recurring tab (auto-created on first recurring save): name, amount,
description, bucket, category, payment method, merchant, cadence
(`monthly`/`weekly`), day (day of month 1-31, or weekday 0=Sunday to
6=Saturday), next due, last prompted, last logged, active
(`TRUE`/`FALSE`), snoozes, recurring ID. Editing it by hand is fine;
keep names unique and dates as `yyyy-MM-dd`.

Dashboard tab is read positionally: column B holds the bucket name, column E
the remaining amount for that bucket, and column F a numeric quota value
(its presence enables the daily-quota line in replies). Keep those columns
where they are, or update `getSubcategoryStats` to match.

Add one column anywhere on the dashboard with the header exactly
`Monthly Budget`, and fill in each bucket row's monthly allocation
(e.g. Needs, Wants and Investments amounts for the month). The header is
detected by name (`Monthly Budget`, `Budget`, `Allocated` or `Allocation`
also work; `Daily Quota`/`Daily Budget` stay the daily quota and
`Budget Remaining` stays remaining). With it, `/budget`, budget alerts and
remaining amounts use the explicit allocation and can go negative when a
bucket is overspent. Without it, the bot falls back to deriving the budget
from remaining plus tracker spend and labels clamped buckets at/over or
fully utilized/not tracked instead of inventing exact figures.

## Setup

1. Create a Telegram bot with BotFather and note the bot token.
2. Create the Google Sheet with tracker and dashboard tabs as above.
3. Create an Apps Script project, paste in `kiapmoolah.gs`, and fill in the
   configuration block at the top:
   - `TELEGRAM_BOT_TOKEN`, `OPENAI_API_KEY`
   - `OPENAI_MODEL` (optional Script Property) — defaults to
     `gpt-6-luna`. If this property is still set to `gpt-4o-mini` or
     another retiring model, update it to `gpt-6-luna` or delete it so
     the new default applies; the code default cannot override a stale
     property.
   - `SPREADSHEET_ID`, `DASHBOARD_TAB`, `TRACKER_TAB`
   - `WEBHOOK_SECRET` — a long random string you invent
   - `ALLOWED_CHAT_IDS` — your Telegram chat ID(s); everyone else is ignored
   - `MCC_API_URL` — MCC lookup endpoint; the merchant query is appended to
     this URL, so it should end ready to receive a query value
   - `WEBAPP_URL` — filled in after step 4
4. Deploy as a web app (execute as you; access: anyone, since Telegram must
   reach it — the webhook secret and chat allowlist are the gate). Copy the
   web app URL into `WEBAPP_URL` and redeploy.
5. Run `setTelegramWebhook()` once from the editor to register the webhook.
6. Run `setupDailyTrigger()` once to install the 8am summary trigger.
7. Run `setupSchemaV2()` once from the editor to set the G-K headers and
   backfill transaction IDs for existing rows. It never overwrites
   existing values and is safe to re-run; it logs counts only.
8. Dates, quota math and the summary trigger are pinned to Asia/Singapore
   in code (`TIME_ZONE`); the project timezone no longer matters.
9. Send `/start` to the bot, then a test expense, and check the sheet.

## Security notes

- **This repository is public. Never commit real tokens, keys, sheet IDs,
  chat IDs or the webhook secret.** The config block in the repo holds
  placeholders only; real values live in the deployed Apps Script copy.
- The webhook secret travels in the webhook URL query string because Apps
  Script cannot read Telegram's `secret_token` header. Treat the full
  webhook URL as a secret.
- Expense text and screenshots are sent to OpenAI for parsing, and merchant
  names to the MCC lookup service. Merchant names and API error bodies also
  appear in Apps Script execution logs.
- Rotating anything: change the value in the deployed script, redeploy, and
  re-run `setTelegramWebhook()` if the webhook secret or URL changed.

## Development and CI/CD

Tests use Node's built-in test runner, no runtime dependencies:

```sh
npm ci
npm test
```

CI runs `npm test` on every pull request and push to `main`. CD deploys
to Google Apps Script with [clasp](https://github.com/google/clasp) from
GitHub Actions, gated by the `production` environment so a human approves
each production deploy. The workflow lives in
`.github/workflows/deploy.yml` and supersedes the older test-only
`ci.yml`.

**Current state:** the Actions deploy job is enabled and working. The
`CLASPRC_JSON` secret must hold the contents of `~/.clasprc.json` (the
OAuth credential from `clasp login`), not `.clasp.json` (the project
config, which the workflow generates itself from `SCRIPT_ID`).

### One-time setup

1. Enable the Apps Script API at
   <https://script.google.com/home/usersettings>.
2. `npm ci && npx clasp login` and authorise your Google account.
3. Copy `.clasp.json.example` to `.clasp.json` (gitignored) and set
   `scriptId` from Apps Script editor, Project Settings, IDs.
   Or run `npx clasp clone <SCRIPT_ID>` in a scratch folder to confirm
   the ID. Never commit `.clasp.json` or `.clasprc.json`.
4. Confirm the existing web app deployment ID with
   `npx clasp list-deployments`. CD updates that deployment in place
   (`clasp deploy --deploymentId ...`), so the web app URL and Telegram
   webhook never change. Never deploy without `--deploymentId`; that
   creates a new URL and strands the webhook.
5. Migrate config to Script Properties: fill real values in the deployed
   script once, run `setupFromConfig()` from the editor, check the log
   lists every property as set, then restore placeholders in source.
   Or set each property manually under Project Settings, Script
   Properties. Required: `TELEGRAM_BOT_TOKEN`, `OPENAI_API_KEY`,
   `WEBAPP_URL`, `SPREADSHEET_ID`, `WEBHOOK_SECRET`, `ALLOWED_CHAT_IDS`,
   `DASHBOARD_TAB`, `TRACKER_TAB`, `MCC_API_URL`.
6. GitHub repo, Settings, Secrets and variables, Actions:
   - Secret `CLASPRC_JSON`: full contents of `~/.clasprc.json` after
     `clasp login`. This is a Google OAuth credential; treat it like a
     password and rotate by re-running `clasp login` and replacing it.
   - Variable `SCRIPT_ID`: the Apps Script project ID.
   - Variable `DEPLOYMENT_ID`: the existing web app deployment ID.
7. GitHub repo, Settings, Environments: create `production`, add
   yourself as required reviewer, and limit deployment branches to
   `main`.
8. Branch protection on `main`: require a pull request, require the
   `test` status check, block force pushes and deletions.

### Deploying

Merge to `main` (or run the workflow manually), then approve the
`production` environment prompt: Actions runs tests, `clasp push`, then
updates the existing deployment in place.

Local equivalent, if Actions is unavailable:

```sh
git checkout main && git pull
DEPLOYMENT_ID=<id> npm run deploy
```

After the first CD deploy, send `/start` and a $0 test expense in
Telegram and check the sheet. Re-run `setTelegramWebhook()` and
`setupDailyTrigger()` from the editor only if the webhook URL/secret or
trigger setup changes; routine deploys do not need them.

`appsscript.json` pins the manifest: Asia/Singapore timezone, V8,
web app executing as the deployer with anonymous access (Telegram cannot
sign in; the webhook secret and chat allowlist are the gate), and only
the Sheets, external-request and trigger scopes the code uses.
`.claspignore` ensures only `kiapmoolah.gs` and `appsscript.json` are
pushed; tests and docs stay in GitHub.

## Known limitations

See [issue #1](https://github.com/stevahnes/kiapmoolah/issues/1) for the
full audit and [issue #13](https://github.com/stevahnes/kiapmoolah/issues/13)
for quality-of-life improvements. Schema v2 (columns G-K) resolves the
audit's H2 once deployed and `setupSchemaV2()` has been run: buttons
address rows by transaction ID, and merchant/MCC are stored. Historical
rows have blank category/merchant/MCC unless filled in by hand.
