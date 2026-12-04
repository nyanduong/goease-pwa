import type { Trip } from '@goease/contracts';
import { type ReactNode, useEffect, useState } from 'react';
import { Link } from 'react-router';
import { ApiRequestError } from '../../../shared/api/client';
import { useAuthSession } from '../../identity/hooks/use-auth-session';
import { withReturnTo } from '../../identity/utils/return-to';
import { readTrip } from '../api/trips-api';

type Props = {
  id: string;
  returnTo: string;
  children: (trip: Trip, reload: () => void) => ReactNode;
};

export function SavedTripScreen({ id, returnTo, children }: Props) {
  const { account, status } = useAuthSession();
  if (status === 'authenticated' && account)
    return (
      <TripLoader key={`${account.id}:${id}`} id={id}>
        {children}
      </TripLoader>
    );

  return (
    <section className="rounded-card border border-divider bg-surface p-6">
      <h1 className="text-section">Mở chuyến đi đã lưu</h1>
      {status === 'error' ? (
        <p className="mt-2 text-sm text-warm-ink">
          Chưa kiểm tra được phiên đăng nhập. Hãy tải lại trang.
        </p>
      ) : (
        <Link
          className="action-button mt-4"
          to={withReturnTo('/dang-nhap', returnTo)}
        >
          Đăng nhập để mở chuyến đi
        </Link>
      )}
    </section>
  );
}

function TripLoader({ id, children }: Pick<Props, 'id' | 'children'>) {
  const [attempt, setAttempt] = useState(0);
  const [trip, setTrip] = useState<Trip | null>(null);
  const [failure, setFailure] = useState<'missing' | 'network' | null>(null);

  function reload() {
    setTrip(null);
    setFailure(null);
    setAttempt((value) => value + 1);
  }

  useEffect(() => {
    const controller = new AbortController();
    void readTrip(id, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) setTrip(data);
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setFailure(
          error instanceof ApiRequestError && error.status === 404
            ? 'missing'
            : 'network',
        );
      });
    return () => controller.abort();
  }, [id, attempt]);

  if (trip) return children(trip, reload);

  return (
    <div className="grid gap-4">
      <Link to="/di-choi" className="return-link w-fit">
        Quay lại Đi chơi
      </Link>
      {failure ? (
        <p
          role="alert"
          className="rounded-card bg-warm-surface p-4 text-warm-ink"
        >
          {failure === 'missing'
            ? 'Chuyến đi không còn khả dụng.'
            : 'Không thể tải chuyến đi.'}{' '}
          {failure === 'network' && (
            <button type="button" className="return-link" onClick={reload}>
              Thử lại
            </button>
          )}
        </p>
      ) : (
        <p
          role="status"
          className="rounded-card border border-divider bg-surface p-5"
        >
          Đang tải lịch trình…
        </p>
      )}
    </div>
  );
}
