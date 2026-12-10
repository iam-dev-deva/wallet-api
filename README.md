# Wallet API
Live demo: https://wallet-api-q3mb.onrender.com (docs at /docs/)
The live demo's data may reset on restart; run locally for persistence

A Node.js wallet service that stores balances in integer paise (100 paise per
rupee). It uses Node.js 22+, Express, and SQLite via better-sqlite3.

## Install and run

```bash
npm ci && npm start
```

On Windows PowerShell 5.1, run `cmd /c "npm ci && npm start"`.

The API defaults to `http://localhost:3000` and stores data in `wallet.sqlite`
so balances survive a restart. Set `PORT` or `WALLET_DB_PATH` in `.env` or in
your shell. Shell values take precedence.

## Tests

Run `npm test` after installing dependencies. Five HTTP tests use isolated
in-memory databases and cover account creation and reads, successful and
refused transfers, idempotency, and balance conservation across 50 concurrent
HTTP requests to one server.

## Endpoints

[Swagger UI](http://localhost:3000/docs/) / [OpenAPI JSON](http://localhost:3000/openapi.json)

| Method | Path | Purpose | Success | Expected errors |
|---|---|---|---|---|
| GET | `/` | Check that the server is running | 201 | — |
| POST | `/accounts` | Create an account with an optional JSON `name` | 201 | 400 |
| GET | `/accounts` | List accounts | 200 | — |
| GET | `/accounts/:id` | Read an account | 200 | 400, 404 |
| GET | `/accounts/:id/balance` | Read a balance | 200 | 400, 404 |
| POST | `/accounts/:id/deposits` | Deposit `{ "amountPaise": 1000 }` | 200 | 400, 404, 409 |
| POST | `/transfers` | Transfer `{ fromAccountId, toAccountId, amountPaise }` | 200 | 400, 404, 409, 422 |

Amounts must be positive safe integers, and transfers require different
accounts. Errors have an `error` field. `409 BALANCE_LIMIT_EXCEEDED` means the
receiving balance would exceed the safe integer limit. `422 INSUFFICIENT_FUNDS`
means the sender cannot cover the transfer.

### Idempotency

Send an optional `Idempotency-Key` with `POST /transfers`. Reusing a key
returns the stored status and body without moving money again, even if the
request fields change. Use a fresh key for each new transfer.

### Example (PowerShell)

```powershell
$base = 'http://localhost:3000'

$sender = curl.exe -fsS -X POST "$base/accounts" | ConvertFrom-Json
$recipient = curl.exe -fsS -X POST "$base/accounts" | ConvertFrom-Json
curl.exe -fsS "$base/accounts"
curl.exe -fsS "$base/accounts/$($sender.id)"

@{ amountPaise = 1000 } | ConvertTo-Json -Compress |
  curl.exe -fsS -H 'Content-Type: application/json' --data-binary '@-' "$base/accounts/$($sender.id)/deposits"

$key = [guid]::NewGuid().ToString()
@{ fromAccountId = $sender.id; toAccountId = $recipient.id; amountPaise = 400 } |
  ConvertTo-Json -Compress |
  curl.exe -fsS -H 'Content-Type: application/json' -H "Idempotency-Key: $key" --data-binary '@-' "$base/transfers"

curl.exe -fsS "$base/accounts/$($sender.id)/balance"
curl.exe -fsS "$base/accounts/$($recipient.id)/balance"
```

### Example (Bash)

```bash
BASE=http://localhost:3000
SENDER=$(curl -fsS -X POST "$BASE/accounts" | node -pe 'JSON.parse(require("node:fs").readFileSync(0, "utf8")).id')
RECIPIENT=$(curl -fsS -X POST "$BASE/accounts" | node -pe 'JSON.parse(require("node:fs").readFileSync(0, "utf8")).id')
KEY=$(node -p 'require("node:crypto").randomUUID()')

curl -fsS "$BASE/accounts"
curl -fsS "$BASE/accounts/$SENDER"
curl -fsS -H 'Content-Type: application/json' -d '{"amountPaise":1000}' "$BASE/accounts/$SENDER/deposits"
curl -fsS -H 'Content-Type: application/json' -H "Idempotency-Key: $KEY" \
  -d "{\"fromAccountId\":$SENDER,\"toAccountId\":$RECIPIENT,\"amountPaise\":400}" "$BASE/transfers"

curl -fsS "$BASE/accounts/$SENDER/balance"
curl -fsS "$BASE/accounts/$RECIPIENT/balance"
```

Both examples leave 600 paise with the sender and 400 with the recipient.

## Design decisions

- Integer paise avoids rounding errors in decimal currency arithmetic.
- Transfers check both accounts, debit with a conditional SQL update, and
  credit in the same SQLite transaction. A failed credit rolls back the debit.
- Wallet rules live in `src/services/wallet.service.js`. HTTP routes handle
  requests and responses.

## How I built it

I asked Codex to propose a plan before writing code, then asked it to explain
integer paise, concurrent overdraft prevention, and rollback if the credit fails.
I specified `422` for insufficient funds and later removed account update and
delete routes.

## What I skipped

- Testing contention between separate database connections or processes. The
  concurrency test sends HTTP requests to one server using synchronous SQLite.
- Authentication, rate limiting, account listing pagination, and account closing
  or freezing.

## One thing I'd change

I'd add an append-only ledger. A deposit would add one credit entry, and a transfer would add a debit and a credit in the same transaction. Deriving
balances from the entries would give every change an audit trail.
