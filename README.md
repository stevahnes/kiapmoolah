# Kiap Moolah

AI Telegram budget bot for Singapore spending. Send it an expense as text
("Kopi $1.50 DBS Visa") or a PayNow/bank screenshot; it parses the amount,
merchant, payment method and budget bucket with OpenAI, appends a row to a
Google Sheet, and replies with the remaining budget and daily quota for that
bucket, plus buttons to reclassify, confirm, undo, or look up the merchant's
MCC. A daily 8am summary reports Needs/Wants/Investments remaining. Commands: `/today`, `/summary`, `/undo`, `/help`.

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
   which returns strict-schema JSON: `subcategory`, `amount`,
   `description`, `merchant`, `payment_method`, `confidence`, `date`,
   `currency`. `gpt-4o-mini` shuts down on 14 Jan 2027; Luna is its named
   replacement.
4. The expense is appended to the tracker tab under a script lock, and the
   reply message carries inline buttons (reclassify / confirm / undo / MCC)
   that act on that row via callback queries.
5. Budget stats come from a dashboard tab; the daily summary is a
   time-driven trigger (`sendDailySummary`).

Buckets are exactly three: `Variable Monthly Needs`,
`Variable Monthly Wants`, `Variable Investments`.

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

Dashboard tab is read positionally: column B holds the bucket name, column E
the remaining amount for that bucket, and column F a numeric quota value
(its presence enables the daily-quota line in replies). Keep those columns
where they are, or update `getSubcategoryStats` to match.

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
7. Dates, quota math and the summary trigger are pinned to Asia/Singapore
   in code (`TIME_ZONE`); the project timezone no longer matters.
8. Send `/start` to the bot, then a test expense, and check the sheet.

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

## Development

Pure helpers (message formatting, field extraction, MCC formatting, keyboard
layout) are covered by Node's built-in test runner — no dependencies:

```sh
npm test
```

CI runs the same command on every push to `main` and every pull request.
Apps Script APIs (Sheets, UrlFetch, LockService) are not exercised by the
tests; verify those paths against a test sheet and a test bot before
deploying to the live one.

## Known limitations

See [issue #1](https://github.com/stevahnes/kiapmoolah/issues/1) for the
full audit. Remaining structural item: buttons still address rows by
position (mitigated by a row fingerprint that refuses to act on a shifted
row), and merchant/MCC are not stored in the sheet. Both need new sheet
columns, tracked in issue #1 as H2.
