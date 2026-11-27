import { FlaskConical } from 'lucide-react';
import { cn } from '../../utils/cn';

export interface SampleDataBannerProps {
  className?: string;
}

/**
 * Persistent disclosure strip (CONTENT-001).
 *
 * Every persona, gig listing, order, and earnings figure in this build is a
 * deterministic synthetic seed — nothing is real market data. The banner stays
 * visible on every load so sample content can never be mistaken for production
 * data.
 */
export function SampleDataBanner({ className }: SampleDataBannerProps): React.JSX.Element {
  return (
    <aside
      aria-label="Sample data disclosure"
      data-testid="sample-data-banner"
      data-seed-indicator="true"
      className={cn(
        'border-b border-accent/30 bg-accent/10 text-accent-soft',
        'px-4 py-2 text-xs font-medium sm:text-sm',
        className
      )}
    >
      <div className="mx-auto flex max-w-7xl items-center gap-2">
        <FlaskConical className="h-4 w-4 shrink-0" aria-hidden="true" />
        <p>
          <strong className="font-semibold">Sample data.</strong>{' '}
          All personas, listings, orders, and earnings shown here are synthetic demo
          content — not real people or market activity.
        </p>
      </div>
    </aside>
  );
}
