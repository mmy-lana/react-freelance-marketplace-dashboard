import { ChevronLeft, ChevronRight, Clock3, Heart, Star, Users } from 'lucide-react';
import { useId, useState } from 'react';
import { Avatar } from '../primitives/Avatar';
import { GigStatusBadge, SellerLevelBadge } from '../primitives/Badge';
import { formatCentsToUsd } from '../../utils/currency';
import { formatDeliveryDays } from '../../utils/date';
import { cn } from '../../utils/cn';
import type { GigItem } from '../../types/marketplace';

export interface GigCardProps {
  gig: GigItem;
  /** Opens the gig workspace / package matrix. */
  onSelect?: (gig: GigItem) => void;
  /** Toggles the listing between active and paused. */
  onToggleStatus?: (gig: GigItem) => void;
  /** Optional selection state used by the explorer filter rail. */
  isSelected?: boolean;
  onToggleSelect?: (gig: GigItem) => void;
  /** Hides seller identity for buyer-mode browsing. */
  compactSeller?: boolean;
  className?: string;
  testId?: string;
}

/**
 * Creative grid card: 16:10 media showcase with a slider, seller identity row,
 * clamped title, rating, lifecycle badge and pricing footer.
 */
export function GigCard({
  gig,
  onSelect,
  onToggleStatus,
  isSelected = false,
  onToggleSelect,
  compactSeller = false,
  className,
  testId,
}: GigCardProps): React.JSX.Element {
  const [imageIndex, setImageIndex] = useState(0);
  const titleId = useId();
  const images = gig.images.length > 0 ? gig.images : [gig.thumbnailUrl];
  const currentImage = images[Math.min(imageIndex, images.length - 1)] ?? gig.thumbnailUrl;
  const showSellerDetails = !compactSeller;

  const step = (delta: number): void => {
    setImageIndex((previous) => (previous + delta + images.length) % images.length);
  };

  const handleCardClick = (): void => {
    if (onToggleSelect) {
      onToggleSelect(gig);
    } else if (onSelect) {
      onSelect(gig);
    }
  };

  const handleToggleStatus = (): void => {
    onToggleStatus?.(gig);
  };

  return (
    <article
      data-testid={testId}
      data-gig-id={gig.id}
      data-selected={isSelected ? 'true' : 'false'}
      onClick={handleCardClick}
      className={cn(
        'group relative flex h-full cursor-pointer flex-col overflow-hidden rounded-2xl border bg-surface/50 transition-colors',
        isSelected
          ? 'border-brand/70 ring-1 ring-brand/40'
          : 'border-line/70 hover:border-line-strong/80',
        className
      )}
    >
      <div className="relative aspect-[16/10] w-full overflow-hidden bg-canvas">
        {/*
          One real button opens the gig. It covers the artwork only, so the
          preview arrows, the favourite toggle and the pause action stay
          focusable siblings instead of nested interactive elements, and the
          card text is never painted over by another layer.
        */}
        <button
          type="button"
          aria-labelledby={titleId}
          onClick={(event) => {
            event.stopPropagation();
            handleCardClick();
          }}
          data-testid={`gig-open-${gig.id}`}
          className="absolute inset-0 z-0 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
        />
        <img
          src={currentImage}
          alt={`${gig.title} preview ${imageIndex + 1} of ${images.length}`}
          loading="lazy"
          decoding="async"
          className="size-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
        />
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-canvas-deep/70 via-transparent to-transparent" />

        {images.length > 1 ? (
          <>
            <button
              type="button"
              aria-label="Previous preview"
              onClick={(event) => {
                event.stopPropagation();
                step(-1);
              }}
              className="absolute left-2 top-1/2 z-10 inline-flex size-11 -translate-y-1/2 items-center justify-center rounded-full border border-line-strong/70 bg-canvas-deep/70 text-ink opacity-90 transition-opacity hover:bg-canvas focus-visible:opacity-100 md:opacity-0 md:group-hover:opacity-90 md:group-focus-within:opacity-90"
            >
              <ChevronLeft aria-hidden="true" className="size-5" />
            </button>
            <button
              type="button"
              aria-label="Next preview"
              onClick={(event) => {
                event.stopPropagation();
                step(1);
              }}
              className="absolute right-2 top-1/2 z-10 inline-flex size-11 -translate-y-1/2 items-center justify-center rounded-full border border-line-strong/70 bg-canvas-deep/70 text-ink opacity-90 transition-opacity hover:bg-canvas focus-visible:opacity-100 md:opacity-0 md:group-hover:opacity-90 md:group-focus-within:opacity-90"
            >
              <ChevronRight aria-hidden="true" className="size-5" />
            </button>
            <div className="absolute bottom-2 left-1/2 flex -translate-x-1/2 gap-1.5">
              {images.map((image, index) => (
                <span
                  key={image.slice(-32) + index}
                  aria-hidden="true"
                  className={cn(
                    'h-1.5 rounded-full transition-all',
                    index === imageIndex ? 'w-5 bg-brand' : 'w-1.5 bg-ink/50'
                  )}
                />
              ))}
            </div>
          </>
        ) : null}

        <div className="absolute left-3 top-3 flex flex-wrap items-center gap-2">
          <span className="rounded-full border border-line-strong/60 bg-canvas-deep/70 px-2 py-1 text-[11px] font-medium text-ink">
            {gig.subcategory}
          </span>
          <GigStatusBadge status={gig.status} size="md" />
        </div>

        {onToggleSelect ? (
          <button
            type="button"
            aria-label={isSelected ? `Remove ${gig.title} from selection` : `Add ${gig.title} to selection`}
            aria-pressed={isSelected}
            // The article handles stray clicks, so stopping here keeps the
            // favourite toggle from also opening the gig.
            onClick={(event) => {
              event.stopPropagation();
              onToggleSelect(gig);
            }}
            className={cn(
              'absolute right-3 top-3 z-10 inline-flex size-11 items-center justify-center rounded-full border border-line-strong/70 bg-canvas-deep/70 transition-colors',
              isSelected ? 'text-danger-soft' : 'text-ink hover:text-danger-soft'
            )}
          >
            <Heart aria-hidden="true" className="size-5" fill={isSelected ? 'currentColor' : 'none'} />
          </button>
        ) : null}
      </div>

      <div className="flex flex-1 flex-col gap-3 p-4">
        {showSellerDetails ? (
          <div className="flex items-center gap-2.5">
            <Avatar src={gig.seller.avatarUrl} name={gig.seller.displayName} size="sm" level={gig.seller.level} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium text-ink">{gig.seller.displayName}</p>
              <div className="mt-0.5 flex items-center gap-1.5">
                <SellerLevelBadge level={gig.seller.level} />
                <span className="inline-flex items-center gap-1 text-xs text-ink-muted">
                  <Star aria-hidden="true" className="size-3 fill-accent text-accent" />
                  {gig.seller.rating.toFixed(2)}
                </span>
              </div>
            </div>
          </div>
        ) : null}

        <h3 id={titleId} className="line-clamp-2 text-sm font-semibold leading-snug text-ink sm:text-base">
          {gig.title}
        </h3>

        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-muted">
          <span className="inline-flex items-center gap-1">
            <Star aria-hidden="true" className="size-3.5 fill-accent text-accent" />
            <span className="font-medium text-ink">{gig.rating.toFixed(2)}</span>
            <span className="tabular">({gig.reviewCount.toLocaleString('en-US')})</span>
          </span>
          {showSellerDetails ? (
            <span className="inline-flex items-center gap-1">
              <Users aria-hidden="true" className="size-3.5" />
              <span className="tabular">{gig.ordersInQueueCount} in queue</span>
            </span>
          ) : null}
          {onToggleStatus ? (
            <button
              type="button"
              onClick={handleToggleStatus}
              data-testid={`gig-toggle-${gig.id}`}
              className={cn(
                'relative z-10 inline-flex min-h-[44px] items-center rounded-lg px-2 font-semibold transition-colors',
                gig.status === 'active' ? 'text-ink-muted hover:text-accent-soft' : 'text-brand-soft hover:bg-brand/10'
              )}
            >
              {gig.status === 'active' ? 'Pause listing' : 'Resume listing'}
            </button>
          ) : null}
        </div>

        <div className="mt-auto flex items-end justify-between gap-3 border-t border-line/60 pt-3">
          <div>
            <p className="text-[11px] uppercase tracking-wide text-ink-faint">Starting at</p>
            <p className="tabular text-base font-bold text-ink">{formatCentsToUsd(gig.startingPriceCents)}</p>
          </div>
          <span className="inline-flex min-h-[28px] items-center gap-1 rounded-full border border-line-strong/70 bg-canvas/70 px-2.5 text-xs text-ink">
            <Clock3 aria-hidden="true" className="size-3.5" />
            {formatDeliveryDays(gig.packages.basic.deliveryDays)}
          </span>
        </div>
      </div>
    </article>
  );
}