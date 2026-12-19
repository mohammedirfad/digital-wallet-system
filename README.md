# Digital Wallet API

Mini digital wallet system — **Node.js, Express, MongoDB (Mongoose), TypeScript, Zod**.

## Quick start

```bash
npm install
docker compose up -d          # MongoDB replica set (needed for transactions)
cp .env.example .env          # set two DIFFERENT 32+ char JWT secrets
npm run dev                   # http://localhost:5000
npm test                      # unit tests
npm run build && npm start    # production
```
No Docker? Use any MongoDB **replica set** (Atlas free tier works). For a plain standalone `mongod` set `USE_TRANSACTIONS=false` (dev only; a compensating refund is used on failed transfers).

## Swagger UI and browser testing

Start MongoDB and the API using the Quick start steps above, then open:

- Swagger UI: <http://localhost:5000/api-docs>
- OpenAPI JSON: <http://localhost:5000/api-docs/openapi.json>
- Health check: <http://localhost:5000/health>

In Swagger UI, expand **Authentication → POST /auth/register**, choose **Try it out**, and submit a unique email, a letters-and-spaces-only name, and a password of 8–72 characters with uppercase, lowercase, number and special character, plus an optional supported currency. Login also requires a password of at least 8 characters. Then copy the `accessToken` from the response, click **Authorize**, and paste the token (Swagger adds `Bearer` automatically). You can then try **GET /users/me**, **GET /wallet**, deposits, withdrawals, transfers and transaction history. Register a second user to test a transfer. Use `Idempotency-Key` for retryable money requests.

For example, a registration body can be:

```json
{
  "name": "Alice Example",
  "email": "alice@example.com",
  "password": "Str0ng!Pass",
  "currency": "USD"
}
```

The access token is in `data.tokens.accessToken`. A deposit body can be `{"amount": 500, "currency": "USD", "description": "Test deposit"}`. For transfers, provide `recipientEmail`, `recipientWalletNumber`, or both, along with the amount. When both are supplied, they must identify the same recipient or the API returns `400 RECIPIENT_MISMATCH`.

Swagger is an interactive HTTP client, so the API must be running and MongoDB must show as connected at `/health`. The UI loads its presentation files from the Swagger UI CDN; the OpenAPI document and API requests are served by this application.

The CORS policy automatically allows the API's own origin, so Swagger works whether you open it on `localhost` or `127.0.0.1`. Other browser origins still need to be listed in `CORS_ORIGINS` in `.env` (comma-separated); restart the API after changing that setting.

## Architecture

```
src/
  config/        env (Zod-validated), db, supported currencies
  models/        User, Wallet, Transaction (ledger), RefreshToken, FraudAlert
  validators/    Zod schemas (strict: unknown fields rejected)
  middlewares/   authenticate, validate, rateLimiter, errorHandler, notFound, requestId
  controllers/   thin HTTP layer
  services/      business logic: auth, token, wallet, transaction, fraud, exchangeRate
  routes/        versioned routing (/api/v1)
  utils/         AppError, asyncHandler, response, money, logger, transaction helper
tests/           vitest unit tests
```
Request flow: `route → rate limit → authenticate → validate (Zod) → controller → service → model`.
Errors flow to a single `errorHandler`.

## Endpoints (`/api/v1`)

| Method | Path | Auth | Description |
|---|---|---|---|
| POST | /auth/register | – | Register + create wallet (optional `currency`, default USD) |
| POST | /auth/login | – | Returns access + refresh token |
| POST | /auth/refresh | – | Rotate refresh token (body `refreshToken` or httpOnly cookie) |
| POST | /auth/logout | – | Revoke the refresh-token family |
| POST | /auth/logout-all | ✓ | Revoke every session on all devices |
| GET | /users/me | ✓ | Authenticated user + wallet |
| GET | /wallet?currency=EUR | ✓ | Balance (optionally shown converted) |
| PATCH | /wallet/currency | ✓ | Change default currency (balance converted, logged as `CONVERSION`) |
| POST | /transactions/deposit | ✓ | `{amount, currency?, description?}` |
| POST | /transactions/withdraw | ✓ | same body |
| POST | /transactions/transfer | ✓ | `{recipientEmail \| recipientWalletNumber, amount, currency?, description?}` |
| GET | /transactions | ✓ | History: `page, limit, type, direction, from, to` |
| GET | /transactions/:id | ✓ | One transaction (own only) |
| GET | /exchange-rates | ✓ | Current rates (USD base) |
| GET | /health | – | Liveness + DB status |

Money endpoints accept an optional `Idempotency-Key` header (8–64 chars). Repeating the same key with the same operation and request safely replays the successful result without moving money again. Use a **new key for each new deposit, withdrawal, or transfer**. Reusing a key with a different request returns `409 IDEMPOTENCY_KEY_REUSED`.

### Response shapes
```json
{ "success": true, "message": "Funds added", "data": { ... }, "meta": { "pagination": { ... } } }
{ "success": false, "message": "Validation failed", "code": "VALIDATION_ERROR", "errors": [{ "field": "amount", "message": "..." }], "requestId": "..." }
```

| Status | Used for (codes) |
|---|---|
| 400 | VALIDATION_ERROR, INVALID_JSON, INVALID_ID, SELF_TRANSFER, RECIPIENT_MISMATCH, AMOUNT_TOO_SMALL, INVALID_IDEMPOTENCY_KEY |
| 401 | TOKEN_MISSING/MALFORMED/EXPIRED/INVALID/REVOKED, INVALID_CREDENTIALS, INVALID_REFRESH_TOKEN, REFRESH_TOKEN_REUSED |
| 403 | FRAUD_SUSPECTED, ACCOUNT_DISABLED, CORS_FORBIDDEN |
| 404 | RECIPIENT_NOT_FOUND, TRANSACTION_NOT_FOUND, WALLET_NOT_FOUND, ROUTE_NOT_FOUND |
| 409 | EMAIL_TAKEN, DUPLICATE_RESOURCE, WALLET_CONCURRENT_MODIFICATION, IDEMPOTENCY_KEY_REUSED |
| 413 | PAYLOAD_TOO_LARGE |
| 422 | INSUFFICIENT_FUNDS, DAILY_LIMIT_EXCEEDED, WALLET_INACTIVE |
| 423 | ACCOUNT_LOCKED |
| 429 | RATE_LIMIT_EXCEEDED (with `Retry-After`) |
| 503 | SERVICE_UNAVAILABLE (DB unreachable) |
| 500 | INTERNAL_ERROR (details hidden, logged with requestId) |

## Key design decisions

**Money correctness**
- Amounts stored as **integer minor units** (no float errors); input limited to 2 decimals.
- Balance changes use **atomic conditional updates** (`balance >= amount` + `$inc`), so balance can't go negative under concurrency.
- Transfers debit + credit + both ledger rows inside a **MongoDB transaction**.
- Immutable **ledger**: each transfer writes a `TRANSFER_OUT` (debit) and `TRANSFER_IN` (credit) row sharing a `reference`, with `balanceAfter`, original amount/currency and rate used.

**Auth & token security**
- Access token (15 min, HS256, pinned algorithm, issuer + audience + `typ` claim) and refresh token (7 d, separate secret).
- Refresh tokens are **hashed in DB, one-time use (rotation)**; presenting an already-used one **revokes the whole family** (theft detection). Concurrent refreshes are race-safe via atomic claim.
- `authenticate` checks header format, signature/expiry, token type, user exists/active, and `tokenVersion` (logout-all instantly invalidates access tokens).
- bcrypt (cost 12), strong password policy, generic login errors + dummy hash (no enumeration by message/timing), account lock after 5 failed logins.

**API security**: helmet, strict CORS allow-list, 10kb body limit, NoSQL-injection sanitising, HPP, Zod `.strict()` (no mass assignment), redacted logs, request IDs, graceful shutdown.

**Multi-currency**: wallet has a default currency; requests may specify another `currency` and are converted using USD-based rates. Transfers between wallets of different currencies convert for each side. Rates come from `EXCHANGE_RATE_API_URL` (cached, 3 s timeout) and fall back to static rates in `config/currencies.ts`.

**Limits & fraud** (all in USD equivalent, configurable via env)
- Daily limit: 10,000 USD/UTC-day across deposits, withdrawals and outgoing transfers.
- Velocity rule: > `FRAUD_MAX_TXNS` (10) transactions in `FRAUD_WINDOW_MINUTES` (10) → blocked.
- High-value burst: `FRAUD_MAX_HIGH_VALUE` (3) transactions ≥ 2,000 USD in the window → blocked.
- Blocks return 403 `FRAUD_SUSPECTED` and persist a `FraudAlert` document.

**Rate limiting**: per IP (global + stricter on auth), per user per minute (60) and per hour (1000), plus 10/min on money endpoints. Standard `RateLimit` headers returned.

## Known limitations / production notes
- Rate limiter uses an in-memory store; use `rate-limit-redis` when running multiple instances.
- Limit/fraud checks run just before the DB transaction, so two truly simultaneous requests could slightly exceed the daily limit; fix with a per-user counter document updated inside the transaction.
- Deposits are simulated (no payment gateway). No admin/freeze endpoints; `Wallet.status` supports `frozen`.

## Example flow
```bash
curl -X POST localhost:5000/api/v1/auth/register -H 'Content-Type: application/json' \
  -d '{"name":"Alice","email":"alice@example.com","password":"Str0ng!Pass","currency":"USD"}'

curl -X POST localhost:5000/api/v1/transactions/deposit -H "Authorization: Bearer $TOKEN" \
  -H 'Idempotency-Key: dep-0001-abcdef' -H 'Content-Type: application/json' -d '{"amount":500}'

curl -X POST localhost:5000/api/v1/transactions/transfer -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' -d '{"recipientEmail":"bob@example.com","amount":50,"currency":"EUR"}'

curl "localhost:5000/api/v1/transactions?page=1&limit=10&direction=debit" -H "Authorization: Bearer $TOKEN"
```
