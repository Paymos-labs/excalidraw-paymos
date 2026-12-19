# Paymos Crypto Payment Flows for Excalidraw

[![CI](https://github.com/Paymos-labs/excalidraw-paymos/actions/workflows/ci.yml/badge.svg)](https://github.com/Paymos-labs/excalidraw-paymos/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)

Official Excalidraw v2 architecture diagram library (`paymos-payment-flows.excalidrawlib`) for engineers authoring payment integration RFCs, system design documents, and webhook security runbooks.

![Paymos Crypto Payment Flows — Excalidraw Architecture Library Preview](./preview.png)

## Included Architecture Components (6 Items)

Every item is grouped for single-drop insertion in Excalidraw (`Ctrl+Shift+G` / `Cmd+Shift+G` to ungroup and edit any node) and aligned with the canonical [Paymos Merchant API v1 specification](https://paymos.io/docs/overview):

| # | Component Name | What It Models |
|---|---|---|
| 1 | **Hosted Checkout Flow** | End-to-end flow from Merchant Backend (`pk_live_*` / `pk_test_*`) -> `POST https://api.paymos.io/v1/invoices` (priced in 45 ISO 4217 fiat currencies or crypto) -> Hosted Checkout (`https://checkout.paymos.io/invoice/{id}` / `https://pay.paymos.io/i/{id}` via `payment_url`) -> customer on-chain transfer (4 stablecoins `USDT`, `USDC`, `USD1`, `DAI` and gold-backed `XAUT` across 13 mainnet deposit networks, including `NEAR` and `SUI`) -> verified `X-Webhook-Signature` delivery. |
| 2 | **HMAC-SHA256 Request Signing Pipeline** | Canonical LF-joined string (`{timestamp}`, `{UPPERCASE_METHOD}`, `{path}`, RFC 3986 sorted `{query}`, `{body_hash}` with empty `""` for body-less requests), `HMAC-SHA256` Base64 digest, `Authorization: HMAC-SHA256 {api_key}:{base64}` + `X-Request-Timestamp`, `pk_*`/`rk_*` key scopes, and public unauthenticated `GET /v1/time` clock sync. |
| 3 | **Webhook Verification & Replay Defense** | Fail-closed `POST /webhook` handler across all 18 webhook events: captures exact UTF-8 raw bytes before JSON parsing, verifies `X-Webhook-Signature` only (`t={unix},v1={64-lower-hex}`, while noting deliveries also include unsigned `X-Webhook-Timestamp` and `X-Webhook-Id` headers), enforces `|now - t| <= 300s`, evaluates every `v1` digest in constant time for secret rotation, deduplicates by `event_id`, and returns `200 OK` or RFC 9457 `ProblemDetails`. |
| 4 | **Invoice State Machine (9 Canonical Statuses)** | Complete planar state machine covering all 4 active statuses (`awaiting_client`, `awaiting_payment`, `confirming`, `underpaid_waiting`) and all 5 terminal statuses (`paid`, `paid_over`, `underpaid`, `expired`, `cancelled`), plus the additive `invoice.paid_late` (`paid_late_at`) marker on `expired`/`underpaid` invoices. |
| 5 | **Payment Channel Deposit Flow** | Permanent reusable customer deposit addresses (`POST /v1/payment-channels` -> `pc_*`, lifecycle `provisioning -> active`, plus `blocked`) per network across 11 Payment Channel networks (EVM, Tron, TON, Solana), confirmations and AML checks, unified custodial double-entry ledger per asset, and dual push/pull reconciliation via `payment_channel.deposit.confirmed` and `GET /v1/payment-channel-deposits`. |
| 6 | **Withdrawal & Refund Settlement Flow** | Strict key separation (`rk_*` for `GET /v1/balances` returning available balance per asset and `POST /v1/withdrawals`; `pk_*` for `POST /v1/refunds` on `paid`/`paid_over` invoices — `pk_*` on `/v1/balances` returns `HTTP 403`), 11 withdrawal networks (`NEAR` and `SUI` are deposit-only) with 0% Paymos withdrawal commission plus disclosed subsidised network fee, server-calculated `full`/`overpayment` refunds to `first_sender`, 100% hold return on failed/cancelled payouts, and RFC 9457 `ProblemDetails` error handling. |

## How to Use in Excalidraw

### Option 1: Load Directly into Excalidraw

1. Download [`paymos-payment-flows.excalidrawlib`](./paymos-payment-flows.excalidrawlib).
2. Open [Excalidraw](https://excalidraw.com/) and open the **Library** panel (shortcut `9`).
3. Click the **Library menu (⋮) -> Open** and select `paymos-payment-flows.excalidrawlib`.
4. Click any of the 6 diagrams to insert it onto your canvas as a clean grouped component.

### Option 2: Excalidraw Public Library Directory

This repository ships [`pr-metadata.json`](./pr-metadata.json) matching the `libraries.json` schema and CI validator of [`excalidraw/excalidraw-libraries`](https://github.com/excalidraw/excalidraw-libraries) (`libraries.excalidraw.com`).

## Development & Verification

Zero runtime npm dependencies (Node.js >= 20 built-ins only):

```bash
# Deterministically regenerate paymos-payment-flows.excalidrawlib and preview.svg
npm run generate

# Verify committed library and preview SVG match the generator byte-for-byte
npm run generate:check

# Run full Excalidraw v2 schema, geometry overlap, canon, and preview validation suite
npm test

# Re-rasterize preview.png (2400x800, 3:1 wide 3x2 gallery) from preview.svg via local headless Chrome/Edge
npm run render:preview
```

## Paymos Documentation

- [Paymos Overview](https://paymos.io)
- [Merchant API Documentation](https://paymos.io/docs/overview)
- [Server SDKs](https://paymos.io/docs/server-sdks)
- [Webhooks Guide](https://paymos.io/docs/webhooks) & [Signature Verification](https://paymos.io/docs/webhooks/verify)
- [Supported Assets & Networks](https://paymos.io/docs/supported-currencies)
- [Sandbox & Testing](https://paymos.io/docs/testing)
- [Error Codes (RFC 9457)](https://paymos.io/docs/errors/codes)
- [Pricing](https://paymos.io/pricing)

## Security & License

- Security disclosures: see [SECURITY.md](./SECURITY.md) (`security@paymos.io`).
- License: [MIT](./LICENSE) — Copyright (c) 2026 Paymos Labs.
