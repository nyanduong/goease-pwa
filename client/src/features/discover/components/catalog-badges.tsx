import { CheckCircleIcon, ClockIcon } from '@phosphor-icons/react';
import type { CatalogItem } from '@goease/contracts';
import {
  formatEventStateLabel,
  formatKindLabel,
} from '../utils/format-discovery';

export function VerificationBadge({
  verification,
}: {
  verification: CatalogItem['verification'];
}) {
  if (verification !== 'verified') {
    return (
      <span className="inline-flex items-center gap-1 rounded-pill border border-divider bg-canvas px-2 py-0.5 text-[11px] font-semibold text-ink-secondary">
        Chưa xác minh
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1 rounded-pill bg-selection-soft px-2 py-0.5 text-[11px] font-bold text-primary">
      <CheckCircleIcon size={13} weight="fill" aria-hidden="true" />
      <span>Đã đối chiếu nguồn</span>
    </span>
  );
}

export function KindBadge({ kind }: { kind: CatalogItem['kind'] }) {
  return (
    <span className="inline-flex items-center rounded-pill border border-divider bg-surface px-2 py-0.5 text-[11px] font-semibold text-ink-secondary">
      {formatKindLabel(kind)}
    </span>
  );
}

export function EventStateBadge({
  eventState,
}: {
  eventState: CatalogItem['eventState'];
}) {
  const label = formatEventStateLabel(eventState);
  if (!label) return null;

  const isClosed = eventState === 'expired' || eventState === 'cancelled';

  return (
    <span
      className={`inline-flex items-center gap-1 rounded-pill px-2 py-0.5 text-[11px] font-bold ${
        isClosed
          ? 'bg-warm-surface text-warm-ink'
          : 'bg-selection-soft text-primary'
      }`}
    >
      <ClockIcon size={12} aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
}
