# Changelog

All notable changes to `excalidraw-paymos` are documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.0.0] - 2026-12-19

### Added
- Initial release of `paymos-payment-flows.excalidrawlib` (Excalidraw Library v2 JSON) containing 6 grouped, standalone architecture diagram components:
  1. **Hosted Checkout Flow** (`POST api.paymos.io/v1/invoices`, `checkout.paymos.io/invoice/{id}` / `pay.paymos.io/i/{id}`, 4 stablecoins + gold-backed `XAUT`, 13 mainnet deposit networks including `NEAR` and `SUI`, signed `X-Webhook-Signature`).
  2. **HMAC-SHA256 Request Signing Pipeline** (canonical string with `X-Request-Timestamp`, RFC 3986 sorted query, empty-body `""` hash rule, Base64 `Authorization: HMAC-SHA256 {api_key}:{base64}`, public `GET /v1/time` clock sync).
  3. **Webhook Verification & Replay Defense** (verify `X-Webhook-Signature` only — noting unsigned `X-Webhook-Timestamp` and `X-Webhook-Id` delivery headers — `<= 300s` replay window, constant-time multi-`v1` secret rotation, `event_id` deduplication, fail-closed RFC 9457 rejections).
  4. **Invoice State Machine (9 Canonical Statuses)** (`awaiting_client`, `awaiting_payment`, `confirming`, `underpaid_waiting`, `paid`, `paid_over`, `underpaid`, `expired`, `cancelled`, plus additive `invoice.paid_late` note on `expired`/`underpaid` invoices).
  5. **Payment Channel Deposit Flow** (`POST /v1/payment-channels`, reusable `pc_*` addresses per network across 11 Payment Channel networks — EVM, Tron, TON, Solana — `provisioning -> active` / `blocked` lifecycle, custodial double-entry ledger, `payment_channel.deposit.confirmed` webhook + 24h cursor feed).
  6. **Withdrawal & Refund Settlement Flow** (`GET /v1/balances` available balance per asset with Payout `rk_*` key only, `POST /v1/withdrawals` across 11 withdrawal networks with 0% Paymos withdrawal commission plus disclosed subsidised network fee, `POST /v1/refunds` on `paid`/`paid_over` invoices with Payment `pk_*` key in `full`/`overpayment` mode, 100% hold reversal on failed/cancelled payouts, and RFC 9457 `ProblemDetails` error handling).
- Deterministic zero-dependency generator (`scripts/generate.mjs`) with `--check` mode and wide 3x2 gallery SVG preview (`preview.svg`, `2400x800`).
- High-DPI wide 3x2 raster preview (`preview.png`, `2400x800`, 3:1 aspect ratio) rendered faithfully from `preview.svg`.
- Automated validation test suite (`tests/validate.test.mjs`) verifying Excalidraw v2 schema conformance, unique IDs, unbound grouped arrow labels, proportional binding focus, container/arrow bindings, zero bounding-box/arrow/text collisions, Paymos canon compliance, `pr-metadata.json` compatibility with `excalidraw/excalidraw-libraries` CI, preview integrity, and generator determinism.
- `pr-metadata.json` documenting the exact `excalidraw/excalidraw-libraries` `libraries.json` entry.
