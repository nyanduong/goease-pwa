import { Link } from 'react-router';
import {
  ArrowRightIcon,
  CalendarBlankIcon,
  ClockIcon,
  CurrencyCircleDollarIcon,
  MapPinIcon,
} from '@phosphor-icons/react';
import type { CatalogItem } from '@goease/contracts';
import {
  formatDateTimeVN,
  formatDistanceLabel,
  formatPriceLabel,
  formatScheduleLabel,
} from '../utils/format-discovery';
import {
  EventStateBadge,
  KindBadge,
  VerificationBadge,
} from './catalog-badges';
import { DiscoveryMedia } from './discovery-media';

export function CompactListItem({
  item,
  categoryNames,
}: {
  item: CatalogItem;
  categoryNames: Map<string, string>;
}) {
  const distanceLabel = formatDistanceLabel(item.distanceMeters);
  const priceLabel = formatPriceLabel(item.price);
  const timeLabel =
    item.kind === 'event' && item.event
      ? formatDateTimeVN(item.event.startsAt)
      : formatScheduleLabel(item.schedule);
  const primaryCategory = item.categoryCodes[0]
    ? categoryNames.get(item.categoryCodes[0]) ?? item.categoryCodes[0]
    : null;

  return (
    <Link
      to={`/kham-pha/${item.id}`}
      className="group flex items-stretch gap-3 rounded-card border border-divider bg-surface p-3 shadow-card transition-colors duration-150 hover:border-primary/40 focus-visible:outline-2 focus-visible:outline-primary"
    >
      <div className="w-24 shrink-0 overflow-hidden rounded-icon-tile sm:w-28">
        <DiscoveryMedia
          images={item.images}
          title={item.title}
          aspectClass="h-full min-h-[88px]"
          compact
        />
      </div>

      <div className="flex min-w-0 flex-1 flex-col justify-between gap-1.5">
        <div className="grid gap-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <KindBadge kind={item.kind} />
            <VerificationBadge verification={item.verification} />
            <EventStateBadge eventState={item.eventState} />
          </div>
          <h3 className="line-clamp-1 text-sm font-extrabold text-ink group-hover:text-primary">
            {item.title}
          </h3>
          <p className="line-clamp-2 text-xs leading-relaxed text-ink-secondary">
            {item.summary}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-medium text-ink-secondary">
          {primaryCategory && <span>{primaryCategory}</span>}
          <span className="inline-flex items-center gap-1">
            <CurrencyCircleDollarIcon size={13} aria-hidden="true" />
            <span>{priceLabel}</span>
          </span>
          <span className="inline-flex items-center gap-1">
            {item.kind === 'event' ? (
              <CalendarBlankIcon size={13} aria-hidden="true" />
            ) : (
              <ClockIcon size={13} aria-hidden="true" />
            )}
            <span>{timeLabel}</span>
          </span>
          {distanceLabel && (
            <span className="inline-flex items-center gap-1 font-semibold text-primary">
              <MapPinIcon size={13} aria-hidden="true" />
              <span>{distanceLabel}</span>
            </span>
          )}
        </div>
      </div>
    </Link>
  );
}

export function CatalogGridCard({
  item,
  categoryNames,
}: {
  item: CatalogItem;
  categoryNames: Map<string, string>;
}) {
  const distanceLabel = formatDistanceLabel(item.distanceMeters);
  const priceLabel = formatPriceLabel(item.price);
  const timeLabel =
    item.kind === 'event' && item.event
      ? formatDateTimeVN(item.event.startsAt)
      : formatScheduleLabel(item.schedule);
  const primaryCategory = item.categoryCodes[0]
    ? categoryNames.get(item.categoryCodes[0]) ?? item.categoryCodes[0]
    : null;

  return (
    <article className="group flex flex-col overflow-hidden rounded-featured border border-divider bg-surface shadow-card transition-shadow duration-150 hover:shadow-md">
      <Link
        to={`/kham-pha/${item.id}`}
        className="block focus-visible:outline-none"
      >
        <DiscoveryMedia
          images={item.images}
          title={item.title}
          aspectClass="h-40"
          showLicense
        />
      </Link>

      <div className="flex flex-1 flex-col justify-between gap-3 p-4">
        <div className="grid gap-1.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <KindBadge kind={item.kind} />
            <VerificationBadge verification={item.verification} />
            <EventStateBadge eventState={item.eventState} />
          </div>

          <Link
            to={`/kham-pha/${item.id}`}
            className="text-featured text-ink group-hover:text-primary"
          >
            {item.title}
          </Link>

          <p className="line-clamp-2 text-supporting leading-relaxed text-ink-secondary">
            {item.summary}
          </p>
        </div>

        <div className="flex items-end justify-between gap-2 border-t border-divider pt-3">
          <div className="grid gap-1 text-[11px] font-medium text-ink-secondary">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
              {primaryCategory && (
                <span className="font-semibold text-ink">{primaryCategory}</span>
              )}
              <span>{priceLabel}</span>
            </div>
            <span>{timeLabel}</span>
            {distanceLabel && (
              <span className="font-semibold text-primary">
                {distanceLabel}
              </span>
            )}
          </div>

          <Link
            to={`/kham-pha/${item.id}`}
            aria-label={`Xem chi tiết ${item.title}`}
            className="grid size-10 shrink-0 place-items-center rounded-pill bg-primary text-on-primary transition-transform duration-150 group-hover:translate-x-0.5 motion-reduce:transition-none"
          >
            <ArrowRightIcon size={18} aria-hidden="true" />
          </Link>
        </div>
      </div>
    </article>
  );
}
