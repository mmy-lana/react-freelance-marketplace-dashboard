import { ChevronRight, RefreshCcw } from 'lucide-react';
import { Avatar } from '../primitives/Avatar';
import { Badge, OrderStatusBadge } from '../primitives/Badge';
import { PACKAGE_TIER_LABELS, ORDER_STATUS_TRANSITIONS, type OrderItem, type OrderStatus } from '../../types/marketplace';
import { cn } from '../../utils/cn';
import { formatCentsToUsd } from '../../utils/currency';
import { canBuyerRequestRevision, resolvePrimaryTransition } from '../../context/MarketplaceContext';
import { CountdownClock } from './CountdownClock';

export interface OrderCardItemProps {
  order: OrderItem;
  /** Persona the card is rendered for; drives which CTAs are offered. */
  audience: 'seller' | 'buyer';
  /** Counterparty shown to the current persona (buyer for sellers, seller for buyers). */
  counterpartyName?: string;
  onTransition?: (orderId: string, status: OrderStatus) => void;
  onRequestRevision?: (orderId: string) => void;
  onOpen?: (order: OrderItem) => void;
  /** Renders the CTA as a full-width block for thumb reach. */
  fullWidthAction?: boolean;
  className?: string;
}

/**
 * Stacked mobile order card (< 768px): countdown badge, counterparty identity,
 * commercial summary and a full-width primary action.
 */
export function OrderCardItem({
  order,
  audience,
  counterpartyName,
  onTransition,
  onRequestRevision,
  onOpen,
  fullWidthAction = true,
  className,
}: OrderCardItemProps): React.JSX.Element {
  const transition = resolvePrimaryTransition(order, audience);
  const canTransition = transition !== undefined;
  const canRequestRevision = audience === 'buyer' && canBuyerRequestRevision(order);
  const unanswered = order.requirements.filter((requirement) => !requirement.isAnswered).length;
  const isSellerView = audience === 'seller';

  return (
    <article
      data-testid={`order-card-${order.id}`}
      data-order-status={order.status}
      className={cn(
        'flex flex-col gap-3 rounded-2xl border border-line/70 bg-surface/50 p-4 transition-colors',
        order.status === 'revision' && 'border-danger/40',
        className
      )}
    >
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex min-w-0 items-start gap-3">
          <img
            src={order.gigThumbnailUrl}
            alt=""
            loading="lazy"
            decoding="async"
            className="size-12 shrink-0 rounded-xl border border-line object-cover"
          />
          <div className="min-w-0 flex-1">
            <button
              type="button"
              onClick={() => onOpen?.(order)}
              data-testid={`order-open-${order.id}`}
              className="block min-h-[44px] w-full min-w-0 text-left"
            >
              <span className="tabular block text-[11px] font-semibold tracking-wide text-ink-muted">
                {order.orderNumber}
              </span>
              <span className="line-clamp-2 block text-sm font-semibold text-ink">{order.gigTitle}</span>
            </button>
          </div>
        </div>
        <div className="shrink-0 self-start sm:ml-auto">
          <CountdownClock dueDateIsoString={order.dueDate} status={order.status} size="sm" hideLabel />
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <OrderStatusBadge status={order.status} size="md" />
        <Badge tone="neutral" size="md">
          {PACKAGE_TIER_LABELS[order.tier]}
        </Badge>
        {unanswered > 0 ? (
          <Badge tone="warning" size="md">
            {unanswered} unanswered
          </Badge>
        ) : null}
        {order.revisionCountRemaining > 0 ? (
          <Badge tone="info" size="md" icon={<RefreshCcw aria-hidden="true" className="size-3" />}>
            {order.revisionCountRemaining} revisions left
          </Badge>
        ) : null}
      </div>

      <div className="flex items-center justify-between gap-3 border-t border-line/60 pt-3">
        <div className="flex min-w-0 items-center gap-2">
          {isSellerView ? (
            <>
              <Avatar src={order.buyerAvatarUrl} name={order.buyerUsername} size="sm" presence="online" />
              <div className="min-w-0">
                <p className="truncate text-xs text-ink-muted">Buyer</p>
                <p className="truncate text-sm font-medium text-ink">{order.buyerUsername}</p>
              </div>
            </>
          ) : (
            <div className="min-w-0">
              <p className="truncate text-xs text-ink-muted">Seller</p>
              <p className="truncate text-sm font-medium text-ink">
                {counterpartyName ?? 'Marketplace seller'}
              </p>
            </div>
          )}
        </div>
        <div className="shrink-0 text-right">
          <p className="text-[11px] uppercase tracking-wide text-ink-faint">
            {isSellerView ? 'Order value' : 'You paid'}
          </p>
          <p className="tabular text-base font-bold text-ink">{formatCentsToUsd(order.amountCents)}</p>
        </div>
      </div>

      <div className="flex flex-col gap-2">
        {canRequestRevision ? (
          <button
            type="button"
            onClick={() => onRequestRevision?.(order.id)}
            data-testid={`order-revision-${order.id}`}
            className="inline-flex min-h-[48px] w-full items-center justify-center gap-1 rounded-xl border border-accent/40 px-4 text-sm font-semibold text-accent-soft transition-colors hover:bg-accent/10"
          >
            <RefreshCcw aria-hidden="true" className="size-4" />
            Request revision
          </button>
        ) : null}
        {canTransition && transition ? (
          <button
            type="button"
            onClick={() => onTransition?.(order.id, transition.status)}
            data-testid={`order-action-${order.id}`}
            className={cn(
              'inline-flex min-h-[48px] items-center justify-center gap-1 rounded-xl bg-brand px-4 text-sm font-semibold text-brand-ink transition-colors hover:bg-brand',
              fullWidthAction && 'w-full'
            )}
          >
            {transition.label}
            <ChevronRight aria-hidden="true" className="size-4" />
          </button>
        ) : null}
        {!canTransition && !canRequestRevision ? (
          <p className="rounded-xl bg-canvas/60 px-4 py-3 text-center text-xs text-ink-faint">
            {ORDER_STATUS_TRANSITIONS[order.status].length === 0
              ? 'This order has reached a terminal state.'
              : 'No pending action for this order.'}
          </p>
        ) : null}
      </div>
    </article>
  );
}