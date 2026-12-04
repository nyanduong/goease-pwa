import { CalendarDotsIcon, ArrowRightIcon } from '@phosphor-icons/react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { useAuthSession } from '../../identity/hooks/use-auth-session';
import { listTrips } from '../api/trips-api';
import { formatTripDate } from '../utils/trip-dates';
import { newTripPath, tripDetailPath } from '../utils/trip-paths';

export function TripListSection() {
  const { account, status } = useAuthSession();
  const owner = status === 'authenticated' ? account?.id : undefined;
  return (
    <section
      className="rounded-hero border border-divider bg-surface p-5 sm:p-7"
      aria-labelledby="trips-heading"
    >
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <span className="grid size-11 shrink-0 place-items-center rounded-field bg-selection-soft text-primary">
            <CalendarDotsIcon size={24} />
          </span>
          <div>
            <h2 id="trips-heading" className="section-title">
              Chuyến nhiều ngày
            </h2>
            <p className="mt-1 text-sm text-ink-secondary">
              Xếp điểm đến theo từng ngày cho chuyến đi Cần Thơ.
            </p>
          </div>
        </div>
        <Link className="action-button" to={newTripPath}>
          Lập lịch trình <ArrowRightIcon size={16} />
        </Link>
      </div>
      {owner && <SavedTrips key={owner} />}
    </section>
  );
}

function SavedTrips() {
  const [page, setPage] = useState(1);
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<Awaited<
    ReturnType<typeof listTrips>
  > | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    void listTrips(page, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) setResult(data);
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => controller.abort();
  }, [page, attempt]);

  function showPage(next: number) {
    setResult(null);
    setFailed(false);
    if (next === page) setAttempt((n) => n + 1);
    else setPage(next);
  }
  return (
    <div className="mt-5 border-t border-divider pt-4">
      {!result && !failed && (
        <p role="status" className="text-sm text-ink-secondary">
          Đang tải chuyến đi…
        </p>
      )}
      {failed && (
        <p aria-live="polite" className="text-sm text-warm-ink">
          Không thể tải chuyến đi.{' '}
          <button className="return-link" onClick={() => showPage(page)}>
            Thử lại
          </button>
        </p>
      )}
      {result && !result.items.length && (
        <p className="text-sm text-ink-secondary">
          Chuyến đi bạn lưu sẽ xuất hiện ở đây.
        </p>
      )}
      {!!result?.items.length && (
        <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {result.items.map((trip) => (
            <li key={trip.id}>
              <Link
                to={tripDetailPath(trip.id)}
                className="grid min-h-20 gap-1 rounded-card border border-divider bg-canvas p-3 hover:border-primary"
              >
                <strong className="break-words text-ink">{trip.title}</strong>
                <span className="text-sm text-ink-secondary">
                  {trip.dayCount} ngày · Từ {formatTripDate(trip.startDate)}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {(page > 1 || result?.hasNextPage) && (
        <div className="mt-3 flex gap-3">
          <button
            type="button"
            className="return-link disabled:opacity-40"
            disabled={page === 1}
            onClick={() => showPage(page - 1)}
          >
            Trang trước
          </button>
          <button
            type="button"
            className="return-link disabled:opacity-40"
            disabled={!result?.hasNextPage}
            onClick={() => showPage(page + 1)}
          >
            Trang sau
          </button>
        </div>
      )}
    </div>
  );
}
