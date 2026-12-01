import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';
import {
  ArrowClockwiseIcon,
  ArrowSquareOutIcon,
  CalendarBlankIcon,
  ClockIcon,
  CurrencyCircleDollarIcon,
  MapPinIcon,
  WarningCircleIcon,
} from '@phosphor-icons/react';
import type { PublicOuting } from '@goease/contracts';
import { ApiRequestError } from '../../../shared/api/client';
import {
  formatEventStateLabel,
  formatKindLabel,
  formatPriceLabel,
  formatScheduleLabel,
} from '../../discover/utils/format-discovery';
import { fetchPublicOuting } from '../api/outings-api';
import { formatOutingDateTimeVN } from '../utils/vn-datetime';

function upsertMetaTag(name: string, content: string): () => void {
  const existing = document.querySelector(`meta[name="${name}"]`);
  const prevContent = existing?.getAttribute('content') ?? null;
  let el = existing;
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute('name', name);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
  return () => {
    if (!existing) {
      el?.remove();
    } else if (prevContent !== null) {
      existing.setAttribute('content', prevContent);
    }
  };
}

export function PublicSharedOutingPage() {
  const { token } = useParams<{ token: string }>();
  const [state, setState] = useState<
    | { status: 'loading'; data: null; error: null; unavailable: false }
    | { status: 'ready'; data: PublicOuting; error: null; unavailable: false }
    | { status: 'error'; data: null; error: string; unavailable: boolean }
  >({ status: 'loading', data: null, error: null, unavailable: false });
  const [attempt, setAttempt] = useState(0);
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});

  useEffect(() => {
    const cleanupReferrer = upsertMetaTag('referrer', 'no-referrer');
    const cleanupRobots = upsertMetaTag('robots', 'noindex,nofollow');
    return () => {
      cleanupReferrer();
      cleanupRobots();
    };
  }, []);

  useEffect(() => {
    document.title = 'Kèo đi chơi được chia sẻ · GoEase';
    if (!token) {
      setState({
        status: 'error',
        data: null,
        error: 'Link chia sẻ này không tồn tại, đã hết hạn hoặc đã bị thu hồi.',
        unavailable: true,
      });
      return;
    }
    const controller = new AbortController();
    setState({
      status: 'loading',
      data: null,
      error: null,
      unavailable: false,
    });
    void fetchPublicOuting(token, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) {
          document.title = `${data.title} · Kèo GoEase`;
          setState({ status: 'ready', data, error: null, unavailable: false });
        }
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        const isUnavailable =
          err instanceof ApiRequestError &&
          (err.status === 404 || err.status === 400);
        setState({
          status: 'error',
          data: null,
          error: isUnavailable
            ? 'Link chia sẻ này không tồn tại, đã hết hạn hoặc đã bị thu hồi.'
            : 'Không thể tải thông tin kèo lúc này. Vui lòng thử lại.',
          unavailable: isUnavailable,
        });
      });
    return () => controller.abort();
  }, [token, attempt]);

  return (
    <div className="min-h-screen bg-canvas text-ink">
      <header className="border-b border-divider bg-surface">
        <div className="mx-auto flex min-h-14 max-w-4xl items-center justify-between gap-4 px-4 sm:px-6">
          <Link to="/" className="brand-link">
            <img src="/brand/goease-g-32.svg" width="32" height="32" alt="" />
            <span>GoEase</span>
          </Link>
          <span className="rounded-pill bg-selection-soft px-3 py-1 text-xs font-bold text-primary">
            Bản chia sẻ chỉ đọc
          </span>
        </div>
      </header>

      <main className="mx-auto grid max-w-4xl gap-5 px-4 py-6 sm:px-6 sm:py-8">
        {state.status === 'loading' && (
          <div className="grid gap-4">
            <div className="h-32 animate-pulse rounded-hero bg-surface motion-reduce:animate-none" />
            <div className="h-44 animate-pulse rounded-card bg-surface motion-reduce:animate-none" />
          </div>
        )}

        {state.status === 'error' && (
          <div className="mx-auto grid max-w-lg gap-4 rounded-card border border-divider bg-surface p-6 text-center shadow-card">
            <div className="mx-auto grid size-12 place-items-center rounded-icon-tile bg-warm-surface text-warm-ink">
              <WarningCircleIcon size={26} aria-hidden="true" />
            </div>
            <h1 className="text-section text-ink">
              {state.unavailable
                ? 'Link chia sẻ không còn hiệu lực'
                : 'Không thể tải kèo'}
            </h1>
            <p className="text-sm leading-relaxed text-ink-secondary">
              {state.error}
            </p>
            <div className="flex flex-wrap justify-center gap-3 pt-1">
              {!state.unavailable && (
                <button
                  type="button"
                  onClick={() => setAttempt((n) => n + 1)}
                  className="action-button"
                >
                  <ArrowClockwiseIcon size={16} aria-hidden="true" />
                  <span>Thử lại</span>
                </button>
              )}
              <Link to="/" className="return-link">
                Khám phá GoEase
              </Link>
            </div>
          </div>
        )}

        {state.status === 'ready' && (
          <>
            <section className="grid gap-2 rounded-hero border border-hero-surface bg-hero-surface p-5 text-on-primary sm:p-6">
              <p className="text-supporting text-selection-soft">
                Kèo đi chơi được chia sẻ · Chỉ đọc
              </p>
              <h1 className="text-hero">{state.data.title}</h1>
              <div className="mt-1 flex flex-wrap gap-x-5 gap-y-1.5 text-xs text-selection-soft">
                <span className="inline-flex items-center gap-1.5">
                  <CalendarBlankIcon size={14} aria-hidden="true" />
                  <span>
                    Thời gian dự kiến:{' '}
                    {formatOutingDateTimeVN(state.data.proposedTime)}
                  </span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <ClockIcon size={14} aria-hidden="true" />
                  <span>
                    Hiệu lực đến: {formatOutingDateTimeVN(state.data.expiresAt)}
                  </span>
                </span>
              </div>
            </section>

            <ol className="grid gap-3.5">
              {state.data.items.map((choice) => {
                if (choice.availability === 'unavailable' || !choice.catalog) {
                  return (
                    <li
                      key={choice.position}
                      className="flex items-start gap-3 rounded-card border border-divider bg-surface p-4 shadow-card"
                    >
                      <span className="grid size-7 shrink-0 place-items-center rounded-pill bg-switch-track text-xs font-extrabold text-ink-secondary">
                        {choice.position}
                      </span>
                      <div className="grid gap-1">
                        <span className="inline-flex w-fit rounded-pill bg-warm-surface px-2.5 py-0.5 text-[11px] font-bold text-warm-ink">
                          Không còn công khai
                        </span>
                        <p className="text-sm font-bold text-ink">
                          Địa điểm hoặc trải nghiệm này hiện không còn công
                          khai.
                        </p>
                      </div>
                    </li>
                  );
                }

                const card = choice.catalog;
                const primaryImage = card.images[0];
                const showImage =
                  primaryImage && !failedImages[primaryImage.url];
                const eventLabel = formatEventStateLabel(card.eventState);

                return (
                  <li
                    key={choice.position}
                    className="overflow-hidden rounded-card border border-divider bg-surface shadow-card sm:flex"
                  >
                    <div className="relative h-44 shrink-0 bg-featured-media sm:h-auto sm:w-52">
                      {showImage ? (
                        <>
                          <img
                            src={primaryImage.url}
                            alt={primaryImage.alt || card.title}
                            referrerPolicy="no-referrer"
                            loading="lazy"
                            onError={() =>
                              setFailedImages((prev) => ({
                                ...prev,
                                [primaryImage.url]: true,
                              }))
                            }
                            className="h-full w-full object-cover"
                          />
                          <div className="absolute inset-x-0 bottom-0 flex items-center justify-between gap-1 bg-media-label px-2 py-1 text-[10px] text-selection-soft">
                            <span className="truncate">
                              Ảnh: {primaryImage.attribution}
                            </span>
                            <a
                              href={primaryImage.licenseUrl}
                              target="_blank"
                              rel="noreferrer noopener"
                              className="shrink-0 font-semibold text-on-primary underline"
                            >
                              {primaryImage.license}
                            </a>
                          </div>
                        </>
                      ) : (
                        <div className="grid h-full w-full place-items-center text-primary/60">
                          <MapPinIcon
                            size={28}
                            weight="duotone"
                            aria-hidden="true"
                          />
                        </div>
                      )}
                    </div>

                    <div className="grid flex-1 gap-2 p-4">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="grid size-6 place-items-center rounded-pill bg-primary text-xs font-extrabold text-on-primary">
                          {choice.position}
                        </span>
                        <span className="rounded-pill border border-divider bg-canvas px-2 py-0.5 text-[11px] font-semibold text-ink-secondary">
                          {formatKindLabel(card.kind)}
                        </span>
                        {eventLabel && (
                          <span className="rounded-pill bg-warm-surface px-2 py-0.5 text-[11px] font-bold text-warm-ink">
                            {eventLabel}
                          </span>
                        )}
                      </div>

                      <h2 className="text-base font-extrabold text-ink">
                        <Link
                          to={`/kham-pha/${card.id}`}
                          state={{ backTo: `/chia-se/keo/${token}` }}
                          className="hover:text-primary hover:underline"
                        >
                          {card.title}
                        </Link>
                      </h2>
                      <p className="text-xs leading-relaxed text-ink-secondary">
                        {card.summary}
                      </p>

                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink-secondary">
                        <span className="inline-flex items-center gap-1">
                          <CurrencyCircleDollarIcon
                            size={14}
                            aria-hidden="true"
                          />
                          <span>{formatPriceLabel(card.price)}</span>
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <ClockIcon size={14} aria-hidden="true" />
                          <span>{formatScheduleLabel(card.schedule)}</span>
                        </span>
                      </div>

                      {card.directionsUrl && (
                        <div className="pt-1">
                          <a
                            href={card.directionsUrl}
                            target="_blank"
                            rel="noreferrer noopener"
                            className="inline-flex items-center gap-1 text-xs font-bold text-primary hover:underline"
                          >
                            <span>Chỉ đường (Google Maps)</span>
                            <ArrowSquareOutIcon size={13} aria-hidden="true" />
                          </a>
                        </div>
                      )}
                    </div>
                  </li>
                );
              })}
            </ol>
          </>
        )}
      </main>
    </div>
  );
}
