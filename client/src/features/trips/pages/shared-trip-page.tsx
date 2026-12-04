import { CalendarDotsIcon, CompassIcon } from '@phosphor-icons/react';
import {
  tripDayDate,
  tripShareTokenSchema,
  type PublicTrip,
} from '@goease/contracts';
import { useEffect, useState } from 'react';
import { flushSync } from 'react-dom';
import { Link, useLocation } from 'react-router';
import { ApiRequestError } from '../../../shared/api/client';
import { formatOutingDateTimeVN } from '../../outings/utils/vn-datetime';
import { readSharedTrip } from '../api/trips-api';
import { TripItinerary } from '../components/trip-itinerary';
import { formatTripDate } from '../utils/trip-dates';

type View =
  | { data: PublicTrip; error?: never }
  | { error: 'missing' | 'network'; data?: never }
  | null;

export function SharedTripPage() {
  const { hash } = useLocation();
  return <TripViewer key={hash} token={hash.slice(1)} />;
}

function TripViewer({ token }: { token: string }) {
  const [view, setView] = useState<View>(null);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    const robots = document.createElement('meta');
    robots.name = 'robots';
    robots.content = 'noindex,nofollow';
    document.head.append(robots);
    const title = document.title;
    document.title = 'Lời mời chuyến đi · GoEase';
    return () => {
      robots.remove();
      document.title = title;
    };
  }, []);

  useEffect(() => {
    if (!tripShareTokenSchema.safeParse(token).success) return;
    const controller = new AbortController();
    function reload() {
      setView(null);
      setRetry((value) => value + 1);
    }
    function clear() {
      controller.abort();
      flushSync(() => setView({ error: 'network' }));
    }
    function show(event: PageTransitionEvent) {
      if (event.persisted) reload();
    }
    window.addEventListener('pagehide', clear);
    window.addEventListener('pageshow', show);
    window.addEventListener('offline', clear);
    window.addEventListener('online', reload);
    void readSharedTrip(token, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) setView({ data });
      })
      .catch((cause) => {
        if (!controller.signal.aborted)
          setView({
            error:
              cause instanceof ApiRequestError && cause.status === 404
                ? 'missing'
                : 'network',
          });
      });
    return () => {
      controller.abort();
      window.removeEventListener('pagehide', clear);
      window.removeEventListener('pageshow', show);
      window.removeEventListener('offline', clear);
      window.removeEventListener('online', reload);
    };
  }, [token, retry]);

  const missing =
    !tripShareTokenSchema.safeParse(token).success || view?.error === 'missing';
  const trip = view?.data;
  return (
    <div className="min-h-screen bg-canvas text-ink">
      <header className="border-b border-divider bg-surface">
        <div className="mx-auto flex min-h-14 max-w-5xl items-center justify-between gap-3 px-4 sm:px-6">
          <Link to="/" className="brand-link">
            <img src="/brand/goease-g-32.svg" width="32" height="32" alt="" />
            GoEase
          </Link>
          <Link to="/" className="return-link text-sm">
            <CompassIcon size={17} /> Khám phá GoEase
          </Link>
        </div>
      </header>
      <main className="mx-auto grid max-w-5xl gap-5 px-4 py-6 sm:px-6 sm:py-8">
        {!view && !missing && (
          <p
            role="status"
            className="rounded-card border border-divider bg-surface p-5"
          >
            Đang mở lời mời…
          </p>
        )}
        {missing && (
          <section className="rounded-hero border border-divider bg-surface p-6">
            <h1 className="text-hero">Lời mời không còn hiệu lực</h1>
            <p className="mt-2 text-sm text-ink-secondary">
              Hỏi người gửi để nhận đường dẫn mới.
            </p>
          </section>
        )}
        {view?.error === 'network' && (
          <section className="rounded-card bg-warm-surface p-5 text-warm-ink">
            <h1 className="text-section">Chưa tải được lịch trình</h1>
            <button
              type="button"
              className="return-link mt-2"
              onClick={() => {
                setView(null);
                setRetry((n) => n + 1);
              }}
            >
              Thử lại
            </button>
          </section>
        )}
        {trip && (
          <>
            <section className="rounded-hero bg-hero-surface p-6 text-on-primary sm:p-9">
              <p className="mb-4 flex items-center gap-2 text-sm font-bold text-selection-soft">
                <CalendarDotsIcon size={19} /> Cần Thơ · {trip.days.length} ngày
              </p>
              <h1 className="break-words text-hero sm:text-4xl">
                {trip.title}
              </h1>
              <p className="mt-2 text-sm text-selection-soft">
                {formatTripDate(trip.startDate)} –{' '}
                {formatTripDate(
                  tripDayDate(trip.startDate, trip.days.length - 1),
                )}
              </p>
              <p className="mt-4 text-xs text-selection-soft">
                Cập nhật {formatOutingDateTimeVN(trip.updatedAt)}
              </p>
            </section>
            <TripItinerary trip={trip} />
            <p className="text-sm text-ink-secondary">
              Giờ ghé tính theo giờ Cần Thơ. Kiểm tra giờ mở cửa và chi phí
              trước khi xuất phát.
            </p>
          </>
        )}
      </main>
    </div>
  );
}
