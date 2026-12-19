import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const LIB_PATH = path.join(ROOT, "paymos-payment-flows.excalidrawlib");
const SVG_PATH = path.join(ROOT, "preview.svg");
const PNG_PATH = path.join(ROOT, "preview.png");
const META_PATH = path.join(ROOT, "pr-metadata.json");
const GEN_SCRIPT = path.join(ROOT, "scripts", "generate.mjs");

const library = JSON.parse(fs.readFileSync(LIB_PATH, "utf8"));
const metadata = JSON.parse(fs.readFileSync(META_PATH, "utf8"));

const COMMON_KEYS = [
  "id",
  "type",
  "x",
  "y",
  "width",
  "height",
  "angle",
  "strokeColor",
  "backgroundColor",
  "fillStyle",
  "strokeWidth",
  "strokeStyle",
  "roughness",
  "opacity",
  "groupIds",
  "frameId",
  "index",
  "roundness",
  "seed",
  "version",
  "versionNonce",
  "isDeleted",
  "boundElements",
  "updated",
  "link",
  "locked",
];

const TEXT_KEYS = [
  "text",
  "fontSize",
  "fontFamily",
  "textAlign",
  "verticalAlign",
  "containerId",
  "originalText",
  "lineHeight",
  "autoResize",
];

const ARROW_KEYS = [
  "points",
  "lastCommittedPoint",
  "startBinding",
  "endBinding",
  "startArrowhead",
  "endArrowhead",
  "elbowed",
];

function rectsOverlap(a, b, eps = 0.01) {
  return (
    a.x < b.x + b.width - eps &&
    a.x + a.width > b.x + eps &&
    a.y < b.y + b.height - eps &&
    a.y + a.height > b.y + eps
  );
}

function segmentIntersectsRect(p1, p2, rect, margin = 1) {
  const rx1 = rect.x + margin;
  const ry1 = rect.y + margin;
  const rx2 = rect.x + rect.width - margin;
  const ry2 = rect.y + rect.height - margin;

  if (
    Math.max(p1[0], p2[0]) <= rx1 ||
    Math.min(p1[0], p2[0]) >= rx2 ||
    Math.max(p1[1], p2[1]) <= ry1 ||
    Math.min(p1[1], p2[1]) >= ry2
  ) {
    return false;
  }

  const dx = p2[0] - p1[0];
  const dy = p2[1] - p1[1];
  let t0 = 0;
  let t1 = 1;
  const checks = [
    [-dx, p1[0] - rx1],
    [dx, rx2 - p1[0]],
    [-dy, p1[1] - ry1],
    [dy, ry2 - p1[1]],
  ];

  for (const [p, q] of checks) {
    if (p === 0) {
      if (q < 0) return false;
    } else {
      const r = q / p;
      if (p < 0) {
        if (r > t1) return false;
        if (r > t0) t0 = r;
      } else {
        if (r < t0) return false;
        if (r < t1) t1 = r;
      }
    }
  }
  return t0 < t1;
}

test("Excalidraw Library v2 top-level structure and published item metadata", () => {
  assert.equal(library.type, "excalidrawlib");
  assert.equal(library.version, 2);
  assert.equal(library.source, "https://excalidraw.com");
  assert.ok(Array.isArray(library.libraryItems));
  assert.equal(library.libraryItems.length, 6);

  const itemIds = new Set();
  const itemNames = new Set();
  for (const item of library.libraryItems) {
    assert.equal(typeof item.id, "string");
    assert.ok(item.id.length >= 16);
    assert.ok(!itemIds.has(item.id), `Duplicate item id: ${item.id}`);
    itemIds.add(item.id);

    assert.equal(item.status, "published");
    assert.ok(Number.isInteger(item.created) && item.created > 1700000000000);
    assert.equal(typeof item.name, "string");
    assert.ok(item.name.trim().length > 5);
    assert.ok(!itemNames.has(item.name), `Duplicate item name: ${item.name}`);
    itemNames.add(item.name);

    assert.ok(Array.isArray(item.elements) && item.elements.length >= 10);
  }
});

test("Every element conforms to Excalidraw v2 schema with unique IDs, valid groupIds, proportional focus, and reciprocal bindings", () => {
  const globalIds = new Set();

  for (const item of library.libraryItems) {
    const byId = new Map();
    let prevIndex = "";
    const sharedGroups = new Set(item.elements[0].groupIds);
    assert.ok(sharedGroups.size >= 1, `Item "${item.name}" must be grouped`);

    for (const el of item.elements) {
      for (const k of COMMON_KEYS) {
        assert.ok(
          Object.prototype.hasOwnProperty.call(el, k),
          `Item "${item.name}" element ${el.id} missing required key "${k}"`,
        );
      }

      assert.equal(typeof el.id, "string");
      assert.ok(
        !globalIds.has(el.id),
        `Duplicate element id across library: ${el.id}`,
      );
      globalIds.add(el.id);
      byId.set(el.id, el);

      assert.ok(Number.isFinite(el.x) && Number.isFinite(el.y));
      assert.ok(Number.isFinite(el.width) && el.width >= 0);
      assert.ok(Number.isFinite(el.height) && el.height >= 0);
      assert.equal(el.isDeleted, false);
      assert.equal(el.link, null);
      assert.equal(el.locked, false);
      assert.ok(Array.isArray(el.groupIds) && el.groupIds.length >= 1);
      for (const g of sharedGroups) {
        assert.ok(
          el.groupIds.includes(g),
          `Item "${item.name}" element ${el.id} missing shared outer groupId ${g}`,
        );
      }

      assert.ok(
        el.index > prevIndex,
        `Item "${item.name}" non-ascending fractional index: "${el.index}" after "${prevIndex}"`,
      );
      prevIndex = el.index;

      if (el.type === "text") {
        for (const k of TEXT_KEYS) {
          assert.ok(
            Object.prototype.hasOwnProperty.call(el, k),
            `Text ${el.id} missing key "${k}"`,
          );
        }
        assert.equal(el.text, el.originalText);
        assert.ok(el.text.trim().length > 0);
        assert.ok(el.fontSize >= 10 && el.fontSize <= 36);
      } else if (el.type === "arrow") {
        for (const k of ARROW_KEYS) {
          assert.ok(
            Object.prototype.hasOwnProperty.call(el, k),
            `Arrow ${el.id} missing key "${k}"`,
          );
        }
        assert.ok(Array.isArray(el.points) && el.points.length >= 2);
        assert.deepEqual(el.points[0], [0, 0]);
        const xs = el.points.map((p) => p[0]);
        const ys = el.points.map((p) => p[1]);
        const spanW = Math.max(...xs) - Math.min(...xs);
        const spanH = Math.max(...ys) - Math.min(...ys);
        assert.ok(
          Math.abs(el.width - spanW) < 0.05,
          `Arrow ${el.id} width mismatch`,
        );
        assert.ok(
          Math.abs(el.height - spanH) < 0.05,
          `Arrow ${el.id} height mismatch`,
        );
        // HIGH-1 regression check: arrows must not carry arrow-bound text (Excalidraw ignores custom x,y on arrow-bound labels)
        assert.deepEqual(
          el.boundElements,
          [],
          `Arrow ${el.id} must not bind text labels directly; use unbound grouped labels`,
        );
      }
    }

    // Verify reciprocal container/boundElements, arrow bindings, and proportional focus
    for (const el of item.elements) {
      if (Array.isArray(el.boundElements)) {
        for (const ref of el.boundElements) {
          const target = byId.get(ref.id);
          assert.ok(
            target,
            `Item "${item.name}" element ${el.id} references missing boundElement ${ref.id}`,
          );
          assert.equal(target.type, ref.type);
        }
      }

      if (el.type === "text" && el.containerId !== null) {
        const container = byId.get(el.containerId);
        assert.ok(
          container,
          `Text ${el.id} references missing containerId ${el.containerId}`,
        );
        assert.equal(
          container.type,
          "rectangle",
          `Text ${el.id} must only bind to rectangle containers (never arrows)`,
        );
        assert.ok(
          Array.isArray(container.boundElements) &&
            container.boundElements.some(
              (b) => b.id === el.id && b.type === "text",
            ),
          `Container ${container.id} missing boundElements back-reference to text ${el.id}`,
        );
      }

      if (el.type === "arrow") {
        const startAbs = [el.x, el.y];
        const lastPt = el.points[el.points.length - 1];
        const endAbs = [el.x + lastPt[0], el.y + lastPt[1]];

        for (const [bindingKey, anchorPt] of [
          ["startBinding", startAbs],
          ["endBinding", endAbs],
        ]) {
          const b = el[bindingKey];
          assert.ok(b, `Arrow ${el.id} missing ${bindingKey}`);
          const target = byId.get(b.elementId);
          assert.ok(
            target,
            `Arrow ${el.id} ${bindingKey} references missing ${b.elementId}`,
          );
          assert.ok(
            Array.isArray(target.boundElements) &&
              target.boundElements.some(
                (ref) => ref.id === el.id && ref.type === "arrow",
              ),
            `Target ${target.id} missing boundElements back-reference to arrow ${el.id}`,
          );
          assert.ok(
            Number.isFinite(b.focus) && b.focus >= -1 && b.focus <= 1,
            `Arrow ${el.id} ${bindingKey}.focus out of [-1, 1]: ${b.focus}`,
          );

          // L5 check: off-center arrow anchors must carry matching non-zero proportional focus
          const cx = target.x + target.width / 2;
          const cy = target.y + target.height / 2;
          const onVerticalEdge =
            anchorPt[0] < target.x || anchorPt[0] > target.x + target.width;
          const offCenter = onVerticalEdge
            ? Math.abs(anchorPt[1] - cy) > 4
            : Math.abs(anchorPt[0] - cx) > 4;
          if (offCenter) {
            assert.ok(
              Math.abs(b.focus) > 0.05,
              `[${item.name}] Off-center arrow ${el.id} ${bindingKey} must have proportional non-zero focus`,
            );
          }
        }
      }
    }
  }
});

test("Geometry invariants: zero overlapping boxes, contained bound labels, and zero unbound-text/arrow collisions", () => {
  for (const item of library.libraryItems) {
    const byId = new Map(item.elements.map((e) => [e.id, e]));
    const rects = item.elements.filter((e) => e.type === "rectangle");
    const texts = item.elements.filter((e) => e.type === "text");
    const arrows = item.elements.filter((e) => e.type === "arrow");

    // 1. No two rectangles overlap
    for (let i = 0; i < rects.length; i += 1) {
      for (let j = i + 1; j < rects.length; j += 1) {
        assert.ok(
          !rectsOverlap(rects[i], rects[j]),
          `[${item.name}] Overlapping rectangles ${rects[i].id} and ${rects[j].id}`,
        );
      }
    }

    // 2. Bound rectangle text is strictly contained inside its parent rectangle with >= 8px margin
    const unboundTexts = [];
    for (const t of texts) {
      const container = t.containerId ? byId.get(t.containerId) : null;
      if (container && container.type === "rectangle") {
        assert.ok(
          t.x >= container.x + 8 &&
            t.y >= container.y + 8 &&
            t.x + t.width <= container.x + container.width - 8 &&
            t.y + t.height <= container.y + container.height - 8,
          `[${item.name}] Bound text "${t.text.split("\n")[0]}" overflows or crowds container ${container.id}`,
        );
      } else {
        assert.equal(
          t.containerId,
          null,
          `[${item.name}] Non-rectangle text "${t.text}" must have containerId: null`,
        );
        unboundTexts.push(t);
        for (const r of rects) {
          assert.ok(
            !rectsOverlap(t, r),
            `[${item.name}] Text "${t.text.split("\n")[0]}" overlaps rectangle ${r.id}`,
          );
        }
      }
    }

    // 3. No two unbound texts overlap each other
    for (let i = 0; i < unboundTexts.length; i += 1) {
      for (let j = i + 1; j < unboundTexts.length; j += 1) {
        assert.ok(
          !rectsOverlap(unboundTexts[i], unboundTexts[j]),
          `[${item.name}] Overlapping texts "${unboundTexts[i].text}" and "${unboundTexts[j].text}"`,
        );
      }
    }

    // 4. No arrow polyline cuts through any rectangle interior OR collides with any unbound text label
    for (const a of arrows) {
      const absPts = a.points.map((p) => [a.x + p[0], a.y + p[1]]);
      for (let s = 0; s < absPts.length - 1; s += 1) {
        for (const r of rects) {
          assert.ok(
            !segmentIntersectsRect(absPts[s], absPts[s + 1], r, 1),
            `[${item.name}] Arrow ${a.id} segment ${s} cuts through rectangle ${r.id}`,
          );
        }
        for (const t of unboundTexts) {
          assert.ok(
            !segmentIntersectsRect(absPts[s], absPts[s + 1], t, -1),
            `[${item.name}] Arrow ${a.id} segment ${s} collides with unbound label "${t.text}"`,
          );
        }
      }
    }
  }
});

test("Paymos canon compliance across all 6 architecture diagrams (incl. audit regressions)", () => {
  const itemText = (namePart) => {
    const item = library.libraryItems.find((i) => i.name.includes(namePart));
    assert.ok(item, `Missing library item matching "${namePart}"`);
    return {
      item,
      text: item.elements
        .filter((e) => e.type === "text")
        .map((e) => e.text)
        .join("\n"),
    };
  };

  const hosted = itemText("Hosted Checkout Flow");
  const hmac = itemText("HMAC-SHA256 Request Signing");
  const webhook = itemText("Webhook Verification");
  const invoice = itemText("Invoice State Machine");
  const channel = itemText("Payment Channel Deposit Flow");
  const payout = itemText("Withdrawal & Refund Settlement");

  // Diagram 1: 13 deposit networks (incl. NEAR/SUI) live on Hosted Checkout / Invoices
  assert.ok(hosted.text.includes("13 deposit networks"));
  assert.ok(hosted.text.includes("NEAR") && hosted.text.includes("SUI"));

  // Diagram 2: public unauthenticated GET /v1/time
  assert.ok(hmac.text.includes("GET /v1/time (public, no auth)"));

  // Diagram 3: X-Webhook-Signature verified, noting unsigned headers
  assert.ok(webhook.text.includes("Verify X-Webhook-Signature only"));
  assert.ok(webhook.text.includes("X-Webhook-Timestamp"));
  assert.ok(webhook.text.includes("X-Webhook-Id"));

  // Diagram 4: Exact 9 canonical InvoiceStatus names + paid_late for expired/underpaid only
  for (const st of [
    "awaiting_client",
    "awaiting_payment",
    "confirming",
    "underpaid_waiting",
    "paid",
    "paid_over",
    "underpaid",
    "expired",
    "cancelled",
  ]) {
    assert.ok(
      new RegExp(`\\b${st}\\b`).test(invoice.text),
      `Invoice State Machine missing canonical status "${st}"`,
    );
  }
  assert.ok(invoice.text.includes("expired/underpaid invoices"));
  assert.ok(!invoice.text.includes("expired/underpaid/cancelled"));

  // Diagram 5: 11 Payment Channel networks (no NEAR/SUI), "per network", provisioning -> active (or blocked)
  assert.ok(channel.text.includes("11 Payment Channel networks"));
  assert.ok(channel.text.includes("per network"));
  assert.ok(channel.text.includes("provisioning -> active"));
  assert.ok(channel.text.includes("blocked"));
  assert.ok(!/\bper rail\b/i.test(channel.text));
  assert.ok(!/\bNEAR\b|\bSUI\b/.test(channel.text));

  // Diagram 6: /v1/balances is rk_* available-only (no on-hold), separated from pk_* refunds, 0% Paymos commission
  assert.ok(payout.text.includes("Available balance per asset"));
  assert.ok(payout.text.includes("Payout key (rk_*) only"));
  assert.ok(!/on-hold/i.test(payout.text));
  assert.ok(payout.text.includes("0% Paymos withdrawal commission"));
  assert.ok(payout.text.includes("0% Paymos commission"));
  assert.ok(payout.text.includes("disclosed subsidised net fee"));
  assert.ok(payout.text.includes("Paid Invoice (inv_*)"));
  assert.ok(payout.text.includes("400 / 403 / 409 / 429"));
  assert.ok(payout.text.includes("if failed / cancelled"));

  // Verify no arrow in Diagram 6 connects the GET /v1/balances box to POST /v1/refunds
  const payoutById = new Map(payout.item.elements.map((e) => [e.id, e]));
  const rectTextOf = (rectId) => {
    const t = payout.item.elements.find(
      (e) => e.type === "text" && e.containerId === rectId,
    );
    return t ? t.text : "";
  };
  for (const a of payout.item.elements.filter((e) => e.type === "arrow")) {
    const srcText = rectTextOf(a.startBinding.elementId);
    const dstText = rectTextOf(a.endBinding.elementId);
    assert.ok(
      !(srcText.includes("/v1/balances") && dstText.includes("/v1/refunds")),
      "GET /v1/balances (rk_*) must never connect to POST /v1/refunds (pk_*)",
    );
  }
  // Verify Create Withdrawal connects directly to RFC 9457 ProblemDetails
  const hasWithdrawalErrorEdge = payout.item.elements.some(
    (e) =>
      e.type === "arrow" &&
      rectTextOf(e.startBinding.elementId).includes("/v1/withdrawals") &&
      rectTextOf(e.endBinding.elementId).includes("RFC 9457"),
  );
  assert.ok(
    hasWithdrawalErrorEdge,
    "Create Withdrawal must connect to RFC 9457 ProblemDetails",
  );
  assert.ok(payoutById.size > 0);

  // Global canon & forbidden token assertions
  const allText = library.libraryItems
    .flatMap((item) =>
      item.elements.filter((e) => e.type === "text").map((e) => e.text),
    )
    .join("\n");

  for (const required of [
    "api.paymos.io",
    "checkout.paymos.io",
    "X-Webhook-Signature",
    "HMAC-SHA256",
    "X-Request-Timestamp",
    "RFC 9457",
    "ProblemDetails",
    "/v1/invoices",
    "/v1/payment-channels",
    "/v1/payment-channel-deposits",
    "/v1/balances",
    "/v1/withdrawals",
    "/v1/refunds",
    "pc_*",
    "USDT",
    "USDC",
    "USD1",
    "DAI",
    "XAUT",
  ]) {
    assert.ok(
      allText.includes(required),
      `Library text missing canonical Paymos reference: ${required}`,
    );
  }

  const forbiddenPatterns = [
    ["sandbox", "paymos.io"].join("."),
    ["X-Paymos", "Signature"].join("-"),
    ["X-Paymos", "Timestamp"].join("-"),
    ["X-Paymos", "Key"].join("-"),
    ["/api", "/v1/"].join(""),
    ["non", "custodial"].join("-"),
    ["XA", "UT ", "stable", "coin"].join(""),
    ["pm", "live_"].join("_"),
  ];
  const lowerAll = allText.toLowerCase();
  for (const bad of forbiddenPatterns) {
    assert.ok(
      !lowerAll.includes(bad.toLowerCase()),
      `Library text must never contain forbidden token "${bad}"`,
    );
  }

  const rawLib = fs.readFileSync(LIB_PATH, "utf8");
  assert.ok(
    !/\b(?:sk|rs)_live_[A-Za-z0-9]{12,}/.test(rawLib),
    "Library must never contain realistic live secret literals",
  );
});

test("pr-metadata.json satisfies excalidraw/excalidraw-libraries CI validator rules", () => {
  const entry = metadata.librariesJsonEntry;
  assert.ok(entry && typeof entry === "object");

  for (const field of [
    "name",
    "description",
    "version",
    "source",
    "preview",
    "created",
    "updated",
    "authors",
  ]) {
    assert.ok(
      entry[field],
      `pr-metadata.json missing non-empty required field "${field}"`,
    );
  }

  assert.equal(entry.version, 2);
  assert.ok(entry.source.endsWith(".excalidrawlib"));
  assert.ok(/\.(png|jpg|jpeg)$/i.test(entry.preview));
  assert.ok(/^\d{4}-\d{2}-\d{2}$/.test(entry.created));
  assert.ok(/^\d{4}-\d{2}-\d{2}$/.test(entry.updated));
  assert.ok(Array.isArray(entry.authors) && entry.authors.length >= 1);
  assert.equal(entry.authors[0].url, "https://paymos.io");

  assert.deepEqual(
    entry.itemNames,
    library.libraryItems.map((i) => i.name),
  );
});

test("Preview artifacts (preview.svg and preview.png) exist, have wide 2400x800 dimensions, and are non-empty", () => {
  assert.ok(fs.existsSync(SVG_PATH), "preview.svg must exist");
  const svg = fs.readFileSync(SVG_PATH, "utf8");
  assert.ok(svg.startsWith("<svg ") && svg.trimEnd().endsWith("</svg>"));
  assert.ok(svg.includes('width="2400"') && svg.includes('height="800"'));
  for (const item of library.libraryItems) {
    assert.ok(
      svg.includes(item.name.replace(/&/g, "&amp;")),
      `preview.svg missing item title "${item.name}"`,
    );
  }

  assert.ok(fs.existsSync(PNG_PATH), "preview.png must exist");
  const png = fs.readFileSync(PNG_PATH);
  assert.ok(
    png.length > 50_000 && png.length < 2_000_000,
    `Unexpected preview.png byte size: ${png.length}`,
  );

  const magic = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  assert.ok(png.subarray(0, 8).equals(magic), "preview.png invalid PNG signature");
  assert.equal(png.subarray(12, 16).toString("ascii"), "IHDR");
  const width = png.readUInt32BE(16);
  const height = png.readUInt32BE(20);
  assert.equal(width, 2400);
  assert.equal(height, 800);
  assert.equal(
    png.subarray(png.length - 8, png.length - 4).toString("ascii"),
    "IEND",
  );
});

test("Generator determinism check (`node scripts/generate.mjs --check`)", () => {
  const output = execFileSync(process.execPath, [GEN_SCRIPT, "--check"], {
    cwd: ROOT,
    encoding: "utf8",
  });
  assert.match(output, /OK: deterministic check passed/);
});
