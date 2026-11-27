import { Database, Gauge, Receipt, RotateCcw, ShieldCheck } from 'lucide-react';
import { Avatar } from '../primitives/Avatar';
import { Badge, SellerLevelBadge } from '../primitives/Badge';
import { Button } from '../primitives/Button';
import { useMarketplace } from '../../context/MarketplaceContext';
import { useSellerProgression } from '../../hooks/useSellerProgression';
import { cn } from '../../utils/cn';
import { formatCentsToUsd, formatCentsToUsdWhole } from '../../utils/currency';
import { formatAbsoluteDate } from '../../utils/date';

const STORAGE_TONES = {
  empty: 'border-line-strong/70 bg-surface-raised/40 text-ink',
  healthy: 'border-brand/40 bg-brand/10 text-brand-soft',
  recovered: 'border-accent/40 bg-accent/10 text-accent-soft',
  corrupted: 'border-danger/40 bg-danger/10 text-danger-soft',
} as const;

/**
 * Profile workspace for both personas.
 *
 * Seller mode exposes reputation, tier progression, listing health and the
 * storage integrity report. Buyer mode replaces every seller-only surface --
 * tier progression, lifetime earnings and seller performance metrics -- with
 * purchase statistics, because those numbers are not the buyer's to see.
 */
export function SellerProfileView(): React.JSX.Element {
  const {
    currentUser,
    gigs,
    orders,
    buyerOrders,
    myGigs,
    sellerMode,
    storageReports,
    hydrationSource,
    resetMarketplace,
  } = useMarketplace();
  const progression = useSellerProgression(currentUser);
  const isSellerMode = sellerMode === 'seller';

  const activeGigs = myGigs.filter((gig) => gig.status === 'active').length;
  const pausedGigs = myGigs.filter((gig) => gig.status === 'paused').length;
  const completedOrders = orders.filter((order) => order.status === 'completed').length;
  const completionRate =
    orders.length > 0 ? Math.round((completedOrders / orders.length) * 100) : currentUser.orderCompletionPercent;

  const activePurchases = buyerOrders.filter((order) =>
    ['pending_requirements', 'in_progress', 'delivered', 'revision'].includes(order.status)
  ).length;
  const lifetimeSpend = buyerOrders
    .filter((order) => order.status === 'completed')
    .reduce((sum, order) => sum + order.amountCents, 0);
  const revisionsUsed = buyerOrders.reduce(
    (sum, order) => sum + (order.revisionCountTotal - order.revisionCountRemaining),
    0
  );

  const profileStats = isSellerMode
    ? [
        { label: 'Completed orders', value: currentUser.completedOrdersCount.toLocaleString('en-US') },
        { label: 'Response rate', value: `${currentUser.responseRatePercent}%` },
        { label: 'Avg. response', value: `${currentUser.responseTimeHours}h` },
        { label: 'On-time delivery', value: `${currentUser.onTimeDeliveryPercent}%` },
      ]
    : [
        { label: 'Orders placed', value: buyerOrders.length.toLocaleString('en-US') },
        { label: 'Active deliveries', value: String(activePurchases) },
        { label: 'Completed purchases', value: String(completedOrders) },
        { label: 'Total spent', value: formatCentsToUsdWhole(lifetimeSpend) },
      ];

  return (
    <div data-testid="profile-view" data-profile-mode={sellerMode} className="space-y-6">
      <section
        className="flex flex-col gap-4 rounded-2xl border border-line/70 bg-surface/40 p-4 sm:flex-row sm:items-center sm:p-5"
        data-testid="profile-identity"
      >
        <Avatar src={currentUser.avatarUrl} name={currentUser.displayName} size="xl" level={currentUser.level} presence="online" />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-xl font-bold text-ink">{currentUser.displayName}</h2>
            {isSellerMode ? <SellerLevelBadge level={currentUser.level} size="md" /> : null}
          </div>
          <p className="text-sm text-ink-muted">@{currentUser.username} · {currentUser.title}</p>
          <p className="mt-1 text-xs text-ink-faint">
            Member since {formatAbsoluteDate(currentUser.memberSince)} · {currentUser.country}
          </p>
        </div>
        <div className="shrink-0 text-left sm:text-right">
          <p className="tabular text-2xl font-bold text-ink">{currentUser.rating.toFixed(2)}</p>
          <p className="text-xs text-ink-faint">{currentUser.ratingCount.toLocaleString('en-US')} reviews</p>
        </div>
      </section>

      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4" data-testid="profile-stats">
        {profileStats.map((stat) => (
          <div key={stat.label} className="rounded-2xl border border-line/70 bg-surface/40 px-3 py-3">
            <p className="text-xs text-ink-faint">{stat.label}</p>
            <p className="tabular mt-1 text-xl font-bold text-ink">{stat.value}</p>
          </div>
        ))}
      </section>

      <section className="grid gap-4 lg:grid-cols-2">
        {isSellerMode ? (
          <div
            className="rounded-2xl border border-line/70 bg-surface/40 p-4 sm:p-5"
            data-testid="profile-tier"
          >
          <h2 className="flex items-center gap-2 text-base font-semibold text-ink">
            <Gauge aria-hidden="true" className="size-4 text-brand" />
            Tier progress
          </h2>
          <p className="mt-1 text-sm text-ink-muted">
            {progression.nextLevelLabel
              ? `${progression.currentLevelLabel} → ${progression.nextLevelLabel}`
              : `${progression.currentLevelLabel} · highest tier reached`}
          </p>

          <div
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={progression.overallProgressPercent}
            aria-label="Progress toward the next seller tier"
            className="mt-4 h-2.5 w-full overflow-hidden rounded-full bg-surface-raised/60"
          >
            <div
              className="h-full rounded-full bg-success"
              style={{ width: `${progression.overallProgressPercent}%` }}
            />
          </div>

          <dl className="mt-4 grid grid-cols-2 gap-3">
            <div className="rounded-xl border border-line/70 bg-canvas/60 px-3 py-2">
              <dt className="text-xs text-ink-faint">Lifetime earnings</dt>
              <dd className="tabular mt-1 text-base font-semibold text-ink">
                {formatCentsToUsd(currentUser.totalEarnedCents)}
              </dd>
            </div>
            <div className="rounded-xl border border-line/70 bg-canvas/60 px-3 py-2">
              <dt className="text-xs text-ink-faint">Queue completion</dt>
              <dd className="tabular mt-1 text-base font-semibold text-ink">{completionRate}%</dd>
            </div>
          </dl>
          </div>
        ) : (
          <div
            className="rounded-2xl border border-line/70 bg-surface/40 p-4 sm:p-5"
            data-testid="profile-purchases"
          >
            <h2 className="flex items-center gap-2 text-base font-semibold text-ink">
              <Receipt aria-hidden="true" className="size-4 text-brand" />
              Purchase activity
            </h2>
            <dl className="mt-3 space-y-2 text-sm">
              <div className="flex items-center justify-between gap-3">
                <dt className="text-ink-muted">Deliveries in flight</dt>
                <dd className="tabular font-semibold text-ink">{activePurchases}</dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="text-ink-muted">Revisions used</dt>
                <dd className="tabular font-semibold text-ink">{revisionsUsed}</dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="text-ink-muted">Escrow released</dt>
                <dd className="tabular font-semibold text-ink">{formatCentsToUsd(lifetimeSpend)}</dd>
              </div>
            </dl>
            <p className="mt-4 text-xs text-ink-faint">
              Seller tier progression, balances and performance analytics stay in seller mode.
            </p>
          </div>
        )}

        <div className="rounded-2xl border border-line/70 bg-surface/40 p-4 sm:p-5" data-testid="profile-listings">
          <h2 className="flex items-center gap-2 text-base font-semibold text-ink">
            <ShieldCheck aria-hidden="true" className="size-4 text-brand" />
            {isSellerMode ? 'Listing health' : 'Marketplace activity'}
          </h2>
          <dl className="mt-3 space-y-2 text-sm">
            <div className="flex items-center justify-between gap-3">
              <dt className="text-ink-muted">Active listings</dt>
              <dd className="tabular font-semibold text-ink">{activeGigs}</dd>
            </div>
            <div className="flex items-center justify-between gap-3">
              <dt className="text-ink-muted">Paused listings</dt>
              <dd className="tabular font-semibold text-ink">{pausedGigs}</dd>
            </div>
            <div className="flex items-center justify-between gap-3">
              <dt className="text-ink-muted">Marketplace gigs</dt>
              <dd className="tabular font-semibold text-ink">{gigs.length}</dd>
            </div>
          </dl>
          <div className="mt-4 flex flex-wrap gap-2">
            <Badge tone="brand" size="md">
              {activeGigs} live
            </Badge>
            <Badge tone={pausedGigs > 0 ? 'warning' : 'neutral'} size="md">
              {pausedGigs} paused
            </Badge>
          </div>
        </div>
      </section>

      <section className="rounded-2xl border border-line/70 bg-surface/40 p-4 sm:p-5" data-testid="profile-storage">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="flex items-center gap-2 text-base font-semibold text-ink">
            <Database aria-hidden="true" className="size-4 text-brand" />
            Local data integrity
          </h2>
          <Badge tone="neutral" size="md" testId="storage-source-badge">
            source: {hydrationSource}
          </Badge>
        </div>

        <ul className="mt-4 space-y-2" data-testid="storage-report-list">
          {storageReports.map((report) => (
            <li
              key={report.key}
              data-testid="storage-report-item"
              data-status={report.status}
              className="flex flex-col gap-1 rounded-lg border border-line/70 bg-canvas/60 px-3 py-2 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="min-w-0">
                <code className="block truncate text-[11px] text-ink-faint">{report.key}</code>
                <p className="text-xs text-ink">{report.message}</p>
              </div>
              <span
                className={cn(
                  'inline-flex w-fit shrink-0 items-center rounded-full border px-2.5 py-0.5 text-[11px] font-medium',
                  STORAGE_TONES[report.status]
                )}
              >
                {report.status}
              </span>
            </li>
          ))}
        </ul>

        <Button
          variant="outline"
          className="mt-4"
          testId="profile-reset-data"
          iconLeft={<RotateCcw aria-hidden="true" className="size-4" />}
          onClick={resetMarketplace}
        >
          Reset demo data
        </Button>
      </section>
    </div>
  );
}
