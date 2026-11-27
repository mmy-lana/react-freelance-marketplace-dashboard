# GigHub - Freelance Marketplace Dashboard

A high-performance freelance marketplace dashboard built with React, Tailwind CSS, and TypeScript. Featuring dual-persona domain partitioning (Seller vs. Buyer), real-time SLA countdown timers, a deterministic seed dataset, reactive local state with transactional rollback, and headless browser automated verification.

- **Repository:** [https://github.com/mmy-lana/react-freelance-marketplace-dashboard](https://github.com/mmy-lana/react-freelance-marketplace-dashboard)
- **Live Deployment:** [https://react-freelance-marketplace-dashboa.vercel.app](https://react-freelance-marketplace-dashboa.vercel.app)

---

## Overview

GigHub simulates an end-to-end creative service platform modeled after modern service marketplaces. The application enforces complete domain separation between service providers and clients, preventing privilege escalation, revenue misattribution, and unauthorized state mutations across the order lifecycle.

---

## Architectural Highlights

### 1. Dual-Persona Role Isolation (Seller vs. Buyer)
The application dynamically re-projects navigation, accessible views, and order workflows based on the active role:

- **Seller Mode:**
  - **Marketplace Explorer:** Analyze active listings against marketplace benchmarks and toggle listing visibility (`active` / `paused`).
  - **Seller Dashboard:** Real-time KPI telemetry (Gross Earnings, Active Orders, Completion Rate, Average Rating), historical sparklines, and algorithmic tier progression tracking.
  - **Incoming Orders:** Fulfilment queue scoped strictly to `order.sellerId === currentUser.id`. Actions permitted: `Start work`, `Deliver work` (with multi-file validation).
  - **Earnings & Payouts:** Ledger tracking available balances, pending escrow clearance countdowns, and formula-safe CSV financial exports.
  - **Seller Profile:** Public reputation metrics, tier progress checklist, and local storage integrity reports.

- **Buyer Mode:**
  - **Gig Explorer:** Multi-facet catalog search with 300ms query debouncing, category pills, budget sliders, and delivery timeframe filters.
  - **My Purchases:** Order queue scoped strictly to `order.buyerId === currentUser.id`. Actions permitted: `Submit requirements`, `Request revision`, `Approve & complete`.
  - **Buyer Account:** Purchase statistics, revision consumption counters, and released escrow history. Seller financials and tier progression are strictly concealed.

### 2. Guarded Order Lifecycle Machine
Every state transition passes through `authorizeOrderTransition` prior to execution:
- `pending_requirements` -> `in_progress` (Buyer submits questionnaire or seller initiates)
- `in_progress` -> `delivered` (Authorized seller only, requires file attachment meeting size/MIME constraints)
- `delivered` -> `revision` (Authorized buyer only, decrements remaining revisions)
- `delivered` -> `completed` (Authorized buyer only; escrow released; wallet balance credited only if the active profile is the assigned seller)
- `cancelled` (Terminal state)

Self-approval and self-dispute are blocked at the engine level.

### 3. Defensive Engineering & Security Hardening
- **Escrow Attribution (FIN-01):** Crediting is guarded by `order.sellerId === profile.id`. Buyers approving third-party orders release escrow without inflating their own balances.
- **Access Control (SEC-01):** Actor-to-role validation prevents unauthorized transitions across all mutation handlers.
- **XML Sanitization (SEC-02):** Dynamic SVG generation utilizes `escapeXml()` to neutralize XML entity injection and prevent rendering failures.
- **CSV Formula Injection Mitigation (SEC-03 / CWE-1236):** Ledger exports prefix cells starting with `=`, `+`, `-`, `@`, `\t`, or `\r` with a single apostrophe.
- **Transactional Storage (DATA-01):** State synchronization across multiple local storage keys is managed as a unified snapshot; quota rejections trigger automatic in-memory rollback.
- **Icon Policy Enforcement (CODE-01):** Pictographic emojis are replaced with Lucide SVG primitives, verified via automated AST linting.

---

## Tech Stack

- **Framework:** React (dependency versions pinned in `package.json`)
- **Styling:** Tailwind CSS (Modern CSS-first configuration via `@theme`)
- **Language:** TypeScript (Strict mode enabled)
- **Bundler:** Vite
- **Icons:** Lucide React (Zero decorative emojis)
- **State & Storage:** Custom reactive hook bus (`useLocalStorageSync`) with cross-tab and in-tab event synchronization
- **Testing:** Logic-level assertion suite (94 checks, `pnpm test`) and Puppeteer Core (headless Chromium verification harness)
- **Package Manager:** `pnpm` (Strict)

---

## Design System

One deliberate palette, declared once in `src/index.css` under `@theme`, and enforced by lint so it cannot drift back to framework defaults.

**Direction:** warm graphite paper under a single cool interactive signal. Surfaces sit at hue ~35deg (bone-charcoal, `#131110` canvas), so the amber-warm neutrals carry the product's craft and money surfaces, while periwinkle is the *only* hue that means "this is clickable". Marigold deliberately doubles as both the money/tier accent and the warning signal, which is why warnings never use a red tint - coral is reserved for genuinely destructive outcomes.

| Role | Token | Hex | Contrast on `surface` (`surface-raised`) |
|---|---|---|---|
| Canvas / page | `canvas`, `canvas-deep` | `#131110`, `#0c0b0a` | base |
| Surface | `surface`, `surface-raised`, `surface-sunken` | `#1b1917`, `#26231f`, `#161412` | base |
| Hairline / strong hairline | `line`, `line-strong` | `#3a342c`, `#7a6c58` | 3.43:1 (3.06:1) — non-text UI |
| Body ink | `ink` | `#f7f2e8` | 15.71:1 (14.02:1) |
| Secondary ink | `ink-muted` | `#cfc6b3` | 10.34:1 (9.22:1) |
| Tertiary ink | `ink-faint` | `#ab9f88` | 6.72:1 (5.99:1) |
| Interactive signal | `brand` / `brand-fill` / `brand-soft` | `#9daaff` / `#7e8df6` / `#c6ccff` | 8.04:1 (7.17:1); `brand-ink` on `brand-fill` = 6.12:1 |
| Money & warning | `accent` / `accent-fill` / `accent-soft` | `#e9b45c` / `#d9a24a` / `#f6d6a1` | 9.31:1 (8.30:1); `accent-ink` on `accent-fill` = 7.71:1 |
| Achieved / success | `success` / `success-fill` / `success-soft` | `#59c79a` / `#2fa97b` / `#a9e6cc` | 8.40:1 (7.49:1); `success-ink` on `success-fill` = 5.62:1 |
| Destructive | `danger` / `danger-fill` / `danger-soft` | `#f0737a` / `#d9535c` / `#f8bfc0` | 6.21:1 (5.54:1); `danger-ink` on `danger-fill` = 4.70:1 |
| Informational | `info` / `info-fill` / `info-soft` | `#79bbef` / `#4e9bda` / `#bfdff8` | 8.49:1 (7.57:1); `info-ink` on `info-fill` = 5.96:1 |

Rules that keep it honest:

- **Five signalled hues, no more:** periwinkle (interaction), marigold (money/warning), jade (achieved), coral (destructive), sky (informational). Everything else is a warm neutral, so colour always means something.
- **No stock palettes.** `scripts/lint.mjs` fails the build on any `*-slate-*`, `*-emerald-*`, `*-indigo-*`, `*-rose-*` … utility, so a default Tailwind palette cannot creep back in.
- **No raw hex outside the token layer.** The same lint rejects hex literals in components; generated SVG artwork (`src/utils/seedData.ts`) is the documented exception, because a data URI cannot resolve CSS custom properties. The sparkline paints with `currentColor` for exactly this reason.
- **Text tokens are chosen by measurement,** not by eye: every ratio above is computed against the composited background it renders on, at the deepest surface a token can land on (`surface-raised`, in parentheses). The browser battery re-checks the same ratios at five viewports by alpha-compositing every translucent layer.
- **Self-hosted type.** Inter (400/500/600/700) and Space Grotesk (500/600/700) ship as `woff2` in `public/fonts` and are preloaded, so the dashboard renders its real typeface offline and in the first paint instead of waiting on a third-party font CDN.

---

## Getting Started

### Prerequisites
- Node.js (LTS recommended)
- `pnpm` installed globally:
  ```bash
  corepack enable
  corepack prepare pnpm@latest --activate
  ```

### Installation
1. Clone the repository:
   ```bash
   git clone https://github.com/mmy-lana/react-freelance-marketplace-dashboard.git
   cd react-freelance-marketplace-dashboard
   ```
2. Install dependencies:
   ```bash
   pnpm install
   ```

### Development
Start the local development server:
```bash
pnpm dev
```

### Production Build
Typecheck and build the optimized distribution bundle:
```bash
pnpm build
```

Preview the production build locally:
```bash
pnpm preview
```

---

## Quality Assurance & Verification

The project includes an end-to-end headless browser verification harness that runs against a live production preview build across five mandatory viewports:
- Mobile Small: `360px x 740px`
- Mobile Medium: `390px x 844px`
- Mobile Large: `430px x 932px`
- Tablet: `768px x 1024px`
- Desktop: `1280px x 900px`

### Available Verification Scripts

- **Full Verification Pipeline (Build + Lint + Responsive Verification + Security Audit):**
  ```bash
  pnpm verify
  ```
- **Typecheck:**
  ```bash
  pnpm typecheck
  ```
- **Lint (Source Hygiene Rules + Zero Emoji Icon Policy):**
  ```bash
  pnpm lint
  ```
- **Logic Test Suite (94 assertions over the compiled domain modules):**
  ```bash
  pnpm test
  ```
- **Icon Policy Lint (Zero Emoji Gate):**
  ```bash
  pnpm lint:icons
  ```
- **Audit Suite (Phase 6 Security & Domain Isolation):**
  ```bash
  pnpm verify:audit
  ```

`scripts/verify.mjs` carries the DOM contracts for the phases this product was built through. Phases 1-4 describe the interim foundation and design-system routes that the marketplace shell replaced, so `pnpm verify` runs the two phases that exist in the shipped app (5: responsive flows, 6: security and domain isolation), and the script defaults to phase 6 when invoked without an argument.

### Claim Verification (README Claim Rows)

Every substantive claim made in this README is captured below and mapped to the automated run that exercises it (`pnpm test`, `pnpm lint`, `pnpm verify`). The logic suite runs 94 assertions and leaves no open notes: the demo ledger is not a second hand-written table but a projection of the order list, so every row is generated from an order, its clearance window and the platform fee. The suite asserts that projection directly (one row per settled order, none for work still in flight, the 7-day window, and totals that equal the ledger subtotals shown on the Earnings tiles).

| # | README claim | Evidence run | Result |
|---|---|---|---|
| 1 | Dual-persona role isolation (seller/buyer views & workflows) | `pnpm test` §5–7, §9 + browser battery (5 viewports) | Verified |
| 2 | Guarded order lifecycle; self-approval/self-dispute blocked | `pnpm test` §6 pipeline transitions & authorization | Verified |
| 3 | Escrow attribution (FIN-01) | `pnpm test` §1 fee/net math + §3–4 ledger projection | Verified |
| 4 | Access control (SEC-01) actor-to-role validation | `pnpm test` §6 authorization matrix | Verified |
| 5 | XML sanitization (SEC-02) | `pnpm test` §11 XSS battery | Verified |
| 6 | CSV formula-injection mitigation (SEC-03 / CWE-1236) | `pnpm test` §11 XSS battery | Verified |
| 7 | Transactional storage & rollback (DATA-01) | `pnpm test` §10 persistence/sanitizers | Verified |
| 8 | Icon policy (CODE-01), zero decorative emojis | `pnpm lint` (icon scan) | Verified |
| 9 | Earnings/payout math, money parsing & formatting | `pnpm test` §1–3 (94/94 assertions) | Verified |
| 10 | Delivery file constraints & tier progression thresholds | `pnpm test` §7–8 (hand-computed cases) | Verified |
| 11 | Deterministic seed dataset & chart series | `pnpm test` §4 (ledger projection), §9 | Verified; ledger and orders agree on every row |
| 12 | Headless verification across 5 mandatory viewports | `pnpm verify` browser battery | Verified |
| 13 | Marketplace benchmark comparisons (Marketplace Explorer) | benchmark values come from the seed dataset | Basis disclosed: sample data (in-app sample-data banner) |

---

## Directory Structure

```
├── scripts/
│   ├── lint.mjs                # Source hygiene lint (debugger/console/any/var/dialogs)
│   ├── lint-icons.mjs          # AST/regex scanner preventing pictographic character leaks
│   ├── verify-logic.cjs        # Logic-level assertion suite over compiled domain modules
│   └── verify.mjs              # Headless Chrome test runner across 5 viewports
├── src/
│   ├── components/
│   │   ├── compound/           # Compound feature molecules (GigCard, TierMatrix, Countdown, Rows)
│   │   ├── domain/             # Complete domain views (Explorer, Dashboard, Queue, Earnings, Profile)
│   │   ├── primitives/         # Atomic accessible primitives (Button, Input, Select, Modal, Tabs)
│   │   └── shell/              # Application layout (AppHeader, MobileNav, SampleDataBanner)
│   ├── context/
│   │   ├── MarketplaceContext.tsx # Central transactional data repository & mutation engine
│   │   └── ToastContext.tsx       # Accessible non-blocking toast notifications
│   ├── hooks/
│   │   ├── useDebounce.ts         # High-frequency search stream throttling
│   │   ├── useLocalStorageSync.ts # Reactive storage hook with CustomEvent bus
│   │   ├── useOrderCountdown.ts   # Second-by-second SLA timer computation
│   │   └── useSellerProgression.ts# Pure seller tier evaluation engine
│   ├── types/
│   │   └── marketplace.ts      # Pure TypeScript interfaces, DTOs, and transition matrices
│   ├── utils/
│   │   ├── currency.ts         # Integer-cents financial formatting & fee calculations
│   │   ├── date.ts             # Pure countdown diffing, relative time, and SLA urgency
│   │   ├── id.ts               # Safe UUID generator with timestamp fallback
│   │   ├── seedData.ts         # Deterministic offline dataset with XML-escaped SVG artwork
│   │   └── storage.ts          # Schema sanitizer, integrity verification, and repair logic
│   ├── App.tsx                 # View routing, persona gating, and main layout container
│   ├── index.css               # Tailwind CSS tokens, typography, and animation definitions
│   └── main.tsx                # Application root mounting
├── index.html                  # HTML5 shell with viewport-fit meta headers
├── LICENSE                     # MIT license text (mirrored by the `license` field in package.json)
├── package.json
├── tsconfig.json
└── vite.config.ts
```

---

## License

This project is licensed under the MIT License.
