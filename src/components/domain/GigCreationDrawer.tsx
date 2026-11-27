import { useEffect, useMemo, useState } from 'react';
import { Check, ChevronLeft, ChevronRight, Loader2, Sparkles } from 'lucide-react';
import { useMarketplace } from '../../context/MarketplaceContext';
import { useToast } from '../../context/ToastContext';
import {
  GIG_CATEGORIES,
  PACKAGE_TIERS,
  PACKAGE_TIER_LABELS,
  type CreateGigInput,
  type GigCategory,
  type GigItem,
  type GigPackage,
  type PackageTier,
} from '../../types/marketplace';
import { cn } from '../../utils/cn';
import { formatCentsToUsd, parseUsdInputToCents } from '../../utils/currency';
import { slugify } from '../../utils/id';
import { createGigPlaceholderImages } from '../../utils/seedData';

type StepId = 'basics' | 'packages' | 'review';
const STEPS: { id: StepId; title: string; description: string }[] = [
  { id: 'basics', title: 'Gig basics', description: 'What are you offering?' },
  { id: 'packages', title: 'Packages', description: 'Price, delivery and revisions per tier.' },
  { id: 'review', title: 'Review', description: 'Confirm everything before publishing.' },
];

interface PackageDraft {
  title: string;
  description: string;
  price: string;
  deliveryDays: string;
  revisions: string;
  features: string;
}

type PackageDrafts = Record<PackageTier, PackageDraft>;

const EMPTY_DRAFT: PackageDraft = {
  title: '',
  description: '',
  price: '',
  deliveryDays: '',
  revisions: '',
  features: '',
};

function createEmptyDrafts(): PackageDrafts {
  return {
    basic: { ...EMPTY_DRAFT, title: 'Basic', deliveryDays: '3', revisions: '1' },
    standard: { ...EMPTY_DRAFT, title: 'Standard', deliveryDays: '7', revisions: '2' },
    premium: { ...EMPTY_DRAFT, title: 'Premium', deliveryDays: '14', revisions: '3' },
  };
}

function parseFeatures(value: string): string[] {
  return value
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
    .slice(0, 12);
}

export interface GigCreationDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  /** Fired after the gig is persisted so the host view can refresh selection. */
  onCreated?: (gig: GigItem) => void;
}

/**
 * Multi-step gig configurator.
 *
 * Step 1 captures the listing basics, step 2 the three package tiers and step 3
 * a review panel. Submission runs through `createNewGig`, which performs the
 * optimistic insert + persistence rollback inside the marketplace context.
 */
export function GigCreationDrawer({ isOpen, onClose, onCreated }: GigCreationDrawerProps): React.JSX.Element {
  const { createNewGig } = useMarketplace();
  const { pushToast } = useToast();

  const [stepIndex, setStepIndex] = useState(0);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<GigCategory>(GIG_CATEGORIES[0]);
  const [subcategory, setSubcategory] = useState('');
  const [summary, setSummary] = useState('');
  const [drafts, setDrafts] = useState<PackageDrafts>(createEmptyDrafts);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setStepIndex(0);
      setTitle('');
      setCategory(GIG_CATEGORIES[0]);
      setSubcategory('');
      setSummary('');
      setDrafts(createEmptyDrafts());
      setErrors({});
      setIsSubmitting(false);
    }
  }, [isOpen]);

  const updateDraft = (tier: PackageTier, patch: Partial<PackageDraft>): void => {
    setDrafts((previous) => ({ ...previous, [tier]: { ...previous[tier], ...patch } }));
  };

  const validateBasics = (): boolean => {
    const nextErrors: Record<string, string> = {};
    if (title.trim().length < 15) {
      nextErrors.title = 'Use at least 15 characters so buyers understand the offer.';
    }
    if (subcategory.trim().length === 0) {
      nextErrors.subcategory = 'Add a subcategory (e.g. Logo Design).';
    }
    if (summary.trim().length < 30) {
      nextErrors.summary = 'Describe the outcome in at least 30 characters.';
    }
    setErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  };

  const packagePriceCents = useMemo(() => {
    const prices: Record<PackageTier, number | null> = {
      basic: parseUsdInputToCents(drafts.basic.price),
      standard: parseUsdInputToCents(drafts.standard.price),
      premium: parseUsdInputToCents(drafts.premium.price),
    };
    return prices;
  }, [drafts]);

  const validatePackages = (): boolean => {
    const nextErrors: Record<string, string> = {};

    PACKAGE_TIERS.forEach((tier) => {
      const draft = drafts[tier];
      const priceCents = packagePriceCents[tier];

      if (draft.title.trim().length === 0) {
        nextErrors[`${tier}.title`] = `${PACKAGE_TIER_LABELS[tier]} needs a package name.`;
      }
      if (priceCents === null || priceCents <= 0) {
        nextErrors[`${tier}.price`] = `${PACKAGE_TIER_LABELS[tier]} needs a price above $0.`;
      }
      const deliveryDays = Number.parseInt(draft.deliveryDays, 10);
      if (!Number.isFinite(deliveryDays) || deliveryDays < 1) {
        nextErrors[`${tier}.deliveryDays`] = 'Delivery must be at least one day.';
      }
      const revisions = Number.parseInt(draft.revisions, 10);
      if (!Number.isFinite(revisions) || revisions < 0) {
        nextErrors[`${tier}.revisions`] = 'Revisions cannot be negative.';
      }
      if (parseFeatures(draft.features).length === 0) {
        nextErrors[`${tier}.features`] = 'List at least one feature, one per line.';
      }
    });

    const { basic, standard, premium } = packagePriceCents;
    if (basic !== null && standard !== null && premium !== null) {
      if (basic > 0 && standard > 0 && standard < basic) {
        nextErrors.standardPrice = 'Standard must be priced above Basic.';
      }
      if (premium > 0 && standard > 0 && premium < standard) {
        nextErrors.premiumPrice = 'Premium must be priced above Standard.';
      }
    }

    setErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  };

  const buildPayload = (): CreateGigInput => {
    const packages = {} as Record<PackageTier, GigPackage>;

    PACKAGE_TIERS.forEach((tier) => {
      const draft = drafts[tier];
      const priceCents = packagePriceCents[tier] ?? 0;
      packages[tier] = {
        id: `${tier}-pending`,
        tier,
        title: draft.title.trim(),
        description: draft.description.trim(),
        deliveryDays: Math.max(1, Number.parseInt(draft.deliveryDays, 10) || 1),
        revisions: Math.max(0, Number.parseInt(draft.revisions, 10) || 0),
        priceCents,
        features: parseFeatures(draft.features),
      };
    });

    const images = createGigPlaceholderImages(title.trim(), category);

    return {
      title: title.trim(),
      slug: slugify(title, 'gig'),
      category,
      subcategory: subcategory.trim(),
      thumbnailUrl: images[0],
      images,
      startingPriceCents: packages.basic.priceCents,
      packages,
      rating: 0,
      reviewCount: 0,
      status: 'active',
      impressionsCount: 0,
      clicksCount: 0,
      ordersInQueueCount: 0,
    };
  };

  const handleSubmit = async (): Promise<void> => {
    if (!validatePackages()) {
      setStepIndex(1);
      return;
    }

    setIsSubmitting(true);
    try {
      const created = await createNewGig(buildPayload());
      onCreated?.(created);
      onClose();
    } catch (error) {
      pushToast({
        tone: 'error',
        title: 'Publishing failed',
        description: error instanceof Error ? error.message : 'The gig could not be saved.',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const currentStep = STEPS[stepIndex];

  return (
    <div
      data-testid="gig-creation-drawer"
      className="flex h-full flex-col bg-canvas"
      role="dialog"
      aria-modal="true"
      aria-label="Create a new gig"
    >
      <header className="flex items-start justify-between gap-4 border-b border-line px-5 py-4">
        <div>
          <h2 className="text-base font-semibold text-ink">Create a gig</h2>
          <p className="mt-0.5 text-xs text-ink-muted">
            Step {stepIndex + 1} of {STEPS.length} · {currentStep.title}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close gig creation"
          data-testid="gig-creation-close"
          className="inline-flex size-11 shrink-0 items-center justify-center rounded-lg text-ink-muted hover:bg-surface hover:text-ink"
        >
          <ChevronRight aria-hidden="true" className="size-5 rotate-45" />
        </button>
      </header>

      <ol className="flex gap-2 border-b border-line px-5 py-3" aria-label="Gig creation steps">
        {STEPS.map((step, index) => (
          <li key={step.id} className="flex-1">
            <button
              type="button"
              onClick={() => (index < stepIndex ? setStepIndex(index) : undefined)}
              disabled={index > stepIndex}
              aria-current={index === stepIndex ? 'step' : undefined}
              className={cn(
                'flex w-full min-h-[44px] flex-col items-start justify-center rounded-lg border px-3 py-1.5 text-left transition-colors',
                index === stepIndex
                  ? 'border-brand/60 bg-brand/10'
                  : index < stepIndex
                    ? 'border-line bg-surface/40 hover:border-line-strong'
                    : 'cursor-not-allowed border-line bg-canvas/40'
              )}
            >
              <span className="text-[11px] uppercase tracking-wide text-ink-faint">Step {index + 1}</span>
              <span className="truncate text-xs font-medium text-ink">{step.title}</span>
            </button>
          </li>
        ))}
      </ol>

      <div className="flex-1 overflow-y-auto px-5 py-4">
        {stepIndex === 0 ? (
          <div className="space-y-4">
            <div>
              <label htmlFor="gig-title" className="mb-1.5 block text-sm font-medium text-ink">
                Gig title *
              </label>
              <input
                id="gig-title"
                data-testid="gig-title-input"
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                placeholder="I will design a responsive landing page"
                className={cn(
                  'min-h-[48px] w-full rounded-xl border bg-canvas/70 px-3.5 text-ink placeholder:text-ink-faint',
                  errors.title ? 'border-danger/70' : 'border-line'
                )}
              />
              <p className={cn('mt-1.5 text-xs', errors.title ? 'text-danger-soft' : 'text-ink-faint')}>
                {errors.title ?? `${title.trim().length}/15 characters minimum`}
              </p>
            </div>

            <div>
              <label htmlFor="gig-category" className="mb-1.5 block text-sm font-medium text-ink">
                Category *
              </label>
              <select
                id="gig-category"
                data-testid="gig-category-input"
                value={category}
                onChange={(event) => setCategory(event.target.value as GigCategory)}
                className="min-h-[48px] w-full rounded-xl border border-line bg-canvas/70 px-3.5 text-ink"
              >
                {GIG_CATEGORIES.map((entry) => (
                  <option key={entry} value={entry} className="bg-canvas">
                    {entry}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="gig-subcategory" className="mb-1.5 block text-sm font-medium text-ink">
                Subcategory *
              </label>
              <input
                id="gig-subcategory"
                data-testid="gig-subcategory-input"
                value={subcategory}
                onChange={(event) => setSubcategory(event.target.value)}
                placeholder="Landing Pages"
                className={cn(
                  'min-h-[48px] w-full rounded-xl border bg-canvas/70 px-3.5 text-ink placeholder:text-ink-faint',
                  errors.subcategory ? 'border-danger/70' : 'border-line'
                )}
              />
              {errors.subcategory ? <p className="mt-1.5 text-xs text-danger-soft">{errors.subcategory}</p> : null}
            </div>

            <div>
              <label htmlFor="gig-summary" className="mb-1.5 block text-sm font-medium text-ink">
                What will the buyer receive? *
              </label>
              <textarea
                id="gig-summary"
                data-testid="gig-summary-input"
                value={summary}
                onChange={(event) => setSummary(event.target.value)}
                rows={4}
                placeholder="Describe the deliverable, the process and what makes your work different."
                className={cn(
                  'w-full rounded-xl border bg-canvas/70 px-3.5 py-3 text-ink placeholder:text-ink-faint',
                  errors.summary ? 'border-danger/70' : 'border-line'
                )}
              />
              {errors.summary ? <p className="mt-1.5 text-xs text-danger-soft">{errors.summary}</p> : null}
            </div>
          </div>
        ) : null}

        {stepIndex === 1 ? (
          <div className="space-y-5">
            {PACKAGE_TIERS.map((tier) => (
              <fieldset key={tier} className="rounded-2xl border border-line/70 bg-surface/40 p-4">
                <legend className="px-1 text-sm font-semibold text-ink">{PACKAGE_TIER_LABELS[tier]}</legend>

                <div className="space-y-3">
                  <div>
                    <label htmlFor={`pkg-${tier}-title`} className="mb-1.5 block text-xs font-medium text-ink">
                      Package name *
                    </label>
                    <input
                      id={`pkg-${tier}-title`}
                      data-testid={`pkg-${tier}-title`}
                      value={drafts[tier].title}
                      onChange={(event) => updateDraft(tier, { title: event.target.value })}
                      className={cn(
                        'min-h-[44px] w-full rounded-lg border bg-canvas/70 px-3 text-sm text-ink',
                        errors[`${tier}.title`] ? 'border-danger/70' : 'border-line'
                      )}
                    />
                    {errors[`${tier}.title`] ? (
                      <p className="mt-1 text-xs text-danger-soft">{errors[`${tier}.title`]}</p>
                    ) : null}
                  </div>

                  <div className="grid grid-cols-3 gap-2">
                    <div>
                      <label htmlFor={`pkg-${tier}-price`} className="mb-1.5 block text-xs font-medium text-ink">
                        Price (USD) *
                      </label>
                      <input
                        id={`pkg-${tier}-price`}
                        data-testid={`pkg-${tier}-price`}
                        inputMode="decimal"
                        value={drafts[tier].price}
                        onChange={(event) => updateDraft(tier, { price: event.target.value })}
                        placeholder="50"
                        className={cn(
                          'min-h-[44px] w-full rounded-lg border bg-canvas/70 px-3 text-sm text-ink',
                          errors[`${tier}.price`] ? 'border-danger/70' : 'border-line'
                        )}
                      />
                    </div>
                    <div>
                      <label htmlFor={`pkg-${tier}-days`} className="mb-1.5 block text-xs font-medium text-ink">
                        Days *
                      </label>
                      <input
                        id={`pkg-${tier}-days`}
                        data-testid={`pkg-${tier}-days`}
                        inputMode="numeric"
                        value={drafts[tier].deliveryDays}
                        onChange={(event) => updateDraft(tier, { deliveryDays: event.target.value })}
                        className={cn(
                          'min-h-[44px] w-full rounded-lg border bg-canvas/70 px-3 text-sm text-ink',
                          errors[`${tier}.deliveryDays`] ? 'border-danger/70' : 'border-line'
                        )}
                      />
                    </div>
                    <div>
                      <label htmlFor={`pkg-${tier}-revisions`} className="mb-1.5 block text-xs font-medium text-ink">
                        Revisions *
                      </label>
                      <input
                        id={`pkg-${tier}-revisions`}
                        data-testid={`pkg-${tier}-revisions`}
                        inputMode="numeric"
                        value={drafts[tier].revisions}
                        onChange={(event) => updateDraft(tier, { revisions: event.target.value })}
                        className={cn(
                          'min-h-[44px] w-full rounded-lg border bg-canvas/70 px-3 text-sm text-ink',
                          errors[`${tier}.revisions`] ? 'border-danger/70' : 'border-line'
                        )}
                      />
                    </div>
                  </div>

                  <div>
                    <label htmlFor={`pkg-${tier}-description`} className="mb-1.5 block text-xs font-medium text-ink">
                      Description
                    </label>
                    <input
                      id={`pkg-${tier}-description`}
                      value={drafts[tier].description}
                      onChange={(event) => updateDraft(tier, { description: event.target.value })}
                      placeholder="One line describing this tier."
                      className="min-h-[44px] w-full rounded-lg border border-line bg-canvas/70 px-3 text-sm text-ink"
                    />
                  </div>

                  <div>
                    <label htmlFor={`pkg-${tier}-features`} className="mb-1.5 block text-xs font-medium text-ink">
                      Features (one per line) *
                    </label>
                    <textarea
                      id={`pkg-${tier}-features`}
                      data-testid={`pkg-${tier}-features`}
                      value={drafts[tier].features}
                      onChange={(event) => updateDraft(tier, { features: event.target.value })}
                      rows={4}
                      placeholder={'Source files\n2 revision rounds\n24h response'}
                      className={cn(
                        'w-full rounded-lg border bg-canvas/70 px-3 py-2 text-sm text-ink placeholder:text-ink-faint',
                        errors[`${tier}.features`] ? 'border-danger/70' : 'border-line'
                      )}
                    />
                    {errors[`${tier}.features`] ? (
                      <p className="mt-1 text-xs text-danger-soft">{errors[`${tier}.features`]}</p>
                    ) : null}
                  </div>
                </div>
              </fieldset>
            ))}

            {errors.standardPrice || errors.premiumPrice ? (
              <p role="alert" className="rounded-xl border border-danger/40 bg-danger/10 px-3 py-2 text-xs text-danger-soft">
                {errors.standardPrice ?? errors.premiumPrice}
              </p>
            ) : null}
          </div>
        ) : null}

        {stepIndex === 2 ? (
          <div className="space-y-4">
            <div className="rounded-2xl border border-line/70 bg-surface/40 p-4">
              <p className="text-xs uppercase tracking-wide text-ink-faint">Listing</p>
              <p className="mt-1 text-sm font-semibold text-ink">{title.trim() || 'Untitled gig'}</p>
              <p className="mt-1 text-xs text-ink-muted">
                {category} · {subcategory.trim() || 'No subcategory'}
              </p>
              <p className="mt-3 text-sm text-ink">{summary.trim() || 'No description provided.'}</p>
            </div>

            <ul className="space-y-2">
              {PACKAGE_TIERS.map((tier) => (
                <li
                  key={tier}
                  className="flex items-center justify-between gap-3 rounded-xl border border-line/70 bg-surface/40 px-4 py-3"
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <Check aria-hidden="true" className="size-4 shrink-0 text-success" />
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-medium text-ink">
                        {PACKAGE_TIER_LABELS[tier]} · {drafts[tier].title.trim() || 'Untitled tier'}
                      </span>
                      <span className="tabular block text-xs text-ink-faint">
                        {drafts[tier].deliveryDays || '0'} days · {drafts[tier].revisions || '0'} revisions ·{' '}
                        {parseFeatures(drafts[tier].features).length} features
                      </span>
                    </span>
                  </span>
                  <span className="tabular shrink-0 text-sm font-semibold text-ink">
                    {formatCentsToUsd(packagePriceCents[tier] ?? 0)}
                  </span>
                </li>
              ))}
            </ul>

            <p className="flex items-start gap-2 rounded-xl border border-info/30 bg-info/10 px-3 py-2 text-xs text-info-soft">
              <Sparkles aria-hidden="true" className="mt-0.5 size-3.5 shrink-0" />
              The gig is inserted optimistically and rolled back automatically if local persistence fails.
            </p>
          </div>
        ) : null}
      </div>

      <footer className="flex items-center justify-between gap-2 border-t border-line px-5 py-4">
        <button
          type="button"
          onClick={() => setStepIndex((previous) => Math.max(0, previous - 1))}
          disabled={stepIndex === 0}
          className="inline-flex min-h-[48px] items-center gap-1 rounded-xl border border-line-strong px-4 text-sm font-medium text-ink transition-colors hover:border-line-strong disabled:opacity-40"
        >
          <ChevronLeft aria-hidden="true" className="size-4" />
          Back
        </button>

        {stepIndex < STEPS.length - 1 ? (
          <button
            type="button"
            data-testid="gig-creation-next"
            onClick={() => {
              if (stepIndex === 0 && !validateBasics()) {
                return;
              }
              if (stepIndex === 1 && !validatePackages()) {
                return;
              }
              setStepIndex((previous) => Math.min(STEPS.length - 1, previous + 1));
            }}
            className="inline-flex min-h-[48px] items-center gap-1 rounded-xl bg-brand px-5 text-sm font-semibold text-brand-ink transition-colors hover:bg-brand"
          >
            Continue
            <ChevronRight aria-hidden="true" className="size-4" />
          </button>
        ) : (
          <button
            type="button"
            data-testid="gig-creation-submit"
            onClick={() => void handleSubmit()}
            disabled={isSubmitting}
            className="inline-flex min-h-[48px] items-center gap-2 rounded-xl bg-brand px-5 text-sm font-semibold text-brand-ink transition-colors hover:bg-brand disabled:opacity-60"
          >
            {isSubmitting ? <Loader2 aria-hidden="true" className="size-4 animate-spin" /> : null}
            {isSubmitting ? 'Publishing…' : 'Publish gig'}
          </button>
        )}
      </footer>
    </div>
  );
}