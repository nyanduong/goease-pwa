import { useState } from 'react';
import { CalendarBlankIcon, MapPinIcon, SparkleIcon } from '@phosphor-icons/react';
import type { PublicOutingInvitation } from '@goease/contracts';
import { formatKindLabel } from '../../discover/utils/format-discovery';
import { formatOutingDateTimeVN } from '../utils/vn-datetime';

interface InvitationCardProps {
  invitation: PublicOutingInvitation;
  compact?: boolean;
}

/**
 * Shared public invitation card component used for both owner preview
 * and public presentation. Consumes strictly PublicOutingInvitation fields.
 */
export function InvitationCard({
  invitation,
  compact = false,
}: InvitationCardProps) {
  const [failedImageUrl, setFailedImageUrl] = useState<string | null>(null);

  const firstAvailableWithImage = invitation.items.find(
    (item) =>
      item.availability === 'available' &&
      item.catalog &&
      item.catalog.images.length > 0,
  );
  const heroImage = firstAvailableWithImage?.catalog?.images[0] ?? null;
  const showHeroImage = Boolean(heroImage && failedImageUrl !== heroImage.url);

  return (
    <article
      aria-label={`Thiệp mời: ${invitation.title}`}
      className="overflow-hidden rounded-hero border border-divider bg-surface shadow-card"
    >
      {/* River Night Weekend Hero Header */}
      <div className="bg-hero-surface px-5 pt-5 pb-4 text-on-primary">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <img
              src="/brand/goease-g-32.svg"
              width="30"
              height="30"
              alt=""
              className="shrink-0"
            />
            <span className="text-wordmark tracking-tight text-on-primary">
              GoEase
            </span>
          </div>
          <span className="inline-flex items-center gap-1 rounded-pill bg-hero-media px-2.5 py-1 text-[11px] font-bold text-selection-soft">
            <SparkleIcon
              size={12}
              weight="fill"
              className="text-decorative-coral"
              aria-hidden="true"
            />
            <span>
              {invitation.mode === 'live' ? 'Rủ bạn đi chơi' : 'Bản chụp kèo'}
            </span>
          </span>
        </div>

        <p className="mt-3 text-xs font-medium text-selection-soft">
          Đi chơi cùng mình nhé!
        </p>
        <h3 className="mt-1 text-hero text-on-primary">{invitation.title}</h3>

        {invitation.proposedTime && (
          <p className="mt-2 inline-flex items-center gap-1.5 rounded-pill bg-hero-media px-3 py-1 text-xs font-semibold text-selection-soft">
            <CalendarBlankIcon
              size={13}
              className="text-decorative-coral"
              aria-hidden="true"
            />
            <span>{formatOutingDateTimeVN(invitation.proposedTime)}</span>
          </p>
        )}
      </div>

      {/* Allowed Photo or E2 Fallback Banner */}
      <div
        className={`relative overflow-hidden bg-hero-media ${
          compact ? 'h-32' : 'h-40'
        }`}
      >
        {showHeroImage && heroImage ? (
          <>
            <img
              src={heroImage.url}
              alt={heroImage.alt || invitation.title}
              referrerPolicy="no-referrer"
              onError={() => setFailedImageUrl(heroImage.url)}
              className="h-full w-full object-cover"
            />
            <div className="absolute inset-x-0 bottom-0 flex items-center justify-between gap-2 bg-media-label px-3 py-1 text-[10px] text-selection-soft">
              <span className="truncate">Ảnh: {heroImage.attribution}</span>
              <a
                href={heroImage.licenseUrl}
                target="_blank"
                rel="noreferrer noopener"
                className="shrink-0 font-semibold text-on-primary underline"
              >
                {heroImage.license}
              </a>
            </div>
          </>
        ) : (
          <div className="relative flex h-full w-full items-center justify-between overflow-hidden bg-hero-media px-5 text-selection-soft">
            <div
              aria-hidden="true"
              className="absolute -top-8 -right-8 size-36 rounded-full bg-primary/35"
            />
            <div
              aria-hidden="true"
              className="absolute right-12 -bottom-10 size-24 rounded-full bg-decorative-coral/25"
            />
            <div className="relative z-10 grid gap-1">
              <span className="text-[11px] font-bold tracking-wide text-decorative-coral uppercase">
                River Night Weekend
              </span>
              <p className="text-sm font-bold text-on-primary">
                {invitation.items.length} điểm hẹn đang chờ bạn
              </p>
            </div>
            <MapPinIcon
              size={36}
              weight="duotone"
              className="relative z-10 shrink-0 text-decorative-coral"
              aria-hidden="true"
            />
          </div>
        )}
      </div>

      {/* Ordered Itinerary Summary */}
      <div className="grid gap-3 p-5">
        <ol className="grid gap-2">
          {invitation.items.map((choice) => (
            <li
              key={choice.position}
              className="flex items-start gap-2.5 rounded-field border border-divider bg-canvas px-3 py-2.5"
            >
              <span className="grid size-6 shrink-0 place-items-center rounded-pill bg-primary text-xs font-extrabold text-on-primary">
                {choice.position}
              </span>
              {choice.availability === 'unavailable' || !choice.catalog ? (
                <div className="grid gap-0.5">
                  <span className="text-xs font-bold text-warm-ink">
                    Điểm hẹn không còn công khai
                  </span>
                  <span className="text-[11px] text-ink-secondary">
                    Vị trí #{choice.position}
                  </span>
                </div>
              ) : (
                <div className="grid min-w-0 gap-0.5">
                  <span className="truncate text-sm font-bold text-ink">
                    {choice.catalog.title}
                  </span>
                  <span className="truncate text-[11px] font-medium text-ink-secondary">
                    {formatKindLabel(choice.catalog.kind)}
                    {choice.catalog.address ? ` · ${choice.catalog.address}` : ''}
                  </span>
                </div>
              )}
            </li>
          ))}
        </ol>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-divider pt-3 text-[11px] text-ink-secondary">
          <span>
            {invitation.mode === 'live' ? 'Cập nhật: ' : 'Chụp lúc: '}
            {formatOutingDateTimeVN(invitation.updatedAt)}
          </span>
          <span>Hạn: {formatOutingDateTimeVN(invitation.expiresAt)}</span>
        </div>
      </div>
    </article>
  );
}
