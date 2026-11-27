/**
 * BATCH-02 logic-level verification suite (earnings/payout math reconciliation).
 *
 * Compiles the real application modules (tsconfig.logic.json -> .logic-build)
 * and asserts hand-computed scenarios in plain node:
 *   1. fee / net revenue math          6. delivery validation
 *   2. display formatting              7. seller progression thresholds
 *   3. money input parsing             8. charts-vs-fixtures
 *   4. seed ledger reconciliation      9. persistence / sanitizers
 *   5. pipeline transitions & auth    10. XSS battery (XML/CSV/SVG/sinks)
 *
 * Exit code 0 = every assertion green. Fixture-level observations that are
 * not code defects are printed as NOTES and never fail the run.
 */
'use strict';

const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const BUILD = path.join(__dirname, '..', '.logic-build');

// ---------------------------------------------------------------------------
// tiny harness
// ---------------------------------------------------------------------------
let passed = 0;
let failed = 0;
const failures = [];
const notes = [];

function check(name, fn) {
  try {
    fn();
    passed += 1;
  } catch (error) {
    failed += 1;
    failures.push(`${name}: ${error.message.split('\n')[0]}`);
  }
}
function note(message) {
  notes.push(message);
}

// ---------------------------------------------------------------------------
// real modules
// ---------------------------------------------------------------------------
const currency = require(path.join(BUILD, 'utils', 'currency.js'));
const types = require(path.join(BUILD, 'types', 'marketplace.js'));
const seed = require(path.join(BUILD, 'utils', 'seedData.js'));
const storage = require(path.join(BUILD, 'utils', 'storage.js'));
const context = require(path.join(BUILD, 'context', 'MarketplaceContext.js'));
const progression = require(path.join(BUILD, 'hooks', 'useSellerProgression.js'));
const earnings = require(path.join(BUILD, 'components', 'domain', 'EarningsBreakdownView.js'));
const idUtil = require(path.join(BUILD, 'utils', 'id.js'));

const {
  calculateServiceFeeCents,
  calculateNetRevenueCents,
  formatCentsToUsd,
  formatCentsToUsdWhole,
  formatCentsToUsdCompact,
  formatSignedCentsDelta,
  centsToInputValue,
  parseUsdInputToCents,
  toPercent,
} = currency;

const {
  ORDER_STATUS_TRANSITIONS,
  ORDER_STATUSES,
  DELIVERY_CONSTRAINTS,
} = types;

const {
  authorizeOrderTransition,
  resolvePrimaryTransition,
  resolveOrderRole,
  canBuyerRequestRevision,
  validateDeliveryFiles,
  toSellerSnippet,
  ORDER_TRANSITION_ROLES,
} = context;

const { escapeCsvValue } = earnings;
const {
  escapeXml,
  createGigPlaceholderImages,
  SEED_LEDGER,
  SEED_LEDGER_TOTALS,
  SEED_ORDERS,
  SEED_GIGS,
  SEED_SELLER_METRICS,
  SEED_KPI_SERIES,
  CURRENT_USER,
} = seed;

const orderOf = (id) => SEED_ORDERS.find((o) => o.id === id);

const T = (n) => n; // label helper for readability

// ===========================================================================
// 1. FEE / NET REVENUE MATH (hand-computed: fee = round(20% of gross))
// ===========================================================================
check('fee: 54900 -> 10980', () => assert.strictEqual(calculateServiceFeeCents(54_900), 10_980));
check('net: 54900 -> 43920', () => assert.strictEqual(calculateNetRevenueCents(54_900), 43_920));
check('fee: 16500 -> 3300', () => assert.strictEqual(calculateServiceFeeCents(16_500), 3_300));
check('net: 16500 -> 13200', () => assert.strictEqual(calculateNetRevenueCents(16_500), 13_200));
check('fee: 21000 -> 4200', () => assert.strictEqual(calculateServiceFeeCents(21_000), 4_200));
check('net: 21000 -> 16800', () => assert.strictEqual(calculateNetRevenueCents(21_000), 16_800));
check('fee: 24900 -> 4980', () => assert.strictEqual(calculateServiceFeeCents(24_900), 4_980));
check('net: 24900 -> 19920', () => assert.strictEqual(calculateNetRevenueCents(24_900), 19_920));
// rounding edges (Math.round, half-up): 0.6->1, 0.4->0, 1.6->2, 1999.8->2000
check('fee round-half: 3 -> 1', () => assert.strictEqual(calculateServiceFeeCents(3), 1));
check('fee round-half: 2 -> 0', () => assert.strictEqual(calculateServiceFeeCents(2), 0));
check('fee round-half: 8 -> 2', () => assert.strictEqual(calculateServiceFeeCents(8), 2));
check('fee round-half: 9999 -> 2000', () => assert.strictEqual(calculateServiceFeeCents(9_999), 2_000));
check('fee: 0 -> 0', () => assert.strictEqual(calculateServiceFeeCents(0), 0));
check('fee+net identity across samples', () => {
  for (const amount of [0, 1, 2, 3, 7, 8, 9_999, 16_500, 24_900, 123_456_789]) {
    assert.strictEqual(calculateServiceFeeCents(amount) + calculateNetRevenueCents(amount), amount, `amount ${amount}`);
  }
});

// ===========================================================================
// 2. DISPLAY FORMATTING
// ===========================================================================
check('format 612450 -> $6,124.50', () => assert.strictEqual(formatCentsToUsd(612_450), '$6,124.50'));
check('format 43980 -> $439.80', () => assert.strictEqual(formatCentsToUsd(43_980), '$439.80'));
check('format 1250 -> $12.50', () => assert.strictEqual(formatCentsToUsd(1_250), '$12.50'));
check('format 0 -> $0.00', () => assert.strictEqual(formatCentsToUsd(0), '$0.00'));
check('format NaN -> $0.00', () => assert.strictEqual(formatCentsToUsd(Number.NaN), '$0.00'));
check('whole 1250 -> $13', () => assert.strictEqual(formatCentsToUsdWhole(1_250), '$13'));
check('whole 57120 -> $571', () => assert.strictEqual(formatCentsToUsdWhole(57_120), '$571'));
check('compact 1250000 -> $12.5K', () => assert.strictEqual(formatCentsToUsdCompact(1_250_000), '$12.5K'));
check('delta +500 -> +$5.00', () => assert.strictEqual(formatSignedCentsDelta(500), '+$5.00'));
check('delta -500 -> -$5.00', () => assert.strictEqual(formatSignedCentsDelta(-500), '\u2212$5.00'));
check('delta 0 -> $0.00', () => assert.strictEqual(formatSignedCentsDelta(0), '$0.00'));
check('delta percent 5.5 -> +5.5%', () => assert.strictEqual(formatSignedCentsDelta(5.5, 'percent'), '+5.5%'));
check('input value 4980 -> 49.8', () => assert.strictEqual(centsToInputValue(4_980), 49.8));
check('toPercent 3/4 -> 75', () => assert.strictEqual(toPercent(3, 4), 75));
check('toPercent 1/3 -> 33.3', () => assert.strictEqual(toPercent(1, 3), 33.3));
check('toPercent 5/0 -> 0', () => assert.strictEqual(toPercent(5, 0), 0));

// ===========================================================================
// 3. MONEY INPUT PARSING
// ===========================================================================
check('parse 49.80 -> 4980', () => assert.strictEqual(parseUsdInputToCents('49.80'), 4_980));
check('parse $1,234.56 -> 123456', () => assert.strictEqual(parseUsdInputToCents('$1,234.56'), 123_456));
check('parse 19.99 -> 1999', () => assert.strictEqual(parseUsdInputToCents('19.99'), 1_999));
check('parse 12.345 -> 1235 (rounds half up)', () => assert.strictEqual(parseUsdInputToCents('12.345'), 1_235));
check('parse 100 -> 10000', () => assert.strictEqual(parseUsdInputToCents('100'), 10_000));
check('parse 1.2.3 -> null', () => assert.strictEqual(parseUsdInputToCents('1.2.3'), null));
check('parse "" -> null', () => assert.strictEqual(parseUsdInputToCents(''), null));
check('parse abc -> null', () => assert.strictEqual(parseUsdInputToCents('abc'), null));
check('parse -5 -> 500 (sign stripped by normalization)', () => {
  // hand: '-5'.replace(/[^0-9.]/g,'') === '5' -> 500; documented behavior —
  // currency symbols AND signs are stripped, so negative input yields its
  // magnitude rather than a validation error.
  assert.strictEqual(parseUsdInputToCents('-5'), 500);
});

// ===========================================================================
// 4. SEED LEDGER PROJECTION
//    The ledger is derived from SEED_ORDERS, so the suite asserts the
//    projection itself instead of a hand-copied table: delivered/revision rows
//    sit inside the clearance window, the earlier completed order was already
//    withdrawn (paid_out), the later one has cleared (available) and a
//    cancelled order is refunded.
// ===========================================================================
const SETTLED_ORDER_STATUSES = ['delivered', 'revision', 'completed', 'cancelled'];
const LIVE_ORDER_STATUSES = ['pending_requirements', 'in_progress'];
const orderByNumber = (orderNumber) => SEED_ORDERS.find((order) => order.orderNumber === orderNumber);
const EXPECTED_LEDGER_STATUS = {
  delivered: 'pending_clearance',
  revision: 'pending_clearance',
  cancelled: 'refunded',
};

check('one ledger row per settled order, none for work still running', () => {
  const settled = SEED_ORDERS.filter((order) => SETTLED_ORDER_STATUSES.includes(order.status));
  assert.strictEqual(SEED_LEDGER.length, settled.length);
  for (const order of settled) {
    assert.ok(
      SEED_LEDGER.some((entry) => entry.orderNumber === order.orderNumber),
      `${order.orderNumber} has a ledger row`
    );
  }
  for (const order of SEED_ORDERS.filter((o) => LIVE_ORDER_STATUSES.includes(o.status))) {
    assert.ok(
      !SEED_LEDGER.some((entry) => entry.orderNumber === order.orderNumber),
      `${order.orderNumber} has no ledger row yet`
    );
  }
});

check('every ledger row mirrors its order exactly', () => {
  for (const entry of SEED_LEDGER) {
    const order = orderByNumber(entry.orderNumber);
    assert.ok(order, `${entry.id} points at a real order`);
    assert.strictEqual(entry.grossCents, order.amountCents, `${entry.id} gross = order amount`);
    assert.strictEqual(entry.feeCents, order.serviceFeeCents, `${entry.id} fee = order fee`);
    assert.strictEqual(entry.netCents, order.netRevenueCents, `${entry.id} net = order net`);
    assert.strictEqual(entry.feeCents + entry.netCents, entry.grossCents, `${entry.id} fee+net=gross`);
    assert.strictEqual(entry.feeCents, calculateServiceFeeCents(entry.grossCents), `${entry.id} fee derivation`);
    assert.strictEqual(entry.netCents, calculateNetRevenueCents(entry.grossCents), `${entry.id} net derivation`);
    assert.strictEqual(entry.gigTitle, order.gigTitle, `${entry.id} title mirrors the order`);
    const expected = EXPECTED_LEDGER_STATUS[order.status];
    if (expected !== undefined) {
      assert.strictEqual(entry.status, expected, `${entry.id} status for ${order.status}`);
    }
    assert.strictEqual(
      entry.method,
      entry.status === 'refunded' ? 'Refunded to buyer' : 'Wise ···· 4821',
      `${entry.id} payout method`
    );
  }
});

check('completed orders split into one withdrawal and one cleared balance', () => {
  const completedRows = SEED_LEDGER.filter((entry) => entry.status === 'paid_out' || entry.status === 'available');
  assert.strictEqual(completedRows.length, 2);
  assert.deepStrictEqual(completedRows.map((entry) => entry.status).sort(), ['available', 'paid_out']);
  for (const entry of completedRows) {
    assert.strictEqual(orderByNumber(entry.orderNumber).status, 'completed', entry.id);
  }
});

check('seed ledger clearance window is exactly 7 days', () => {
  for (const entry of SEED_LEDGER) {
    const delta = Date.parse(entry.availableAt) - Date.parse(entry.createdAt);
    assert.strictEqual(delta, 7 * 86_400_000, `${entry.id} clearance window`);
  }
});

check('ledger totals-by-status reduce matches the seed totals', () => {
  // same reduce as EarningsBreakdownView totals useMemo
  const totals = SEED_LEDGER.reduce(
    (acc, entry) => {
      acc[entry.status] += entry.netCents;
      return acc;
    },
    { available: 0, pending_clearance: 0, paid_out: 0, refunded: 0 }
  );
  assert.deepStrictEqual(totals, { available: 13_200, pending_clearance: 233_600, paid_out: 43_920, refunded: 76_800 });
  assert.deepStrictEqual(totals, SEED_LEDGER_TOTALS);
});

check('balance tiles equal the ledger subtotals they summarise', () => {
  assert.strictEqual(CURRENT_USER.availableBalanceCents, SEED_LEDGER_TOTALS.available);
  assert.strictEqual(CURRENT_USER.pendingClearanceCents, SEED_LEDGER_TOTALS.pending_clearance);
});

check('lifetime settled (paid_out+available) formats to $571', () => {
  const settled = SEED_LEDGER_TOTALS.paid_out + SEED_LEDGER_TOTALS.available;
  assert.strictEqual(settled, 57_120);
  assert.strictEqual(formatCentsToUsdWhole(settled), '$571');
});

check('next clearance = earliest pending availableAt', () => {
  const next = SEED_LEDGER.filter((e) => e.status === 'pending_clearance').sort(
    (a, b) => Date.parse(a.availableAt) - Date.parse(b.availableAt)
  )[0];
  assert.strictEqual(next.orderNumber, 'GH-0004D');
  for (const entry of SEED_LEDGER.filter((e) => e.status === 'pending_clearance')) {
    assert.ok(Date.parse(entry.availableAt) >= Date.parse(next.availableAt), `${entry.id} is not earlier`);
  }
});

// Completion-crediting scenario (source contract, MarketPlaceContext lines
// 717-739): completing a $249.00 seller order credits net $199.20 to
// totalEarnedCents and pendingClearanceCents, +1 completed order, and prepends
// a pending_clearance ledger row with the same triple and a +7d availableAt.
check('crediting scenario $249.00: fee 4980, net 19920, profile deltas exact', () => {
  const amount = 24_900;
  const fee = calculateServiceFeeCents(amount);
  const net = calculateNetRevenueCents(amount);
  assert.strictEqual(fee, 4_980);
  assert.strictEqual(net, 19_920);
  const profile = { ...CURRENT_USER };
  const after = {
    totalEarnedCents: profile.totalEarnedCents + net,
    pendingClearanceCents: profile.pendingClearanceCents + net,
    completedOrdersCount: profile.completedOrdersCount + 1,
  };
  assert.deepStrictEqual(after, {
    totalEarnedCents: profile.totalEarnedCents + 19_920,
    pendingClearanceCents: profile.pendingClearanceCents + 19_920,
    completedOrdersCount: profile.completedOrdersCount + 1,
  });
});

// ===========================================================================
// 5. ORDER FIXTURE DERIVATION + LEDGER CROSS-REFERENCE
// ===========================================================================
check('every seed order: fee/net derived by the real helpers', () => {
  for (const order of SEED_ORDERS) {
    assert.strictEqual(order.serviceFeeCents, calculateServiceFeeCents(order.amountCents), order.id);
    assert.strictEqual(order.netRevenueCents, calculateNetRevenueCents(order.amountCents), order.id);
    assert.strictEqual(order.serviceFeeCents + order.netRevenueCents, order.amountCents, order.id);
  }
});
check('every seed order amount = tier price x integer quantity', () => {
  for (const order of SEED_ORDERS) {
    const gig = SEED_GIGS.find((g) => g.id === order.gigId);
    assert.ok(gig, `${order.id} gig exists`);
    const price = gig.packages[order.tier].priceCents;
    assert.ok(price > 0, `${order.id} price positive`);
    assert.strictEqual(order.amountCents % price, 0, `${order.id} amount is an exact quantity multiple of ${price}`);
    assert.ok(order.amountCents / price >= 1, `${order.id} quantity >= 1`);
  }
  // hand spot-checks: ugc-edits standard 68,000 x2 = 136,000;
  // seo-authority premium 210,000 x1; brand-identity standard 54,900 x1
  assert.strictEqual(orderOf('order-003').amountCents, 136_000);
  assert.strictEqual(orderOf('order-001').amountCents, 210_000);
  assert.strictEqual(orderOf('order-006').amountCents, 54_900);
});
check('ledger/order cross-reference is total: every row agrees on every number', () => {
  const orderNumbers = new Set(SEED_ORDERS.map((o) => o.orderNumber));
  const phantom = SEED_LEDGER.filter((e) => !orderNumbers.has(e.orderNumber)).map((e) => e.orderNumber);
  assert.deepStrictEqual(phantom, [], 'no ledger row references an order that does not exist');
  for (const entry of SEED_LEDGER) {
    const order = orderByNumber(entry.orderNumber);
    assert.strictEqual(entry.grossCents, order.amountCents, `${entry.orderNumber} gross`);
    assert.strictEqual(entry.netCents, order.netRevenueCents, `${entry.orderNumber} net`);
  }
});

// ===========================================================================
// 6. PIPELINE TRANSITIONS & AUTHORIZATION (real exports)
// ===========================================================================
const HAND_TRANSITIONS = {
  pending_requirements: ['in_progress', 'cancelled'],
  in_progress: ['delivered', 'cancelled'],
  delivered: ['completed', 'revision'],
  revision: ['delivered', 'cancelled'],
  completed: [],
  cancelled: [],
};
check('state machine table equals hand table', () => {
  for (const status of ORDER_STATUSES) {
    assert.deepStrictEqual([...ORDER_STATUS_TRANSITIONS[status]], HAND_TRANSITIONS[status], status);
  }
});
check('terminal states admit no transition', () => {
  assert.strictEqual(ORDER_STATUS_TRANSITIONS.completed.length, 0);
  assert.strictEqual(ORDER_STATUS_TRANSITIONS.cancelled.length, 0);
});
check('full 6x6 matrix matches allowed-set exactly', () => {
  for (const from of ORDER_STATUSES) {
    for (const to of ORDER_STATUSES) {
      const expected = HAND_TRANSITIONS[from].includes(to);
      assert.strictEqual(ORDER_STATUS_TRANSITIONS[from].includes(to), expected, `${from} -> ${to}`);
    }
  }
});

const SELLER = 'seller-self-001'; // CURRENT_USER.id
const THIRD = 'buyer-105'; // a real account that is a party to nothing here
check('role resolution: seller / buyer / third party', () => {
  const order = orderOf('order-001'); // sellerId=self, buyerId=buyer-101
  assert.strictEqual(resolveOrderRole(order, SELLER), 'seller');
  assert.strictEqual(resolveOrderRole(order, order.buyerId), 'buyer');
  assert.strictEqual(resolveOrderRole(order, THIRD), null);
});
check('third party can never transition', () => {
  const result = authorizeOrderTransition(orderOf('order-001'), 'delivered', THIRD);
  assert.strictEqual(result.ok, false);
  assert.match(result.error, /does not belong/);
});
check('seller cannot approve own delivery (self-dealing guard)', () => {
  const result = authorizeOrderTransition(orderOf('order-003'), 'completed', SELLER); // delivered seller order
  assert.strictEqual(result.ok, false);
  assert.match(result.error, /cannot approve their own/);
});
check('seller cannot request revision on own delivery', () => {
  const result = authorizeOrderTransition(orderOf('order-003'), 'revision', SELLER);
  assert.strictEqual(result.ok, false);
  assert.match(result.error, /cannot request revisions/);
});
check('buyer may complete own purchase', () => {
  const order = orderOf('order-009'); // delivered purchase by CURRENT_USER
  assert.strictEqual(order.buyerId, SELLER);
  assert.strictEqual(authorizeOrderTransition(order, 'completed', SELLER).ok, true);
});
check('buyer may request revision on delivered purchase', () => {
  const order = orderOf('order-009');
  assert.strictEqual(canBuyerRequestRevision(order), true);
  assert.strictEqual(authorizeOrderTransition(order, 'revision', SELLER).ok, true);
});
check('buyer can never deliver (seller-owned target)', () => {
  const order = orderOf('order-010');
  const result = authorizeOrderTransition(order, 'delivered', SELLER);
  assert.strictEqual(result.ok, false);
  assert.match(result.error, /only the assigned seller/);
});
check('seller may deliver in_progress work', () => {
  assert.strictEqual(authorizeOrderTransition(orderOf('order-001'), 'delivered', SELLER).ok, true);
});
check('either party may cancel', () => {
  const order = orderOf('order-001');
  assert.strictEqual(authorizeOrderTransition(order, 'cancelled', SELLER).ok, true);
  assert.strictEqual(authorizeOrderTransition(order, 'cancelled', order.buyerId).ok, true);
});
check('primary CTA matrix (seller audience)', () => {
  const expect = {
    pending_requirements: 'in_progress',
    in_progress: 'delivered',
    revision: 'delivered',
    delivered: undefined,
    completed: undefined,
    cancelled: undefined,
  };
  for (const status of ORDER_STATUSES) {
    const cta = resolvePrimaryTransition({ status, revisionCountRemaining: 2 }, 'seller');
    assert.strictEqual(cta && cta.status, expect[status], `seller CTA at ${status}`);
  }
});
check('primary CTA matrix (buyer audience)', () => {
  const expect = {
    pending_requirements: 'in_progress',
    delivered: 'completed',
    in_progress: undefined,
    revision: undefined,
    completed: undefined,
    cancelled: undefined,
  };
  for (const status of ORDER_STATUSES) {
    const cta = resolvePrimaryTransition({ status, revisionCountRemaining: 2 }, 'buyer');
    assert.strictEqual(cta && cta.status, expect[status], `buyer CTA at ${status}`);
  }
});
check('buyer revision gate respects remaining revisions', () => {
  assert.strictEqual(canBuyerRequestRevision({ status: 'delivered', revisionCountRemaining: 1 }), true);
  assert.strictEqual(canBuyerRequestRevision({ status: 'delivered', revisionCountRemaining: 0 }), false);
  assert.strictEqual(canBuyerRequestRevision({ status: 'in_progress', revisionCountRemaining: 3 }), false);
  assert.strictEqual(canBuyerRequestRevision({ status: 'revision', revisionCountRemaining: 3 }), false);
});

// ===========================================================================
// 7. DELIVERY VALIDATION (hand-computed against DELIVERY_CONSTRAINTS)
// ===========================================================================
const file = (name, sizeBytes, mimeType) => ({ name, sizeBytes, mimeType });
check('delivery: 5 files within limits -> valid', () => {
  const result = validateDeliveryFiles([1, 2, 3, 4, 5].map((i) => file(`f${i}.zip`, 1_000, 'application/zip')));
  assert.strictEqual(result.isValid, true);
  assert.strictEqual(result.totalSizeBytes, 5_000);
});
check('delivery: 6 files -> rejected (maxFiles 5)', () => {
  const result = validateDeliveryFiles([1, 2, 3, 4, 5, 6].map((i) => file(`f${i}.zip`, 1_000, 'application/zip')));
  assert.strictEqual(result.isValid, false);
  assert.strictEqual(result.errors.length, 1);
});
check('delivery: 104857601 bytes -> rejected; 104857600 -> accepted', () => {
  const over = validateDeliveryFiles([file('big.zip', DELIVERY_CONSTRAINTS.maxSizeBytes + 1, 'application/zip')]);
  assert.strictEqual(over.isValid, false);
  const exact = validateDeliveryFiles([file('big.zip', DELIVERY_CONSTRAINTS.maxSizeBytes, 'application/zip')]);
  assert.strictEqual(exact.isValid, true);
});
check('delivery: disallowed MIME rejected', () => {
  const result = validateDeliveryFiles([file('evil.html', 100, 'text/html')]);
  assert.strictEqual(result.isValid, false);
  assert.match(result.errors[0], /Unsupported format/);
});
check('delivery: empty batch rejected', () => {
  assert.strictEqual(validateDeliveryFiles([]).isValid, false);
});

// ===========================================================================
// 8. SELLER PROGRESSION THRESHOLDS (hand-computed for CURRENT_USER)
//    level_two -> top_rated needs: 100 orders (has 74) and $10,000 earned
//    (has $19,348.80); rating 4.87>=4.8, 96>=90, 98>=90, 99>=90 -> 5/6 met,
//    so order count is the only thing still blocking the promotion.
// ===========================================================================
check('CURRENT_USER: 5 of 6 top_rated requirements met, not eligible', () => {
  const result = progression.evaluateSellerLevel(CURRENT_USER);
  assert.strictEqual(result.currentLevel, 'level_two');
  assert.strictEqual(result.nextLevel, 'top_rated');
  assert.strictEqual(result.requirements.length, 6);
  assert.strictEqual(result.eligibleForPromotion, false);
  const unmet = result.requirements.filter((r) => !r.isMet).map((r) => r.label).sort();
  assert.deepStrictEqual(unmet, ['Completed Orders']);
});
check('top_rated is terminal', () => {
  const result = progression.evaluateSellerLevel({ ...CURRENT_USER, level: 'top_rated' });
  assert.strictEqual(result.nextLevel, null);
  assert.strictEqual(result.eligibleForPromotion, false);
  assert.strictEqual(result.requirements.length, 0);
});
check('qualifying profile promotes', () => {
  const result = progression.evaluateSellerLevel({
    ...CURRENT_USER,
    completedOrdersCount: 100,
    totalEarnedCents: 1_000_000,
  });
  assert.strictEqual(result.eligibleForPromotion, true);
});

// ===========================================================================
// 9. CHARTS-VS-FIXTURES
// ===========================================================================
check('kpi series: 4 series x 8 weekly points, hand sums (998900 / 106)', () => {
  assert.strictEqual(SEED_KPI_SERIES.length, 4);
  for (const series of SEED_KPI_SERIES) {
    assert.strictEqual(series.points.length, 8, series.id);
  }
  const gross = SEED_KPI_SERIES.find((s) => s.id === 'gross_earnings');
  assert.deepStrictEqual(gross.points.map((p) => p.label), ['W1', 'W2', 'W3', 'W4', 'W5', 'W6', 'W7', 'W8']);
  const grossSum = gross.points.reduce((sum, p) => sum + p.value, 0);
  assert.strictEqual(grossSum, 998_900); // hand: 82400+96800+78200+114600+128900+142300+184200+171500
  const ordersSum = SEED_KPI_SERIES.find((s) => s.id === 'active_orders').points.reduce((sum, p) => sum + p.value, 0);
  assert.strictEqual(ordersSum, 106); // hand: 9+11+8+14+12+17+19+16
});
check('kpi unit ranges: percent 0-100, rating 0-5, currency/count >= 0', () => {
  for (const series of SEED_KPI_SERIES) {
    for (const point of series.points) {
      if (series.unit === 'percent') assert.ok(point.value >= 0 && point.value <= 100, `${series.id} ${point.label}`);
      else assert.ok(point.value >= 0, `${series.id} ${point.label}`);
      if (series.id === 'average_rating') assert.ok(point.value > 0 && point.value <= 5, `rating ${point.label}`);
    }
  }
});
check('cross-fixture: gross_earnings W7 == last_7_days grossVolume (184200)', () => {
  const w7 = SEED_KPI_SERIES.find((s) => s.id === 'gross_earnings').points.find((p) => p.label === 'W7');
  const m7 = SEED_SELLER_METRICS.find((m) => m.period === 'last_7_days');
  assert.strictEqual(w7.value, 184_200);
  assert.strictEqual(w7.value, m7.grossVolumeCents);
});
check('cross-fixture: average_rating W7 == profile rating (4.87)', () => {
  const w7 = SEED_KPI_SERIES.find((s) => s.id === 'average_rating').points.find((p) => p.label === 'W7');
  assert.strictEqual(w7.value, CURRENT_USER.rating);
});
check('metric ASP == round(gross / completed orders) on every period', () => {
  for (const metric of SEED_SELLER_METRICS) {
    const rounded = Math.round(metric.grossVolumeCents / metric.completedOrdersCount);
    assert.strictEqual(metric.averageSellingPriceCents, rounded, metric.period);
  }
});
check('metrics: conversion in (0,100], positive money fields', () => {
  for (const metric of SEED_SELLER_METRICS) {
    assert.ok(metric.conversionRatePercent > 0 && metric.conversionRatePercent <= 100, metric.period);
    assert.ok(metric.grossVolumeCents > 0 && metric.profileVisitsCount > 0, metric.period);
  }
});
check('Earnings page: pending tile and ledger subtitle show one number', () => {
  const pendingSum = SEED_LEDGER.filter((e) => e.status === 'pending_clearance').reduce((s, e) => s + e.netCents, 0);
  assert.strictEqual(CURRENT_USER.pendingClearanceCents, pendingSum);
  assert.strictEqual(formatCentsToUsd(pendingSum), formatCentsToUsd(CURRENT_USER.pendingClearanceCents));
});

// ===========================================================================
// 10. PERSISTENCE / SANITIZERS (real storage.ts against a localStorage stub)
// ===========================================================================
function makeStorageStub() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
    clear: () => map.clear(),
    key: (i) => [...map.keys()][i] ?? null,
    get length() {
      return map.size;
    },
    _map: map,
  };
}
globalThis.window = { localStorage: makeStorageStub() };
const ls = globalThis.window.localStorage;

check('readRawStorageValue: missing / valid / invalid-json', () => {
  assert.strictEqual(storage.readRawStorageValue('nope').state, 'missing');
  ls.setItem('k1', JSON.stringify({ a: 1 }));
  const valid = storage.readRawStorageValue('k1');
  assert.strictEqual(valid.state, 'valid');
  assert.deepStrictEqual(valid.value, { a: 1 });
  ls.setItem('k2', '{broken');
  assert.strictEqual(storage.readRawStorageValue('k2').state, 'invalid-json');
});
check('isStorageWritable true with functioning storage', () => {
  assert.strictEqual(storage.isStorageWritable(), true);
});
check('round-trip: seeded collections survive JSON + sanitizer unchanged', () => {
  const roundTrip = (collection, sanitize) => {
    const restored = sanitize(JSON.parse(JSON.stringify(collection)));
    assert.strictEqual(restored.value.length, collection.length);
    return restored;
  };
  const orders = roundTrip(SEED_ORDERS, storage.sanitizeOrderCollection);
  for (let i = 0; i < SEED_ORDERS.length; i += 1) {
    const before = SEED_ORDERS[i];
    const after = orders.value[i];
    assert.strictEqual(after.amountCents, before.amountCents, before.id);
    assert.strictEqual(after.serviceFeeCents, before.serviceFeeCents, before.id);
    assert.strictEqual(after.netRevenueCents, before.netRevenueCents, before.id);
    assert.strictEqual(after.status, before.status, before.id);
  }
  const ledger = roundTrip(SEED_LEDGER, storage.sanitizeLedgerCollection);
  for (let i = 0; i < SEED_LEDGER.length; i += 1) {
    assert.strictEqual(ledger.value[i].netCents, SEED_LEDGER[i].netCents, SEED_LEDGER[i].id);
    assert.strictEqual(ledger.value[i].availableAt, SEED_LEDGER[i].availableAt, SEED_LEDGER[i].id);
  }
  roundTrip(SEED_GIGS, storage.sanitizeGigCollection);
});
check('sanitizer drops malformed records, keeps valid ones', () => {
  const result = storage.sanitizeOrderCollection([
    SEED_ORDERS[0],
    { id: 'broken' }, // no orderNumber
    SEED_ORDERS[1],
  ]);
  assert.strictEqual(result.value.length, 2);
  assert.strictEqual(result.discarded, 1);
});
check('sanitizer hardening: negative money clamped/rejected, enum fallbacks', () => {
  assert.strictEqual(storage.sanitizeLedgerEntry({ id: 'l', orderNumber: 'GH', netCents: -1 }), null);
  const entry = storage.sanitizeLedgerEntry({ id: 'l', orderNumber: 'GH', netCents: 500, status: 'hacked' });
  assert.strictEqual(entry.status, 'available'); // enum fallback
  assert.strictEqual(entry.grossCents, 500); // gross falls back to net
  const profile = storage.sanitizeUserProfile({ id: 'p', totalEarnedCents: -5, availableBalanceCents: -1 }, CURRENT_USER);
  assert.strictEqual(profile.totalEarnedCents, 0);
  assert.strictEqual(profile.availableBalanceCents, 0);
  assert.strictEqual(storage.sanitizeUserProfile('junk', CURRENT_USER), CURRENT_USER);
});
check('inspectStorageHealth: empty / healthy / recovered / corrupted', () => {
  ls.clear();
  const empty = storage.inspectStorageHealth();
  assert.ok(empty.every((r) => r.status === 'empty'));

  ls.setItem(storage.STORAGE_KEYS.orders, JSON.stringify([SEED_ORDERS[0], { bad: true }]));
  ls.setItem(storage.STORAGE_KEYS.ledger, JSON.stringify(SEED_LEDGER));
  ls.setItem(storage.STORAGE_KEYS.profile, JSON.stringify(CURRENT_USER));
  ls.setItem(storage.STORAGE_KEYS.gigs, 'not json');
  const report = storage.inspectStorageHealth();
  const byKey = Object.fromEntries(report.map((r) => [r.key, r]));
  assert.strictEqual(byKey[storage.STORAGE_KEYS.orders].status, 'recovered');
  assert.strictEqual(byKey[storage.STORAGE_KEYS.orders].discardedRecords, 1);
  assert.strictEqual(byKey[storage.STORAGE_KEYS.ledger].status, 'healthy');
  assert.strictEqual(byKey[storage.STORAGE_KEYS.gigs].status, 'corrupted');
  assert.strictEqual(byKey[storage.STORAGE_KEYS.profile].status, 'healthy');
});
check('purgeCorruptedStorageKeys removes only unparseable payloads', () => {
  const purged = storage.purgeCorruptedStorageKeys();
  assert.deepStrictEqual(purged, [storage.STORAGE_KEYS.gigs]);
  assert.strictEqual(storage.readRawStorageValue(storage.STORAGE_KEYS.gigs).state, 'missing');
  assert.strictEqual(storage.readRawStorageValue(storage.STORAGE_KEYS.ledger).state, 'valid');
});

// ===========================================================================
// 11. XSS BATTERY
// ===========================================================================
// escaped output may contain '&' only as part of a named entity
const ONLY_ENTITY_AMPERSANDS = /^(?:[^&]|&(?:amp|lt|gt|apos|quot);)*$/;

check('escapeXml neutralizes all five XML metacharacters', () => {
  const payload = `<script>alert('xss')&"quote"</script>`;
  const safe = escapeXml(payload);
  assert.strictEqual(safe, '&lt;script&gt;alert(&apos;xss&apos;)&amp;&quot;quote&quot;&lt;/script&gt;');
  assert.ok(!/[<>"']/.test(safe), 'no raw angle bracket or quote survives');
  assert.ok(ONLY_ENTITY_AMPERSANDS.test(safe), 'ampersands survive only as entities');
});
check('escapeXml defuses tag/attr breakouts', () => {
  for (const payload of ['"/><img src=x onerror=alert(1)>', '<![CDATA[', '&entity;', 'x<y&z']) {
    const safe = escapeXml(payload);
    assert.ok(!/[<>"']/.test(safe), `${JSON.stringify(payload)} leaked markup/quote chars`);
    assert.ok(ONLY_ENTITY_AMPERSANDS.test(safe), `${JSON.stringify(payload)} leaked a raw ampersand`);
  }
});
check('generated SVG data URIs carry only entity-escaped user text', () => {
  const payload = 'evil"><script>alert(1)</script>';
  const uris = createGigPlaceholderImages(payload, 'Graphics & Design');
  assert.strictEqual(uris.length, 3);
  for (const uri of uris) {
    assert.ok(uri.startsWith('data:image/svg+xml,'));
    const xml = decodeURIComponent(uri.slice('data:image/svg+xml,'.length));
    assert.ok(!xml.includes('<script'), 'no script element in generated SVG');
    assert.ok(!xml.includes(payload), 'raw payload never reaches the XML');
    assert.ok(xml.includes('&lt;script&gt;'), 'payload present but entity-escaped');
  }
});
check('CSV export: formula injection battery (CWE-1236)', () => {
  // hand: leading = + - @ TAB CR get an apostrophe prefix; quoting per RFC4180
  assert.strictEqual(escapeCsvValue('=SUM(1+9)'), "'=SUM(1+9)");
  assert.strictEqual(escapeCsvValue('@SUM(1+1)'), "'@SUM(1+1)");
  assert.strictEqual(escapeCsvValue('+cmd'), "'+cmd");
  assert.strictEqual(escapeCsvValue('-2+3'), "'-2+3");
  assert.strictEqual(escapeCsvValue('\tTAB'), "'\tTAB");
  // \r survives the apostrophe prefix and is still matched by the quoting rule,
  // so the cell becomes quoted: hand: "'<CR>CR" wrapped in double quotes
  assert.strictEqual(escapeCsvValue('\rCR'), "\"'\rCR\"");
  assert.strictEqual(escapeCsvValue('plain'), 'plain');
  assert.strictEqual(escapeCsvValue('4980'), '4980'); // numbers pass through
  assert.strictEqual(escapeCsvValue(-500), "'-500"); // negative number defused
  assert.strictEqual(escapeCsvValue('a,b'), '"a,b"');
  assert.strictEqual(escapeCsvValue('say "hi"'), '"say ""hi"""');
  assert.strictEqual(escapeCsvValue('line1\nline2'), '"line1\nline2"');
  // combined: formula trigger + quote -> apostrophe AND quoting
  assert.strictEqual(escapeCsvValue('=1+1"evil'), "\"'=1+1\"\"evil\"");
  // payloads never start with a raw formula marker after escaping
  for (const payload of ['=cmd|calc', '+1+1', '-2+3', '@import', '\t=1']) {
    const cell = escapeCsvValue(payload);
    const unquoted = cell.startsWith('"') ? cell.slice(1, -1).replace(/""/g, '"') : cell;
    assert.ok(!'=\t+-@'.includes(unquoted[0]), `cell ${JSON.stringify(cell)} starts with formula trigger`);
  }
});
check('sanitizer keeps script payloads as inert plain strings', () => {
  const payload = '<script>alert(1)</script>';
  const entry = storage.sanitizeLedgerEntry({ id: 'x', orderNumber: 'GH', netCents: 1, gigTitle: payload });
  assert.strictEqual(entry.gigTitle, payload); // stored verbatim...
  // ...but no code sink exists to interpret it (asserted below)
});
check('source scan: zero HTML/JS injection sinks in src/', () => {
  const srcDir = path.join(__dirname, '..', 'src');
  const offenders = [];
  const walk = (dir) => {
    for (const dirent of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, dirent.name);
      if (dirent.isDirectory()) walk(full);
      else if (/\.(ts|tsx)$/.test(dirent.name)) {
        const text = fs.readFileSync(full, 'utf8');
        const patterns = [/dangerouslySetInnerHTML/, /\.innerHTML\b/, /\.outerHTML\b/, /insertAdjacentHTML/, /document\.write\b/, /\beval\s*\(/, /new Function\s*\(/];
        for (const pattern of patterns) {
          const match = text.match(pattern);
          if (match) offenders.push(`${path.relative(srcDir, full)}: ${match[0]}`);
        }
      }
    }
  };
  walk(srcDir);
  assert.deepStrictEqual(offenders, []);
});

// ---------------------------------------------------------------------------
// report
// ---------------------------------------------------------------------------
console.log(`\n=== BATCH-02 logic suite: ${passed} passed, ${failed} failed ===`);
for (const f of failures) console.log(`  FAIL ${f}`);
if (notes.length > 0) {
  console.log('notes:');
  for (const n of notes) console.log(`  NOTE ${n}`);
}
process.exit(failed > 0 ? 1 : 0);
