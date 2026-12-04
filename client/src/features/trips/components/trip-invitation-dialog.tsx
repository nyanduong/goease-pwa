import {
  CalendarDotsIcon,
  CopyIcon,
  DownloadSimpleIcon,
  ShareNetworkIcon,
  XIcon,
} from '@phosphor-icons/react';
import {
  type PublicTrip,
  type Trip,
  type TripInvitation,
  type TripInvitationLink,
} from '@goease/contracts';
import { useEffect, useRef, useState } from 'react';
import { ApiRequestError } from '../../../shared/api/client';
import { generateInvitationQrDataUrl } from '../../../shared/utils/qr-code';
import {
  formatOutingDateTimeVN,
  isoToVnDateTimeInput,
  vnDateTimeInputToIso,
} from '../../outings/utils/vn-datetime';
import {
  changeTripInvitation,
  inviteToTrip,
  readSharedTrip,
} from '../api/trips-api';
import { formatTripDate } from '../utils/trip-dates';
import { tripInvitationImage } from '../utils/trip-invitation-image';

export function TripInvitationDialog({
  trip,
  invitation,
  onChange,
  onClose,
}: {
  trip: Trip;
  invitation: TripInvitation | null;
  onChange: (value: TripInvitation | null) => void;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const pending = useRef<AbortController | null>(null);
  const [link, setLink] = useState<TripInvitationLink | null>(null);
  const [preview, setPreview] = useState<PublicTrip | null>(null);
  const [qr, setQr] = useState('');
  const [expiry, setExpiry] = useState(
    invitation ? isoToVnDateTimeInput(invitation.expiresAt) : '',
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');
  const url = link ? new URL(link.sharePath, location.origin).href : '';
  const canNativeShare = typeof navigator.share === 'function';
  useEffect(() => {
    const dialog = ref.current!;
    const opener = document.activeElement;
    dialog.showModal();
    return () => {
      pending.current?.abort();
      pending.current = null;
      dialog.close();
      if (opener instanceof HTMLElement) opener.focus();
    };
  }, []);

  async function run(action: (signal: AbortSignal) => Promise<void>) {
    if (pending.current) return;
    const controller = new AbortController();
    pending.current = controller;
    setBusy(true);
    setError('');
    setFeedback('');
    try {
      await action(controller.signal);
    } catch (cause) {
      if (!controller.signal.aborted) {
        if (cause instanceof ApiRequestError && cause.status === 404) {
          setLink(null);
          setPreview(null);
          setQr('');
          onChange(null);
        }
        setError(
          cause instanceof ApiRequestError && cause.serverMessage
            ? cause.serverMessage
            : 'Chưa thể hoàn tất thao tác. Hãy thử lại.',
        );
      }
    } finally {
      if (!controller.signal.aborted) {
        pending.current = null;
        setBusy(false);
      }
    }
  }

  function getLink() {
    void run(async (signal) => {
      const grant = await inviteToTrip(
        trip.id,
        trip.version,
        invitation?.id ?? null,
        signal,
      );
      signal.throwIfAborted();
      setLink(grant);
      onChange({ id: grant.id, expiresAt: grant.expiresAt });
      setExpiry(isoToVnDateTimeInput(grant.expiresAt));
      const [data, code] = await Promise.all([
        readSharedTrip(grant.sharePath.split('#')[1]!, signal),
        generateInvitationQrDataUrl(
          new URL(grant.sharePath, location.origin).href,
        ),
      ]);
      signal.throwIfAborted();
      setPreview(data);
      setQr(code);
    });
  }

  async function download() {
    if (!preview) return;
    await run(async (signal) => {
      const blob = await tripInvitationImage(preview);
      signal.throwIfAborted();
      const objectUrl = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = objectUrl;
      anchor.download = 'goease-loi-moi-chuyen-di.png';
      anchor.click();
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
      setFeedback('Đã chuẩn bị tải ảnh PNG.');
    });
  }

  function editExpiry() {
    const instant = vnDateTimeInputToIso(expiry);
    if (!invitation || !instant || Date.parse(instant) <= Date.now()) {
      setError('Chọn thời điểm hết hạn trong tương lai.');
      return;
    }
    const shareId = invitation.id;
    void run(async (signal) => {
      const changed = await changeTripInvitation(
        trip.id,
        shareId,
        instant,
        signal,
      );
      onChange(changed);
      setFeedback('Đã lưu thời hạn mới.');
    });
  }

  return (
    <dialog
      ref={ref}
      aria-labelledby="trip-invitation-heading"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      className="fixed inset-0 m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-2xl overflow-auto rounded-hero border border-divider bg-surface p-0 text-ink shadow-card backdrop:bg-black/55"
    >
      <div className="flex items-center justify-between gap-3 p-4 sm:px-6">
        <h2 id="trip-invitation-heading" className="text-section">
          Rủ bạn cùng đi
        </h2>
        <button
          type="button"
          autoFocus
          aria-label="Đóng lời mời"
          className="grid size-10 place-items-center rounded-field hover:bg-selection-soft"
          onClick={onClose}
        >
          <XIcon size={19} />
        </button>
      </div>
      <div className="grid gap-4 px-4 pb-5 sm:px-6">
        <div className="min-w-0 rounded-hero bg-hero-surface p-5 text-on-primary">
          <div className="mb-4 flex items-center gap-2 font-bold">
            <img src="/brand/goease-g-32.svg" width="28" height="28" alt="" />{' '}
            GoEase
          </div>
          <p className="break-words text-hero">
            {preview?.title ?? trip.title}
          </p>
          <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-selection-soft">
            <CalendarDotsIcon size={16} /> Cần Thơ · {trip.dayCount} ngày · Từ{' '}
            {formatTripDate(trip.startDate)}
          </p>
          <ol className="mt-4 grid gap-1.5 text-sm text-selection-soft">
            {(preview?.days ?? trip.days).map((day, index) => (
              <li key={index}>
                <strong>Ngày {index + 1}</strong> ·{' '}
                {day
                  .map((stop) => stop.catalog?.title)
                  .filter(Boolean)
                  .slice(0, 2)
                  .join(', ') || 'Chưa có điểm công khai'}
              </li>
            ))}
          </ol>
        </div>
        {!link && (
          <div className="grid justify-items-start gap-2">
            <p className="text-sm text-ink-secondary">
              Bạn bè mở được lịch trình mới nhất đã lưu qua link. Lời mời mới có
              hạn 7 ngày.
            </p>
            <button
              type="button"
              className="action-button"
              disabled={busy}
              onClick={getLink}
            >
              {invitation ? 'Lấy lại đường dẫn' : 'Bật lời mời'}
            </button>
          </div>
        )}
        {link && (
          <div className="grid gap-3">
            <label className="text-sm font-bold">
              Đường dẫn lời mời
              <input
                className="mt-1 min-h-11 w-full rounded-field border border-control-border bg-canvas px-3 text-sm"
                readOnly
                value={url}
              />
            </label>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                className="action-button"
                disabled={busy}
                onClick={() =>
                  void run(async () => {
                    await navigator.clipboard.writeText(url);
                    setFeedback('Đã sao chép link.');
                  })
                }
              >
                <CopyIcon size={16} /> Sao chép link
              </button>
              {canNativeShare && (
                <button
                  className="return-link"
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    void run(async () => {
                      try {
                        await navigator.share({
                          title: trip.title,
                          text: 'Cùng đi Cần Thơ nhé!',
                          url,
                        });
                        setFeedback('Đã chia sẻ lời mời.');
                      } catch (cause) {
                        if (!(
                          cause instanceof DOMException &&
                          cause.name === 'AbortError'
                        ))
                          throw cause;
                      }
                    })
                  }
                >
                  <ShareNetworkIcon size={16} /> Chia sẻ qua thiết bị
                </button>
              )}
              <button
                type="button"
                className="return-link"
                disabled={busy || !preview}
                onClick={() => void download()}
              >
                <DownloadSimpleIcon size={16} /> Tải thiệp PNG
              </button>
              {!preview && !busy && (
                <button type="button" className="return-link" onClick={getLink}>
                  Tải lại thiệp và mã QR
                </button>
              )}
            </div>
            {qr && (
              <details className="rounded-field border border-divider p-3">
                <summary className="cursor-pointer text-sm font-bold">
                  Hiện mã QR
                </summary>
                <img
                  src={qr}
                  width="240"
                  height="240"
                  alt="Mã QR mở đường dẫn lời mời chuyến đi"
                  className="mt-2 max-w-full rounded-field"
                />
              </details>
            )}
            {preview && (
              <p className="text-xs text-ink-secondary">
                Ảnh PNG ghi lại kế hoạch lúc tải. Đường dẫn mở bản mới nhất đã
                lưu.
              </p>
            )}
          </div>
        )}
        {invitation && (
          <details className="rounded-field border border-divider p-3">
            <summary className="cursor-pointer text-sm font-bold">
              Thời hạn và thu hồi
            </summary>
            <p className="mt-2 text-sm text-ink-secondary">
              Hết hạn: {formatOutingDateTimeVN(invitation.expiresAt)}
            </p>
            <label className="mt-2 grid gap-1 text-sm font-bold">
              Hạn mới theo giờ Việt Nam
              <input
                type="datetime-local"
                value={expiry}
                onChange={(event) => setExpiry(event.target.value)}
                className="min-h-11 w-full min-w-0 rounded-field border border-control-border px-3 sm:w-fit"
              />
            </label>
            <div className="mt-2 flex flex-wrap gap-4 text-sm">
              <button
                type="button"
                className="return-link"
                disabled={busy}
                onClick={editExpiry}
              >
                Lưu thời hạn
              </button>
              <button
                type="button"
                className="font-bold text-warm-ink"
                disabled={busy}
                onClick={() =>
                  void run(async (signal) => {
                    await changeTripInvitation(
                      trip.id,
                      invitation.id,
                      null,
                      signal,
                    );
                    onChange(null);
                    setLink(null);
                    setPreview(null);
                    setQr('');
                    setFeedback('Đã thu hồi lời mời.');
                  })
                }
              >
                Thu hồi lời mời
              </button>
            </div>
          </details>
        )}
        {busy && (
          <p role="status" className="text-sm text-ink-secondary">
            Đang xử lý…
          </p>
        )}
        {error && (
          <p role="alert" className="text-sm text-warm-ink">
            {error}
          </p>
        )}
        {feedback && (
          <p role="status" className="text-sm text-primary">
            {feedback}
          </p>
        )}
      </div>
    </dialog>
  );
}
