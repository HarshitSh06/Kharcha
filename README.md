# Kharcha

A personal finance PWA for India: UPI payments are captured automatically from SMS and app notifications, cash has its own wallet ledger, and an AI provider (OpenAI or Gemini, your choice) sorts everything into categories. INR with `en-IN` formatting throughout (`₹1,25,400.00`), Apple-style Liquid Glass UI, installable and offline-tolerant.

**Stack:** Next.js 15 (App Router) · TypeScript · Tailwind CSS 4 · Prisma (SQLite by default, PostgreSQL ready) · Zod · Capacitor (Android bridge)

---

## Quick start

```bash
npm install
cp .env.example .env                 # then fill in ENCRYPTION_KEY (see below)
npx prisma db push                   # creates the SQLite database
npm run dev                          # http://localhost:3000
```

Generate the encryption key (it protects API keys and the sync token at rest):

```bash
openssl rand -base64 32
```

Run the unit tests (parser + dedupe rules): `npm test`

### Environment

| Variable | Needed | Purpose |
|---|---|---|
| `DATABASE_URL` | yes | `file:./dev.db` for SQLite, or a PostgreSQL URL |
| `ENCRYPTION_KEY` | yes | 32 bytes, base64. AES-256-GCM for stored API keys and the ingest token |
| `APP_PASSCODE` | strongly recommended once deployed | Gates the whole UI (the webhook uses its own token) |
| `SESSION_SECRET` | optional | Cookie signing secret (defaults to `ENCRYPTION_KEY`) |
| `OPENAI_API_KEY` / `GEMINI_API_KEY` | optional | Alternative to saving keys in Settings |
| `NEXT_PUBLIC_APP_URL` | optional | Public URL shown on the UPI Sync screen |
| `RECEIPTS_DIR` | optional | Receipt photo folder (needs a persistent disk) |
| `CAP_SERVER_URL` | Android only | The deployed URL the Android shell loads |

### PostgreSQL

In `prisma/schema.prisma` change `provider = "sqlite"` to `"postgresql"`, set `DATABASE_URL`, then `npx prisma migrate dev`. Enums are stored as strings and tags as JSON text, so no other change is needed.

---

## How payments get in

Browsers cannot read SMS or system notifications (OS sandboxing; the Web has no API for it), so capture happens on the phone and is forwarded to a webhook. Three routes feed the same pipeline:

```
 Android shell / Tasker / MacroDroid / iOS Shortcuts ──► POST /api/upi/ingest  (Bearer token)
 Paste modal, screenshot upload, Android "Share to Kharcha" ──► /api/upi/paste, /api/share
                                   │
                                   ▼
        exact-repeat guard → stage 1 regex parser → (low confidence?) stage 2 LLM
                                   │
                    dedupe/merge (UTR, or amount + time window + different source app)
                                   │
              rule → your saved merchant rule → AI classifier → transaction + log row
```

### Webhook contract

```
POST /api/upi/ingest
Authorization: Bearer <token>        (or x-api-key: <token>)
Content-Type: application/json

{ "text": "You paid ₹180 to Blinkit",
  "packageName": "com.google.android.apps.nbu.paisa.user",   // optional
  "sender": "AX-HDFCBK",                                      // optional, SMS header
  "title": "Google Pay",                                      // optional
  "receivedAt": 1765360000000 }                               // optional, epoch ms or ISO
```

- `text/plain` bodies work too (`?package=` and `?sender=` query params), for Tasker-style tools.
- Batch: `{ "messages": [ … up to 50 … ] }`.
- Responses: `200 {status: CREATED | MERGED | DUPLICATE | IGNORED}`, `422 FAILED` (unparseable), `401` bad token, `429` rate limited.
- Settings → UPI Sync shows the URL, a copyable/regenerable token, a test simulator with GPay/PhonePe/HDFC/SBI/credit/ATM samples (preview-only or real), and the last 25 ingestion logs.

### Parser (`src/lib/parsers/upiParser.ts`)

- **Stage 1 (regex)** extracts amount, direction, counterparty, 12-digit UTR, app (GPay/PhonePe/Paytm/BHIM/Bank SMS), bank, account suffix and timestamp (IST). It skips OTPs, collect requests, failures and promos, ignores "Avl Bal" figures, and scores confidence 0–1.
- **Stage 2 (LLM)** only runs when confidence is under 0.7. Phone and card numbers are masked first. Regex results always win where they exist; the LLM only fills gaps.
- Covered formats: HDFC, SBI, ICICI, Axis, Kotak, Paytm/PhonePe/GPay/BHIM notifications, ATM withdrawals and card spends. Add new bank shapes by adding a case to `src/lib/parsers/upiParser.test.ts`, then a pattern.

### Deduplication (`src/lib/dedupe.ts`)

The same payment often arrives as a GPay notification *and* a bank SMS. They merge when the UTR + direction match, or when there's no conflicting UTR, the amount and direction match, they're within 10 minutes (24 hours if one side only has a date) and they come from **different** source apps. The same app twice without a UTR is treated as two payments. A database unique constraint on `(upiRefId, direction)` closes the race when two copies arrive simultaneously.

### Cash wallet

- Cash spent, cash received, ATM withdrawal and balance adjustment, from the floating **+** button (numeric keypad, merchant/note, category, receipt photo).
- Balance = cash credits − cash debits. **Adjust** records the variance between your ledger and the cash you counted. It is shown separately and excluded from spending/income totals.
- **ATM withdrawals** are two linked legs (bank debit, cash credit), both excluded from totals, so spending is never double-counted. Whichever leg arrives first, the other links to it.
- Entries made offline are queued on the phone and synced idempotently (`clientId`) when you're back online. Receipt photos need a connection.

### AI classification (`src/lib/ai/classifier.ts`)

OpenAI (strict JSON schema) and Gemini (`responseSchema`) behind one interface; every response is validated with Zod and returned in this shape:

```json
{ "category": "Food & Dining | Groceries | Transport | Bills & Utilities | Shopping | Entertainment | Health | Transfers | Education | Other",
  "subcategory": "string", "normalizedMerchant": "string", "confidence": 0.0, "tags": ["string"] }
```

Order of precedence: your saved merchant rule → built-in merchant rules → AI. Correcting a category offers to remember it for that merchant. Pick the provider and model in Settings → AI classification (model list is editable; the presets are suggestions, so use whatever your account supports), paste a key, press **Test**. Keys are AES-256-GCM encrypted and never returned to the browser.

---

## Android bridge (SMS + notification capture)

```bash
npm i
CAP_SERVER_URL=https://your-deployed-app npx cap add android   # appId app.kharcha.glass
npm run android:patch      # copies Java sources, patches manifest + build.gradle
npm run android:sync
npm run android:open       # build and install from Android Studio
```

Then open **Settings → UPI Sync** inside the app and tap *Link*, then grant *Notification access* and *SMS*. What the bridge does:

- `UpiNotificationListener` reads notifications only from an allow-list of UPI/bank apps, and only if they contain an amount.
- `UpiSmsReceiver` forwards only messages from business sender headers (e.g. `AX-HDFCBK`, never phone numbers) that contain an amount. OTP-only and personal messages never leave the phone.
- Delivery goes through WorkManager: survives restarts, retries with backoff when offline, 8 attempts max.
- The Google Play Store restricts SMS permissions, so treat this as a personal/sideloaded build.
- Prefer no custom app? Tasker/MacroDroid can POST to the same webhook; on iPhone use a Shortcuts "message received" automation or share the message to Kharcha.

---

## Security notes

- `/api/upi/ingest` is the only public endpoint: bearer token (constant-time compare), 120 req/min/IP, 4 KB per message. Rotate the token in UPI Sync whenever a phone is lost.
- Set `APP_PASSCODE` before exposing the app; it signs an HttpOnly cookie, rate-limits attempts, and **Lock now** also clears the offline page cache.
- Serve over HTTPS (service workers, clipboard and the Android bridge all require it).
- SMS/notification text is untrusted. It reaches the LLM only inside delimited data blocks, and the model output is constrained to a schema and an enum, so a malicious message can't change behaviour beyond a wrong category.
- CSV export neutralises spreadsheet-formula injection. Receipt filenames are server-generated and validated before reads.
- The in-memory rate limiter is per-process. Put a shared limiter in front if you run several instances.

## Project map

```
prisma/schema.prisma                 Transaction, IngestionLog, MerchantRule, AppSettings
src/lib/parsers/upiParser.ts         two-stage parser (+ .test.ts)
src/lib/dedupe.ts                    pure merge rules (+ .test.ts)
src/lib/ingest.ts                    parse → dedupe/merge → classify → log
src/lib/cash.ts                      wallet balance, ATM linking, adjustments
src/lib/ai/{classifier,service,rules,categories}.ts
src/app/api/…                        ingest, cash, transactions, ai, unlock, export, share
src/components/…                     Liquid Glass UI, quick-add drawer, paste modal, UPI sync
public/{manifest.json,sw.js}         PWA (shortcuts, share target, offline cache)
android-native/ + scripts/           Capacitor plugin sources + one-shot patcher
```

## Known limits

- Amounts are stored as 32-bit integer paise, so a single transaction is capped at ₹2 crore.
- Single-user by design (one database, one passcode). Multi-user would need an auth layer and a `userId` on every table.
- Bank SMS formats vary; if one isn't recognised it falls back to the LLM (when configured) or is logged as *Failed* in UPI Sync so you can see exactly what to add.
