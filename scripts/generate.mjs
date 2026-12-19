#!/usr/bin/env node
/**
 * Deterministic generator for the official Paymos Excalidraw architecture library.
 *
 * Outputs:
 *   - paymos-payment-flows.excalidrawlib (Excalidraw Library v2 JSON, 6 grouped items)
 *   - preview.svg (faithful 3x2 wide 2400x800 gallery SVG rendered directly from the library items)
 *
 * Usage:
 *   node scripts/generate.mjs          # Write files
 *   node scripts/generate.mjs --check  # Verify committed files match generator output
 */

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, "..");
const LIB_PATH = path.join(ROOT_DIR, "paymos-payment-flows.excalidrawlib");
const SVG_PATH = path.join(ROOT_DIR, "preview.svg");

// Deterministic UTC epoch timestamp (2026-12-19T00:00:00.000Z)
const BASE_TIMESTAMP_MS = 1797638400000;

// Tasteful Paymos fintech palette
const PALETTE = Object.freeze({
  cream: "#FAF8F5",
  slate: "#0F172A",
  slateMuted: "#475569",
  slateBorder: "#CBD5E1",
  indigo: "#4F46E5",
  indigoBg: "#EEF2FF",
  emerald: "#059669",
  emeraldBg: "#ECFDF5",
  amber: "#D97706",
  amberBg: "#FFFBEB",
  red: "#DC2626",
  redBg: "#FEF2F2",
  neutralBg: "#F8FAFC",
  white: "#FFFFFF",
});

const ID_ALPHABET =
  "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz_-";
const BASE62 =
  "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";

function deterministicId(seedKey) {
  const hash = crypto.createHash("sha256").update(seedKey).digest();
  let out = "";
  for (let i = 0; i < 21; i += 1) {
    out += ID_ALPHABET[hash[i] & 63];
  }
  return out;
}

function deterministicInt(seedKey) {
  const hash = crypto.createHash("sha256").update(seedKey).digest();
  return (hash.readUInt32BE(0) & 0x7fffffff) || 1;
}

function fractionalIndex(n) {
  if (n < 62) {
    return `a${BASE62[n]}`;
  }
  const hi = Math.floor(n / 62);
  const lo = n % 62;
  return `b${BASE62[hi]}${BASE62[lo]}`;
}

function round2(v) {
  return Math.round(v * 100) / 100;
}

function measureText(text, fontSize, fontFamily = 2, lineHeight = 1.25) {
  const lines = String(text).split("\n");
  const maxChars = Math.max(...lines.map((line) => line.length), 1);
  // Conservative average advance ratio for Helvetica (2) and Cascadia mono (3)
  const charRatio = fontFamily === 3 ? 0.62 : 0.56;
  const width = round2(Math.ceil(maxChars * fontSize * charRatio));
  const height = round2(Math.ceil(lines.length * fontSize * lineHeight));
  return { width, height, lines };
}

function computeBindingFocus(box, side, offset = 0) {
  if (!offset) return 0;
  const halfSpan =
    side === "left" || side === "right" ? box.height / 2 : box.width / 2;
  return round2(Math.max(-0.95, Math.min(0.95, offset / halfSpan)));
}

class DiagramBuilder {
  constructor(slug, name, itemIndex) {
    this.slug = slug;
    this.name = name;
    this.itemIndex = itemIndex;
    this.itemId = deterministicId(`paymos:excalidraw:item:${slug}`);
    this.groupId = deterministicId(`paymos:excalidraw:group:${slug}`);
    this.created = BASE_TIMESTAMP_MS + itemIndex * 1000;
    this.elements = [];
    this.boxes = new Map();
    this.seq = 0;
  }

  #nextIndex() {
    const idx = fractionalIndex(this.seq);
    this.seq += 1;
    return idx;
  }

  #baseProps(key, type, x, y, width, height, opts = {}) {
    const id = deterministicId(`paymos:excalidraw:${this.slug}:${key}`);
    return {
      id,
      type,
      x: round2(x),
      y: round2(y),
      width: round2(width),
      height: round2(height),
      angle: 0,
      strokeColor: opts.strokeColor ?? PALETTE.slate,
      backgroundColor: opts.backgroundColor ?? "transparent",
      fillStyle: opts.fillStyle ?? "solid",
      strokeWidth: opts.strokeWidth ?? 2,
      strokeStyle: opts.strokeStyle ?? "solid",
      roughness: 0,
      opacity: opts.opacity ?? 100,
      groupIds: [this.groupId],
      frameId: null,
      index: this.#nextIndex(),
      roundness: opts.roundness === undefined ? null : opts.roundness,
      seed: deterministicInt(`seed:${id}`),
      version: 1,
      versionNonce: deterministicInt(`nonce:${id}`),
      isDeleted: false,
      boundElements: [],
      updated: this.created,
      link: null,
      locked: false,
    };
  }

  addText(key, x, y, text, opts = {}) {
    const fontSize = opts.fontSize ?? 14;
    const fontFamily = opts.fontFamily ?? 2;
    const lineHeight = opts.lineHeight ?? 1.25;
    const measured = measureText(text, fontSize, fontFamily, lineHeight);
    const el = {
      ...this.#baseProps(key, "text", x, y, measured.width, measured.height, {
        strokeColor: opts.strokeColor ?? PALETTE.slate,
        backgroundColor: "transparent",
        strokeWidth: 1,
        roundness: null,
      }),
      text,
      fontSize,
      fontFamily,
      textAlign: opts.textAlign ?? "left",
      verticalAlign: opts.verticalAlign ?? "top",
      containerId: null,
      originalText: text,
      autoResize: true,
      lineHeight,
    };
    this.elements.push(el);
    return el;
  }

  addBox(key, x, y, width, height, text, opts = {}) {
    const fontSize = opts.fontSize ?? 14;
    const fontFamily = opts.fontFamily ?? 2;
    const lineHeight = opts.lineHeight ?? 1.25;
    const measured = measureText(text, fontSize, fontFamily, lineHeight);

    const minPadX = 16;
    const minPadY = 12;
    if (width < measured.width + minPadX * 2) {
      throw new Error(
        `[${this.slug}] Box "${key}" width ${width} too narrow for text width ${measured.width} (need >= ${measured.width + minPadX * 2})`,
      );
    }
    if (height < measured.height + minPadY * 2) {
      throw new Error(
        `[${this.slug}] Box "${key}" height ${height} too short for text height ${measured.height} (need >= ${measured.height + minPadY * 2})`,
      );
    }

    const rect = this.#baseProps(`box:${key}`, "rectangle", x, y, width, height, {
      strokeColor: opts.strokeColor ?? PALETTE.slate,
      backgroundColor: opts.backgroundColor ?? PALETTE.cream,
      strokeWidth: opts.strokeWidth ?? 2,
      strokeStyle: opts.strokeStyle ?? "solid",
      roundness: { type: 3 },
    });

    const textX = round2(x + (width - measured.width) / 2);
    const textY = round2(y + (height - measured.height) / 2);

    const textEl = {
      ...this.#baseProps(
        `text:${key}`,
        "text",
        textX,
        textY,
        measured.width,
        measured.height,
        {
          strokeColor: opts.textColor ?? PALETTE.slate,
          backgroundColor: "transparent",
          strokeWidth: 1,
          roundness: null,
        },
      ),
      text,
      fontSize,
      fontFamily,
      textAlign: "center",
      verticalAlign: "middle",
      containerId: rect.id,
      originalText: text,
      autoResize: true,
      lineHeight,
    };

    rect.boundElements.push({ id: textEl.id, type: "text" });
    this.elements.push(rect, textEl);
    this.boxes.set(key, rect);
    return rect;
  }

  #anchorPoint(box, side, offset = 0, gap = 4) {
    const cx = box.x + box.width / 2;
    const cy = box.y + box.height / 2;
    switch (side) {
      case "right":
        return [round2(box.x + box.width + gap), round2(cy + offset)];
      case "left":
        return [round2(box.x - gap), round2(cy + offset)];
      case "bottom":
        return [round2(cx + offset), round2(box.y + box.height + gap)];
      case "top":
        return [round2(cx + offset), round2(box.y - gap)];
      default:
        throw new Error(`Unsupported anchor side: ${side}`);
    }
  }

  /**
   * Connects two boxes with a bound Excalidraw v2 arrow and optional unbound grouped label.
   * Arrow labels are kept unbound (`containerId: null`, still in `groupIds: [this.groupId]`)
   * because Excalidraw ignores custom `(x, y)` on arrow-bound text and snaps it onto the
   * arrow centerline/vertex. Unbound grouped labels render 1:1 in Excalidraw and preview SVG.
   */
  addArrow(key, fromKey, toKey, opts = {}) {
    const fromBox = this.boxes.get(fromKey);
    const toBox = this.boxes.get(toKey);
    if (!fromBox || !toBox) {
      throw new Error(
        `[${this.slug}] Unknown arrow endpoints: ${fromKey} -> ${toKey}`,
      );
    }

    const gap = opts.gap ?? 4;
    const fromSide = opts.fromSide ?? "right";
    const toSide = opts.toSide ?? "left";
    const fromOffset = opts.fromOffset ?? 0;
    const toOffset = opts.toOffset ?? 0;
    const startAbs = this.#anchorPoint(fromBox, fromSide, fromOffset, gap);
    const endAbs = this.#anchorPoint(toBox, toSide, toOffset, gap);
    const waypoints = opts.waypoints ?? [];

    const absPoints = [startAbs, ...waypoints, endAbs];
    const originX = absPoints[0][0];
    const originY = absPoints[0][1];
    const relPoints = absPoints.map(([px, py]) => [
      round2(px - originX),
      round2(py - originY),
    ]);

    const xs = relPoints.map((p) => p[0]);
    const ys = relPoints.map((p) => p[1]);
    const width = round2(Math.max(...xs) - Math.min(...xs));
    const height = round2(Math.max(...ys) - Math.min(...ys));

    const startFocus =
      opts.startFocus ?? computeBindingFocus(fromBox, fromSide, fromOffset);
    const endFocus =
      opts.endFocus ?? computeBindingFocus(toBox, toSide, toOffset);

    const arrow = {
      ...this.#baseProps(
        `arrow:${key}`,
        "arrow",
        originX,
        originY,
        width,
        height,
        {
          strokeColor: opts.strokeColor ?? PALETTE.slateMuted,
          backgroundColor: "transparent",
          strokeWidth: opts.strokeWidth ?? 2,
          strokeStyle: opts.strokeStyle ?? "solid",
          roundness: null,
        },
      ),
      points: relPoints,
      lastCommittedPoint: null,
      startBinding: {
        elementId: fromBox.id,
        focus: startFocus,
        gap,
      },
      endBinding: {
        elementId: toBox.id,
        focus: endFocus,
        gap,
      },
      startArrowhead: opts.startArrowhead ?? null,
      endArrowhead: opts.endArrowhead ?? "arrow",
      elbowed: false,
    };

    fromBox.boundElements.push({ id: arrow.id, type: "arrow" });
    toBox.boundElements.push({ id: arrow.id, type: "arrow" });
    this.elements.push(arrow);

    if (opts.label) {
      const labelFontSize = opts.labelFontSize ?? 12;
      const labelFontFamily = opts.labelFontFamily ?? 2;
      const measured = measureText(
        opts.label,
        labelFontSize,
        labelFontFamily,
        1.25,
      );

      let anchorX;
      let anchorY;
      if (opts.labelPos) {
        [anchorX, anchorY] = opts.labelPos;
      } else {
        // Midpoint of longest segment in polyline
        let bestLen = -1;
        let midX = (startAbs[0] + endAbs[0]) / 2;
        let midY = (startAbs[1] + endAbs[1]) / 2;
        for (let i = 0; i < absPoints.length - 1; i += 1) {
          const [ax, ay] = absPoints[i];
          const [bx, by] = absPoints[i + 1];
          const len = Math.hypot(bx - ax, by - ay);
          if (len > bestLen) {
            bestLen = len;
            midX = (ax + bx) / 2;
            midY = (ay + by) / 2;
          }
        }
        anchorX = midX + (opts.labelDx ?? 0);
        anchorY = midY + (opts.labelDy ?? 0);
      }

      const labelEl = {
        ...this.#baseProps(
          `label:${key}`,
          "text",
          round2(anchorX - measured.width / 2),
          round2(anchorY - measured.height / 2),
          measured.width,
          measured.height,
          {
            strokeColor: opts.labelColor ?? PALETTE.slateMuted,
            backgroundColor: "transparent",
            strokeWidth: 1,
            roundness: null,
          },
        ),
        text: opts.label,
        fontSize: labelFontSize,
        fontFamily: labelFontFamily,
        textAlign: "center",
        verticalAlign: "middle",
        containerId: null,
        originalText: opts.label,
        autoResize: true,
        lineHeight: 1.25,
      };
      this.elements.push(labelEl);
    }

    return arrow;
  }

  build() {
    return {
      id: this.itemId,
      status: "published",
      created: this.created,
      name: this.name,
      elements: this.elements,
    };
  }
}

// ============================================================================
// 6 Canonical Paymos Architecture Diagrams
// ============================================================================

function buildHostedCheckoutFlow() {
  const d = new DiagramBuilder("hosted-checkout-flow", "Hosted Checkout Flow", 0);

  d.addText("title", 0, 0, "Hosted Checkout Flow", {
    fontSize: 22,
    strokeColor: PALETTE.slate,
  });
  d.addText(
    "subtitle",
    0,
    34,
    "Single API host https://api.paymos.io for Production (pk_live_*) & Sandbox (pk_test_*)",
    { fontSize: 13, strokeColor: PALETTE.slateMuted },
  );

  // Row 1 (y = 84, height = 114, width = 332, gap = 100 -> x = 0, 432, 864)
  d.addBox(
    "merchant",
    0,
    84,
    332,
    114,
    "1. Merchant Backend\nKeys: pk_live_* / pk_test_*\nHMAC-SHA256 request signing",
    { strokeColor: PALETTE.slate, backgroundColor: PALETTE.cream },
  );
  d.addBox(
    "api",
    432,
    84,
    332,
    114,
    "2. Paymos Merchant API\nPOST api.paymos.io/v1/invoices\nReturns inv_* + payment_url",
    { strokeColor: PALETTE.indigo, backgroundColor: PALETTE.indigoBg },
  );
  d.addBox(
    "checkout",
    864,
    84,
    332,
    114,
    "3. Hosted Checkout\ncheckout.paymos.io/invoice/{id}\nLocks asset, network & rate",
    { strokeColor: PALETTE.indigo, backgroundColor: PALETTE.indigoBg },
  );

  // Row 2 (y = 288, height = 114, serpentine right-to-left)
  d.addBox(
    "fulfill",
    0,
    288,
    332,
    114,
    "6. Verify & Fulfill Order\nVerify X-Webhook-Signature\nDeduplicate event_id -> 200 OK",
    { strokeColor: PALETTE.emerald, backgroundColor: PALETTE.emeraldBg },
  );
  d.addBox(
    "webhook",
    432,
    288,
    332,
    114,
    "5. Signed Webhook Event\nHeader: X-Webhook-Signature\ninvoice.paid / invoice.paid_over",
    { strokeColor: PALETTE.emerald, backgroundColor: PALETTE.emeraldBg },
  );
  d.addBox(
    "chain",
    864,
    288,
    332,
    114,
    "4. Customer On-Chain Payment\n4 stablecoins + gold-backed XAUT\n13 deposit networks (incl. NEAR/SUI)",
    { strokeColor: PALETTE.amber, backgroundColor: PALETTE.amberBg },
  );

  d.addArrow("m_api", "merchant", "api", {
    fromSide: "right",
    toSide: "left",
    strokeColor: PALETTE.indigo,
    label: "create",
    labelDy: -18,
  });
  d.addArrow("api_co", "api", "checkout", {
    fromSide: "right",
    toSide: "left",
    strokeColor: PALETTE.indigo,
    label: "redirect",
    labelDy: -18,
  });
  d.addArrow("co_chain", "checkout", "chain", {
    fromSide: "bottom",
    toSide: "top",
    strokeColor: PALETTE.amber,
    label: "deposit addr",
    labelDx: 54,
  });
  d.addArrow("chain_wh", "chain", "webhook", {
    fromSide: "left",
    toSide: "right",
    strokeColor: PALETTE.emerald,
    label: "confirmed",
    labelDy: -18,
  });
  d.addArrow("wh_fulfill", "webhook", "fulfill", {
    fromSide: "left",
    toSide: "right",
    strokeColor: PALETTE.emerald,
    label: "signed POST",
    labelDy: -18,
  });
  d.addArrow("fulfill_m", "fulfill", "merchant", {
    fromSide: "top",
    toSide: "bottom",
    strokeColor: PALETTE.slateMuted,
    strokeStyle: "dashed",
    label: "order paid",
    labelDx: 48,
  });

  d.addText(
    "footer",
    0,
    432,
    "Assets: 4 stablecoins (USDT, USDC, USD1, DAI) and gold-backed XAUT · 13 mainnet deposit networks (incl. NEAR & SUI) · 1.0% standard incoming fee.",
    { fontSize: 12, strokeColor: PALETTE.slateMuted },
  );

  return d.build();
}

function buildHmacSigningPipeline() {
  const d = new DiagramBuilder(
    "hmac-sha256-request-signing",
    "HMAC-SHA256 Request Signing Pipeline",
    1,
  );

  d.addText("title", 0, 0, "HMAC-SHA256 Request Signing Pipeline", {
    fontSize: 22,
    strokeColor: PALETTE.slate,
  });
  d.addText(
    "subtitle",
    0,
    34,
    "Authenticated calls to https://api.paymos.io/v1/* (Payment pk_* & Payout rk_* keys)",
    { fontSize: 13, strokeColor: PALETTE.slateMuted },
  );

  // Left column: 3 canonical inputs (x = 0, width = 340)
  d.addBox(
    "meta",
    0,
    84,
    340,
    98,
    "1. Timestamp, Method & Path\nX-Request-Timestamp (unix sec)\nUPPERCASE method + /v1/... path",
    { strokeColor: PALETTE.slate, backgroundColor: PALETTE.cream },
  );
  d.addBox(
    "query",
    0,
    210,
    340,
    98,
    '2. Canonical Query (RFC 3986)\nEncode -> sort keys & values\nLeading ? if present, else ""',
    { strokeColor: PALETTE.slate, backgroundColor: PALETTE.cream },
  );
  d.addBox(
    "body",
    0,
    336,
    340,
    98,
    '3. Body Hash (UTF-8 Bytes)\nLowercase hex SHA-256(raw_body)\nEmpty "" if no body (NOT e3b0c4)',
    { strokeColor: PALETTE.amber, backgroundColor: PALETTE.amberBg },
  );

  // Middle column: Canonical string + HMAC-SHA256 (x = 432, width = 308)
  d.addBox(
    "canonical",
    432,
    84,
    308,
    152,
    "4. Canonical String (LF)\n{timestamp}\n{UPPERCASE_METHOD}\n{path}\n{query}\n{body_hash}",
    { strokeColor: PALETTE.indigo, backgroundColor: PALETTE.indigoBg },
  );
  d.addBox(
    "hmac",
    432,
    310,
    308,
    124,
    "5. Compute Signature\nHMAC-SHA256(api_secret, str)\nBase64-encode raw digest",
    { strokeColor: PALETTE.indigo, backgroundColor: PALETTE.indigoBg },
  );

  // Right column: Key scopes reference + final HTTP headers (x = 832, width = 364)
  d.addBox(
    "scope",
    832,
    84,
    364,
    152,
    "Key Scope & Clock Sync\npk_* : invoices, channels, refunds\nrk_* : withdrawals & balances\nGET /v1/time (public, no auth)",
    {
      strokeColor: PALETTE.slateMuted,
      backgroundColor: PALETTE.neutralBg,
      strokeStyle: "dashed",
    },
  );
  d.addBox(
    "headers",
    832,
    310,
    364,
    124,
    "6. Signed HTTP Headers\nAuthorization:\nHMAC-SHA256 {api_key}:{base64}\nX-Request-Timestamp: {unix}",
    { strokeColor: PALETTE.emerald, backgroundColor: PALETTE.emeraldBg },
  );

  // Clean orthogonal arrows routed strictly through gutter x = 376..400 with proportional binding focus
  d.addArrow("meta_can", "meta", "canonical", {
    fromSide: "right",
    toSide: "left",
    toOffset: -27,
    strokeColor: PALETTE.slateMuted,
  });
  d.addArrow("query_can", "query", "canonical", {
    fromSide: "right",
    toSide: "left",
    toOffset: 0,
    waypoints: [
      [376, 259],
      [376, 160],
    ],
    strokeColor: PALETTE.slateMuted,
  });
  d.addArrow("body_can", "body", "canonical", {
    fromSide: "right",
    toSide: "left",
    toOffset: 30,
    waypoints: [
      [400, 385],
      [400, 190],
    ],
    strokeColor: PALETTE.amber,
  });
  d.addArrow("can_hmac", "canonical", "hmac", {
    fromSide: "bottom",
    toSide: "top",
    strokeColor: PALETTE.indigo,
    label: "LF-joined",
    labelDx: 46,
  });
  d.addArrow("hmac_hdr", "hmac", "headers", {
    fromSide: "right",
    toSide: "left",
    strokeColor: PALETTE.emerald,
    label: "base64",
    labelDy: -18,
  });

  d.addText(
    "footer",
    0,
    466,
    'Body-less GET and empty-body POST sign a trailing newline with empty body_hash "" — never sha256("") = e3b0c442...',
    { fontSize: 12, strokeColor: PALETTE.slateMuted },
  );

  return d.build();
}

function buildWebhookVerificationFlow() {
  const d = new DiagramBuilder(
    "webhook-verification-replay-defense",
    "Webhook Verification & Replay Defense",
    2,
  );

  d.addText("title", 0, 0, "Webhook Verification & Replay Defense", {
    fontSize: 22,
    strokeColor: PALETTE.slate,
  });
  d.addText(
    "subtitle",
    0,
    34,
    "Fail-closed verification for X-Webhook-Signature (t={unix},v1={64-lower-hex}[,v1=...])",
    { fontSize: 13, strokeColor: PALETTE.slateMuted },
  );

  // Row 1: 4 sequential stages (width = 284, gap = 78 -> x = 0, 362, 724, 1086)
  d.addBox(
    "receive",
    0,
    84,
    284,
    114,
    "1. Receive POST /webhook\nCapture exact UTF-8 bytes\nRead X-Webhook-Signature",
    { strokeColor: PALETTE.slate, backgroundColor: PALETTE.cream },
  );
  d.addBox(
    "window",
    362,
    84,
    284,
    114,
    "2. Parse & Replay Check\nExtract t & all v1 digests\nRequire |now - t| <= 300s",
    { strokeColor: PALETTE.amber, backgroundColor: PALETTE.amberBg },
  );
  d.addBox(
    "hmac",
    724,
    84,
    284,
    114,
    '3. Constant-Time HMAC\nSign "{t}.{raw_utf8_body}"\nMatch any v1 (rotation)',
    { strokeColor: PALETTE.indigo, backgroundColor: PALETTE.indigoBg },
  );
  d.addBox(
    "store",
    1086,
    84,
    284,
    114,
    "4. Idempotent Store\nInsert unique event_id\nReturn HTTP 200 OK",
    { strokeColor: PALETTE.emerald, backgroundColor: PALETTE.emeraldBg },
  );

  // Row 2: Direct vertical outcomes & header contract reference card (y = 286, height = 118)
  d.addBox(
    "contract",
    0,
    286,
    284,
    118,
    "Header Contract\nVerify X-Webhook-Signature only\n(unsigned X-Webhook-Timestamp\n& X-Webhook-Id also sent)",
    {
      strokeColor: PALETTE.slateMuted,
      backgroundColor: PALETTE.neutralBg,
      strokeStyle: "dashed",
    },
  );
  d.addBox(
    "reject_stale",
    362,
    286,
    284,
    118,
    "Reject HTTP 401 (Stale)\nTimestamp outside 300s\nRFC 9457 ProblemDetails",
    { strokeColor: PALETTE.red, backgroundColor: PALETTE.redBg },
  );
  d.addBox(
    "reject_sig",
    724,
    286,
    284,
    118,
    "Reject HTTP 401 (Invalid)\nNo matching v1 signature\nRFC 9457 ProblemDetails",
    { strokeColor: PALETTE.red, backgroundColor: PALETTE.redBg },
  );
  d.addBox(
    "duplicate",
    1086,
    286,
    284,
    118,
    "Duplicate evt_* Delivery\nAlready processed in DB\nReturn 200 OK (no-op)",
    { strokeColor: PALETTE.emerald, backgroundColor: PALETTE.emeraldBg },
  );

  // Pure horizontal happy-path arrows
  d.addArrow("r_w", "receive", "window", {
    fromSide: "right",
    toSide: "left",
    strokeColor: PALETTE.slateMuted,
    label: "parse",
    labelDy: -18,
  });
  d.addArrow("w_h", "window", "hmac", {
    fromSide: "right",
    toSide: "left",
    strokeColor: PALETTE.indigo,
    label: "<=300s",
    labelDy: -18,
  });
  d.addArrow("h_s", "hmac", "store", {
    fromSide: "right",
    toSide: "left",
    strokeColor: PALETTE.emerald,
    label: "valid",
    labelDy: -18,
  });

  // Pure vertical branch arrows
  d.addArrow("w_rs", "window", "reject_stale", {
    fromSide: "bottom",
    toSide: "top",
    strokeColor: PALETTE.red,
    label: "stale / bad t",
    labelDx: 56,
  });
  d.addArrow("h_ri", "hmac", "reject_sig", {
    fromSide: "bottom",
    toSide: "top",
    strokeColor: PALETTE.red,
    label: "mismatch",
    labelDx: 44,
  });
  d.addArrow("s_dup", "store", "duplicate", {
    fromSide: "bottom",
    toSide: "top",
    strokeColor: PALETTE.emerald,
    strokeStyle: "dashed",
    label: "seen evt_*",
    labelDx: 48,
  });

  d.addText(
    "footer",
    0,
    434,
    "Verify raw UTF-8 bytes before JSON parsing and evaluate every v1 digest in constant time (timingSafeEqual) for zero-downtime secret rotation.",
    { fontSize: 12, strokeColor: PALETTE.slateMuted },
  );

  return d.build();
}

function buildInvoiceStateMachine() {
  const d = new DiagramBuilder(
    "invoice-state-machine-9-statuses",
    "Invoice State Machine (9 Canonical Statuses)",
    3,
  );

  d.addText("title", 0, 0, "Invoice State Machine (9 Canonical Statuses)", {
    fontSize: 22,
    strokeColor: PALETTE.slate,
  });
  d.addText(
    "subtitle",
    0,
    34,
    "4 active (non-terminal) statuses -> 5 terminal statuses (is_final: true)",
    { fontSize: 13, strokeColor: PALETTE.slateMuted },
  );

  // Planar 4-col x 3-row grid: colW = 276, colGap = 108 -> x = 0, 384, 768, 1152 (width = 1428)
  // Rows: y = 84, 256, 428 (boxH = 92, rowGap = 80)
  // Row 0: Early terminal & Paid
  d.addBox(
    "cancelled",
    0,
    84,
    276,
    92,
    "cancelled [final]\nPOST /v1/invoices/{id}/cancel",
    { strokeColor: PALETTE.red, backgroundColor: PALETTE.redBg },
  );
  d.addBox(
    "expired",
    384,
    84,
    276,
    92,
    "expired [final]\nDeadline elapsed (zero paid)",
    { strokeColor: PALETTE.red, backgroundColor: PALETTE.redBg },
  );
  d.addBox(
    "paid",
    1152,
    84,
    276,
    92,
    "paid [final]\nConfirmed within tolerance",
    { strokeColor: PALETTE.emerald, backgroundColor: PALETTE.emeraldBg },
  );

  // Row 1: Main Active Spine + Paid Over
  d.addBox(
    "awaiting_client",
    0,
    256,
    276,
    92,
    "awaiting_client\nCreated via POST /v1/invoices",
    { strokeColor: PALETTE.slate, backgroundColor: PALETTE.cream },
  );
  d.addBox(
    "awaiting_payment",
    384,
    256,
    276,
    92,
    "awaiting_payment\nconfirm-payment · rate locked",
    { strokeColor: PALETTE.indigo, backgroundColor: PALETTE.indigoBg },
  );
  d.addBox(
    "confirming",
    768,
    256,
    276,
    92,
    "confirming\nOn-chain tx · awaiting conf",
    { strokeColor: PALETTE.amber, backgroundColor: PALETTE.amberBg },
  );
  d.addBox(
    "paid_over",
    1152,
    256,
    276,
    92,
    "paid_over [final]\nConfirmed > expected amount",
    { strokeColor: PALETTE.emerald, backgroundColor: PALETTE.emeraldBg },
  );

  // Row 2: Partial Payment Path
  d.addBox(
    "underpaid_waiting",
    384,
    428,
    276,
    92,
    "underpaid_waiting\nPartial tx · open for top-up",
    { strokeColor: PALETTE.amber, backgroundColor: PALETTE.amberBg },
  );
  d.addBox(
    "underpaid",
    768,
    428,
    276,
    92,
    "underpaid [final]\nDeadline elapsed (partial)",
    { strokeColor: PALETTE.red, backgroundColor: PALETTE.redBg },
  );

  // 10 verified transitions from Invoice.cs — zero crossings, zero label collisions!
  d.addArrow("ac_cancel", "awaiting_client", "cancelled", {
    fromSide: "top",
    toSide: "bottom",
    strokeColor: PALETTE.red,
    label: "cancel",
    labelDx: -36,
  });
  d.addArrow("ac_exp", "awaiting_client", "expired", {
    fromSide: "top",
    fromOffset: 94,
    toSide: "left",
    waypoints: [
      [232, 218],
      [332, 218],
      [332, 130],
    ],
    strokeColor: PALETTE.red,
    strokeStyle: "dashed",
    label: "timeout",
    labelPos: [282, 200],
  });
  d.addArrow("ac_ap", "awaiting_client", "awaiting_payment", {
    fromSide: "right",
    toSide: "left",
    strokeColor: PALETTE.indigo,
    label: "confirm",
    labelDy: -18,
  });
  d.addArrow("ap_exp", "awaiting_payment", "expired", {
    fromSide: "top",
    toSide: "bottom",
    strokeColor: PALETTE.red,
    label: "timeout",
    labelDx: 38,
  });
  d.addArrow("ap_conf", "awaiting_payment", "confirming", {
    fromSide: "right",
    toSide: "left",
    strokeColor: PALETTE.amber,
    label: "tx seen",
    labelDy: -18,
  });
  d.addArrow("ap_uw", "awaiting_payment", "underpaid_waiting", {
    fromSide: "bottom",
    toSide: "top",
    strokeColor: PALETTE.amber,
    label: "partial",
    labelDx: -38,
  });
  d.addArrow("uw_conf", "underpaid_waiting", "confirming", {
    fromSide: "top",
    fromOffset: 94,
    toSide: "bottom",
    waypoints: [
      [616, 388],
      [906, 388],
    ],
    strokeColor: PALETTE.indigo,
    label: "top-up tx",
    labelPos: [761, 370],
  });
  d.addArrow("uw_u", "underpaid_waiting", "underpaid", {
    fromSide: "right",
    toSide: "left",
    strokeColor: PALETTE.red,
    label: "timeout",
    labelDy: -18,
  });
  d.addArrow("conf_paid", "confirming", "paid", {
    fromSide: "top",
    toSide: "left",
    waypoints: [[906, 130]],
    strokeColor: PALETTE.emerald,
    label: "confirmed",
    labelPos: [1026, 112],
  });
  d.addArrow("conf_over", "confirming", "paid_over", {
    fromSide: "right",
    toSide: "left",
    strokeColor: PALETTE.emerald,
    label: "> expected",
    labelDy: -18,
  });

  d.addText(
    "footer",
    0,
    552,
    "Terminal status never mutates. Late off-invoice credits on expired/underpaid invoices emit additive invoice.paid_late (paid_late_at).",
    { fontSize: 12, strokeColor: PALETTE.slateMuted },
  );

  return d.build();
}

function buildPaymentChannelDepositFlow() {
  const d = new DiagramBuilder(
    "payment-channel-deposit-flow",
    "Payment Channel Deposit Flow",
    4,
  );

  d.addText("title", 0, 0, "Payment Channel Deposit Flow", {
    fontSize: 22,
    strokeColor: PALETTE.slate,
  });
  d.addText(
    "subtitle",
    0,
    34,
    "Permanent reusable customer deposit addresses (pc_*) across 11 Payment Channel networks",
    { fontSize: 13, strokeColor: PALETTE.slateMuted },
  );

  // Row 1 (y = 84, height = 114, width = 336, gap = 100 -> x = 0, 436, 872)
  d.addBox(
    "provision",
    0,
    84,
    336,
    114,
    "1. Create Payment Channel\nPOST /v1/payment-channels\nIdempotent external_id -> pc_*",
    { strokeColor: PALETTE.indigo, backgroundColor: PALETTE.indigoBg },
  );
  d.addBox(
    "address",
    436,
    84,
    336,
    114,
    "2. Reusable Deposit Address\nPermanent address per network\nprovisioning -> active (or blocked)",
    { strokeColor: PALETTE.slate, backgroundColor: PALETTE.cream },
  );
  d.addBox(
    "deposit",
    872,
    84,
    336,
    114,
    "3. Multi-Network Deposit\n11 Payment Channel networks\n(EVM, Tron, TON, Solana)",
    { strokeColor: PALETTE.amber, backgroundColor: PALETTE.amberBg },
  );

  // Row 2 (y = 288, height = 114, serpentine right-to-left)
  d.addBox(
    "reconcile",
    0,
    288,
    336,
    114,
    "6. Webhook + 24h Cursor Feed\npayment_channel.deposit.confirmed\nGET /v1/payment-channel-deposits",
    { strokeColor: PALETTE.slate, backgroundColor: PALETTE.cream },
  );
  d.addBox(
    "ledger",
    436,
    288,
    336,
    114,
    "5. Custodial Double-Entry Ledger\nUnified balance per asset\n1.0% incoming fee · survives reorgs",
    { strokeColor: PALETTE.emerald, backgroundColor: PALETTE.emeraldBg },
  );
  d.addBox(
    "screen",
    872,
    288,
    336,
    114,
    "4. Confirmations & AML Check\nAdvisory: confirming / reorged\nCredit only when is_final: true",
    { strokeColor: PALETTE.amber, backgroundColor: PALETTE.amberBg },
  );

  d.addArrow("p_a", "provision", "address", {
    fromSide: "right",
    toSide: "left",
    strokeColor: PALETTE.indigo,
    label: "pc_*",
    labelDy: -18,
  });
  d.addArrow("a_d", "address", "deposit", {
    fromSide: "right",
    toSide: "left",
    strokeColor: PALETTE.amber,
    label: "show addr",
    labelDy: -18,
  });
  d.addArrow("d_s", "deposit", "screen", {
    fromSide: "bottom",
    toSide: "top",
    strokeColor: PALETTE.amber,
    label: "pcd_* seen",
    labelDx: 48,
  });
  d.addArrow("s_l", "screen", "ledger", {
    fromSide: "left",
    toSide: "right",
    strokeColor: PALETTE.emerald,
    label: "confirmed",
    labelDy: -18,
  });
  d.addArrow("l_r", "ledger", "reconcile", {
    fromSide: "left",
    toSide: "right",
    strokeColor: PALETTE.emerald,
    label: "emit event",
    labelDy: -18,
  });

  d.addText(
    "footer",
    0,
    432,
    "Advisory confirming/reorged events may arrive out of order — credit users only on confirmed (is_final: true) and persist next_cursor.",
    { fontSize: 12, strokeColor: PALETTE.slateMuted },
  );

  return d.build();
}

function buildWithdrawalRefundFlow() {
  const d = new DiagramBuilder(
    "withdrawal-refund-settlement-flow",
    "Withdrawal & Refund Settlement Flow",
    5,
  );

  d.addText("title", 0, 0, "Withdrawal & Refund Settlement Flow", {
    fontSize: 22,
    strokeColor: PALETTE.slate,
  });
  d.addText(
    "subtitle",
    0,
    34,
    "11 withdrawal networks (NEAR & SUI deposit-only) · 0% Paymos withdrawal commission · RFC 9457 errors",
    { fontSize: 13, strokeColor: PALETTE.slateMuted },
  );

  // Clean 3x3 symmetrical layout:
  //   Row 0 (y = 84)  : Withdrawal track (rk_*)
  //   Row 1 (y = 274) : Shared key guard, RFC 9457 ProblemDetails & Failed/Cancelled hold guarantee
  //   Row 2 (y = 464) : Invoice Refund track (pk_*)
  // Columns: col0 = 0..336, col1 = 448..784, col2 = 896..1244 (colGap = 112, rowGap = 76)

  // Row 0 — Withdrawal Track (rk_* only)
  d.addBox(
    "balance",
    0,
    84,
    336,
    114,
    "Merchant Balance (rk_*)\nGET api.paymos.io/v1/balances\nAvailable balance per asset\nPayout key (rk_*) only",
    { strokeColor: PALETTE.slate, backgroundColor: PALETTE.cream },
  );
  d.addBox(
    "withdrawal_req",
    448,
    84,
    336,
    114,
    "Create Withdrawal (rk_*)\nPOST /v1/withdrawals\nIdempotent external_order_id\nAML gate · optional whitelist",
    { strokeColor: PALETTE.indigo, backgroundColor: PALETTE.indigoBg },
  );
  d.addBox(
    "withdrawal_settle",
    896,
    84,
    348,
    114,
    "11 Withdrawal Networks\n0% Paymos commission +\ndisclosed subsidised net fee",
    { strokeColor: PALETTE.emerald, backgroundColor: PALETTE.emeraldBg },
  );

  // Row 1 — Shared Guard, RFC 9457 Errors & Failed/Cancelled Hold Return
  d.addBox(
    "key_guard",
    0,
    274,
    336,
    114,
    "Key Separation (HTTP 403)\nrk_* : /v1/balances & /v1/withdrawals\npk_* : /v1/refunds & /v1/invoices\npk_* on /v1/balances -> 403",
    {
      strokeColor: PALETTE.slateMuted,
      backgroundColor: PALETTE.neutralBg,
      strokeStyle: "dashed",
    },
  );
  d.addBox(
    "rfc9457",
    448,
    274,
    336,
    114,
    "RFC 9457 ProblemDetails\napplication/problem+json\npaymos.io/docs/errors/codes\nstatus · code · field · errors[]",
    { strokeColor: PALETTE.red, backgroundColor: PALETTE.redBg },
  );
  d.addBox(
    "hold_return",
    896,
    274,
    348,
    114,
    "Failed / Cancelled Guarantee\nwithdrawal.failed / cancelled\n100% of amount + fee returned",
    { strokeColor: PALETTE.amber, backgroundColor: PALETTE.amberBg },
  );

  // Row 2 — Refund Track (pk_* only)
  d.addBox(
    "paid_invoice",
    0,
    464,
    336,
    114,
    "Paid Invoice (inv_*)\nStatus: paid or paid_over\nPayment key (pk_*) only\nEligible for full / overpayment",
    { strokeColor: PALETTE.slate, backgroundColor: PALETTE.cream },
  );
  d.addBox(
    "refund_req",
    448,
    464,
    336,
    114,
    "Create Invoice Refund (pk_*)\nPOST /v1/refunds\nmode: full | overpayment",
    { strokeColor: PALETTE.indigo, backgroundColor: PALETTE.indigoBg },
  );
  d.addBox(
    "refund_settle",
    896,
    464,
    348,
    114,
    "Server-Calculated Refund\nReturns to invoice first_sender\nwdr_* (type: refund) + webhook",
    { strokeColor: PALETTE.emerald, backgroundColor: PALETTE.emeraldBg },
  );

  // Pure straight horizontal & vertical arrows — zero crossings, generous label whitespace!
  d.addArrow("bal_w", "balance", "withdrawal_req", {
    fromSide: "right",
    toSide: "left",
    strokeColor: PALETTE.indigo,
    label: "rk_*",
    labelDy: -18,
  });
  d.addArrow("w_ws", "withdrawal_req", "withdrawal_settle", {
    fromSide: "right",
    toSide: "left",
    strokeColor: PALETTE.emerald,
    label: "reserves hold",
    labelDy: -18,
  });
  d.addArrow("inv_r", "paid_invoice", "refund_req", {
    fromSide: "right",
    toSide: "left",
    strokeColor: PALETTE.indigo,
    label: "pk_*",
    labelDy: -18,
  });
  d.addArrow("r_rs", "refund_req", "refund_settle", {
    fromSide: "right",
    toSide: "left",
    strokeColor: PALETTE.emerald,
    label: "server calc",
    labelDy: -18,
  });

  // Both API request endpoints -> shared RFC 9457 ProblemDetails
  d.addArrow("w_err", "withdrawal_req", "rfc9457", {
    fromSide: "bottom",
    toSide: "top",
    strokeColor: PALETTE.red,
    strokeStyle: "dashed",
    label: "400 / 403 / 409 / 429",
    labelDx: 84,
  });
  d.addArrow("r_err", "refund_req", "rfc9457", {
    fromSide: "top",
    toSide: "bottom",
    strokeColor: PALETTE.red,
    strokeStyle: "dashed",
    label: "400 / 409 / 429",
    labelDx: 66,
  });

  // Both payout settlement paths -> shared Failed / Cancelled hold guarantee
  d.addArrow("ws_hold", "withdrawal_settle", "hold_return", {
    fromSide: "bottom",
    toSide: "top",
    strokeColor: PALETTE.amber,
    strokeStyle: "dashed",
    label: "if failed / cancelled",
    labelDx: 80,
  });
  d.addArrow("rs_hold", "refund_settle", "hold_return", {
    fromSide: "top",
    toSide: "bottom",
    strokeColor: PALETTE.amber,
    strokeStyle: "dashed",
    label: "if failed / cancelled",
    labelDx: 80,
  });

  d.addText(
    "footer",
    0,
    608,
    "Withdrawal networks (11): TRC20, ERC20, BEP20, POLYGON, ARBITRUM, OPTIMISM, BASE, TON, AVAX, SOL, PLASMA (NEAR & SUI deposit-only).",
    { fontSize: 12, strokeColor: PALETTE.slateMuted },
  );

  return d.build();
}

export function generateLibrary() {
  return {
    type: "excalidrawlib",
    version: 2,
    source: "https://excalidraw.com",
    libraryItems: [
      buildHostedCheckoutFlow(),
      buildHmacSigningPipeline(),
      buildWebhookVerificationFlow(),
      buildInvoiceStateMachine(),
      buildPaymentChannelDepositFlow(),
      buildWithdrawalRefundFlow(),
    ],
  };
}

// ============================================================================
// Pure-Node Deterministic Wide 3x2 SVG Gallery Renderer (2400x800, 3:1 ratio)
// ============================================================================

function escapeXml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function elementBounds(el) {
  if (el.type === "arrow" || el.type === "line") {
    const xs = el.points.map((p) => el.x + p[0]);
    const ys = el.points.map((p) => el.y + p[1]);
    return {
      minX: Math.min(...xs),
      minY: Math.min(...ys),
      maxX: Math.max(...xs),
      maxY: Math.max(...ys),
    };
  }
  return {
    minX: el.x,
    minY: el.y,
    maxX: el.x + el.width,
    maxY: el.y + el.height,
  };
}

function itemBounds(item) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const el of item.elements) {
    const b = elementBounds(el);
    if (b.minX < minX) minX = b.minX;
    if (b.minY < minY) minY = b.minY;
    if (b.maxX > maxX) maxX = b.maxX;
    if (b.maxY > maxY) maxY = b.maxY;
  }
  return { minX, minY, maxX, maxY, width: maxX - minX, height: maxY - minY };
}

function renderArrowHead(pPrev, pEnd, color) {
  const angle = Math.atan2(pEnd[1] - pPrev[1], pEnd[0] - pPrev[0]);
  const len = 10;
  const spread = Math.PI / 7;
  const x1 = round2(pEnd[0] - len * Math.cos(angle - spread));
  const y1 = round2(pEnd[1] - len * Math.sin(angle - spread));
  const x2 = round2(pEnd[0] - len * Math.cos(angle + spread));
  const y2 = round2(pEnd[1] - len * Math.sin(angle + spread));
  return `<polyline points="${x1},${y1} ${round2(pEnd[0])},${round2(pEnd[1])} ${x2},${y2}" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`;
}

export function renderPreviewSvg(library) {
  const W = 2400;
  const H = 800;
  const cols = 3;
  const rows = 2;
  const outerPad = 18;
  const gapX = 18;
  const gapY = 18;
  const cardW = (W - outerPad * 2 - gapX * (cols - 1)) / cols;
  const cardH = (H - outerPad * 2 - gapY * (rows - 1)) / rows;
  const innerPadX = 18;
  const innerPadY = 14;
  const availW = cardW - innerPadX * 2;
  const availH = cardH - innerPadY * 2;

  const boundsList = library.libraryItems.map((item) => itemBounds(item));
  // Unified scale across all 6 cards so box sizes & typography match evenly
  const unifiedScale = Math.min(
    ...boundsList.map((b) => Math.min(availW / b.width, availH / b.height)),
  );
  const scaleRounded = Math.floor(unifiedScale * 1000) / 1000;

  const parts = [];
  parts.push(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">`,
  );
  parts.push(`<rect width="${W}" height="${H}" fill="${PALETTE.cream}"/>`);

  library.libraryItems.forEach((item, idx) => {
    const col = idx % cols;
    const row = Math.floor(idx / cols);
    const cx = round2(outerPad + col * (cardW + gapX));
    const cy = round2(outerPad + row * (cardH + gapY));

    parts.push(
      `<g id="card-${idx + 1}">`,
      `<rect x="${cx}" y="${cy}" width="${round2(cardW)}" height="${round2(cardH)}" rx="12" fill="${PALETTE.white}" stroke="${PALETTE.slateBorder}" stroke-width="1.5"/>`,
    );

    const bounds = boundsList[idx];
    const drawW = bounds.width * scaleRounded;
    const drawH = bounds.height * scaleRounded;
    const tx = round2(
      cx + innerPadX + (availW - drawW) / 2 - bounds.minX * scaleRounded,
    );
    const ty = round2(
      cy + innerPadY + (availH - drawH) / 2 - bounds.minY * scaleRounded,
    );

    parts.push(
      `<g transform="translate(${tx}, ${ty}) scale(${scaleRounded})">`,
    );

    const elById = new Map(item.elements.map((e) => [e.id, e]));

    // Pass 1: Rectangles
    for (const el of item.elements) {
      if (el.type !== "rectangle") continue;
      const dash =
        el.strokeStyle === "dashed" ? ' stroke-dasharray="7,5"' : "";
      const rx = el.roundness ? 10 : 0;
      parts.push(
        `<rect x="${el.x}" y="${el.y}" width="${el.width}" height="${el.height}" rx="${rx}" fill="${el.backgroundColor}" stroke="${el.strokeColor}" stroke-width="${el.strokeWidth}"${dash}/>`,
      );
    }

    // Pass 2: Arrows
    for (const el of item.elements) {
      if (el.type !== "arrow") continue;
      const absPts = el.points.map((p) => [
        round2(el.x + p[0]),
        round2(el.y + p[1]),
      ]);
      const ptsAttr = absPts.map((p) => `${p[0]},${p[1]}`).join(" ");
      const dash =
        el.strokeStyle === "dashed" ? ' stroke-dasharray="7,5"' : "";
      parts.push(
        `<polyline points="${ptsAttr}" fill="none" stroke="${el.strokeColor}" stroke-width="${el.strokeWidth}" stroke-linecap="round" stroke-linejoin="round"${dash}/>`,
      );
      if (el.endArrowhead === "arrow" && absPts.length >= 2) {
        parts.push(
          renderArrowHead(
            absPts[absPts.length - 2],
            absPts[absPts.length - 1],
            el.strokeColor,
          ),
        );
      }
    }

    // Pass 3: Text
    for (const el of item.elements) {
      if (el.type !== "text") continue;
      const parent = el.containerId ? elById.get(el.containerId) : null;
      const lines = el.text.split("\n");
      const fontFamily =
        el.fontFamily === 3
          ? "'Cascadia Code', Consolas, monospace"
          : "'Inter', 'Segoe UI', Helvetica, Arial, sans-serif";
      const anchor = el.textAlign === "center" ? "middle" : "start";
      const baseX =
        el.textAlign === "center" ? round2(el.x + el.width / 2) : el.x;
      const linePx = el.fontSize * (el.lineHeight ?? 1.25);
      const startY = round2(el.y + el.fontSize * 0.92);

      lines.forEach((line, li) => {
        const isHeading =
          (!parent && el.fontSize >= 20) ||
          (parent?.type === "rectangle" && li === 0);
        const isArrowCaption = !parent && el.textAlign === "center";
        const weight = isHeading ? "700" : isArrowCaption ? "600" : "500";
        const yPos = round2(startY + li * linePx);
        parts.push(
          `<text x="${baseX}" y="${yPos}" text-anchor="${anchor}" font-family="${fontFamily}" font-size="${el.fontSize}" font-weight="${weight}" fill="${el.strokeColor}">${escapeXml(line)}</text>`,
        );
      });
    }

    parts.push("</g>", "</g>");
  });

  parts.push("</svg>\n");
  return parts.join("\n");
}

function main() {
  const checkMode = process.argv.includes("--check");
  const library = generateLibrary();
  const libJson = `${JSON.stringify(library, null, 2)}\n`;
  const svgXml = renderPreviewSvg(library);

  if (checkMode) {
    let failed = false;
    for (const [label, filePath, expected] of [
      ["paymos-payment-flows.excalidrawlib", LIB_PATH, libJson],
      ["preview.svg", SVG_PATH, svgXml],
    ]) {
      if (!fs.existsSync(filePath)) {
        console.error(`MISSING: ${label}`);
        failed = true;
        continue;
      }
      const actual = fs.readFileSync(filePath, "utf8").replace(/\r\n/g, "\n");
      if (actual !== expected) {
        console.error(
          `DRIFT DETECTED: ${label} is out of date. Run: node scripts/generate.mjs`,
        );
        failed = true;
      }
    }
    if (failed) {
      process.exit(1);
    }
    console.log(
      `OK: deterministic check passed (${library.libraryItems.length} library items, preview.svg in sync).`,
    );
    return;
  }

  fs.writeFileSync(LIB_PATH, libJson, "utf8");
  fs.writeFileSync(SVG_PATH, svgXml, "utf8");
  console.log(
    `Generated ${path.basename(LIB_PATH)} (${library.libraryItems.length} items, ${Buffer.byteLength(libJson)} bytes) and ${path.basename(SVG_PATH)} (${Buffer.byteLength(svgXml)} bytes).`,
  );
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  main();
}
