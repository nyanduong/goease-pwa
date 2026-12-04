import {
  ArrowLeftIcon,
  CalendarDotsIcon,
  FloppyDiskIcon,
  ShareNetworkIcon,
} from '@phosphor-icons/react';
import {
  tripDayDate,
  tripMaxDays,
  tripMaxStopsPerDay,
  tripMinDays,
  tripWriteSchema,
  type Trip,
  type TripInvitation,
  type TripWrite,
} from '@goease/contracts';
import { useEffect, useRef, useState } from 'react';
import {
  Link,
  useBeforeUnload,
  useBlocker,
  useNavigate,
  useParams,
} from 'react-router';
import { ApiRequestError } from '../../../shared/api/client';
import { UnsavedChangesDialog } from '../../../shared/ui/unsaved-changes-dialog';
import { useAuthSession } from '../../identity/hooks/use-auth-session';
import { withReturnTo } from '../../identity/utils/return-to';
import { deleteTrip, readTrip, saveTrip } from '../api/trips-api';
import { TripDayEditor } from '../components/trip-day-editor';
import { TripInvitationDialog } from '../components/trip-invitation-dialog';
import { TripStopPicker } from '../components/trip-stop-picker';
import { formatTripDate, todayInCanTho } from '../utils/trip-dates';

const newPath = '/di-choi/chuyen-di/moi';
const guestDraftKey = 'goease.trip.guest-draft';
const formField =
  'mt-1 min-h-11 w-full rounded-field border border-control-border bg-surface px-3 text-sm text-ink';
type CardIndex = Record<string, Trip['days'][number][number]['catalog']>;

function guestDraft(): { draft: TripWrite; cards: CardIndex } {
  const blank = {
    draft: { title: '', startDate: todayInCanTho(), days: [[], []] },
    cards: {},
  };
  try {
    const saved = JSON.parse(sessionStorage.getItem(guestDraftKey) ?? 'null');
    const draft = tripWriteSchema.safeParse(saved?.draft);
    return draft.success ? { draft: draft.data, cards: saved.cards } : blank;
  } catch {
    return blank;
  }
}

export function TripPlannerPage() {
  const { id } = useParams();
  const { account, status } = useAuthSession();
  const owner = status === 'authenticated' ? account?.id : undefined;
  if (id && !owner)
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
            to={withReturnTo('/dang-nhap', `/di-choi/chuyen-di/${id}`)}
          >
            Đăng nhập để mở chuyến đi
          </Link>
        )}
      </section>
    );
  return (
    <TripEditor
      key={`${owner ?? 'guest'}:${id ?? 'new'}`}
      id={id}
      owner={owner}
    />
  );
}

function TripEditor({
  id,
  owner,
}: {
  id: string | undefined;
  owner: string | undefined;
}) {
  const [initial] = useState(guestDraft);
  const [draft, setDraft] = useState<TripWrite>(initial.draft);
  const [base, setBase] = useState<TripWrite>(initial.draft);
  const [cards, setCards] = useState<CardIndex>(initial.cards);
  const [saved, setSaved] = useState<Trip | null>(null);
  const [invitation, setInvitation] = useState<TripInvitation | null>(null);
  const [day, setDay] = useState(0);
  const [attempt, setAttempt] = useState(0);
  const [loadError, setLoadError] = useState('');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [share, setShare] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [removeDay, setRemoveDay] = useState(false);
  const [conflict, setConflict] = useState(false);
  const navigate = useNavigate();
  const allowNavigation = useRef(false);
  const operation = useRef<AbortController | null>(null);
  const createAttempt = useRef<{ requestId: string; draft: TripWrite } | null>(
    null,
  );
  const dirty = JSON.stringify(draft) !== JSON.stringify(base);
  const blocker = useBlocker(() => dirty && !allowNavigation.current);
  useBeforeUnload((event) => {
    if (dirty && !allowNavigation.current) {
      event.preventDefault();
      event.returnValue = '';
    }
  });
  useEffect(() => () => operation.current?.abort(), []);

  function applyTrip(trip: Trip) {
    const next = {
      title: trip.title,
      startDate: trip.startDate,
      days: trip.days.map((stops) =>
        stops.map(({ catalogItemId, time }) => ({ catalogItemId, time })),
      ),
    };
    setDraft(next);
    setBase(next);
    setCards(
      Object.fromEntries(
        trip.days.flatMap((stops) =>
          stops.map((stop) => [stop.catalogItemId, stop.catalog]),
        ),
      ),
    );
    setInvitation(trip.invitation);
    setDay((current) => Math.min(current, next.days.length - 1));
    setSaved(trip);
  }

  useEffect(() => {
    if (!id) return;
    const controller = new AbortController();
    void readTrip(id, controller.signal)
      .then((trip) => {
        if (!controller.signal.aborted) applyTrip(trip);
      })
      .catch((cause) => {
        if (!controller.signal.aborted)
          setLoadError(
            cause instanceof ApiRequestError && cause.status === 404
              ? 'Chuyến đi không còn khả dụng.'
              : 'Không thể tải chuyến đi.',
          );
      });
    return () => controller.abort();
  }, [id, attempt]);

  function edit(next: TripWrite) {
    setDraft(next);
    setNotice('');
    setError('');
  }

  function replaceDay(stops: TripWrite['days'][number]) {
    edit({
      ...draft,
      days: draft.days.map((current, i) => (i === day ? stops : current)),
    });
  }

  function removeLastDay() {
    const days = draft.days.slice(0, -1);
    setDay((i) => Math.min(i, days.length - 1));
    edit({ ...draft, days });
    setRemoveDay(false);
  }

  function retryLoad() {
    setLoadError('');
    setSaved(null);
    setConflict(false);
    setError('');
    setAttempt((n) => n + 1);
  }

  function loginToSave() {
    try {
      sessionStorage.setItem(guestDraftKey, JSON.stringify({ draft, cards }));
    } catch {
      setError(
        'Trình duyệt không lưu được nháp. Hãy bật lưu trữ trang trước khi đăng nhập.',
      );
      return;
    }
    allowNavigation.current = true;
    void navigate(withReturnTo('/dang-nhap', newPath));
  }

  async function handleSave() {
    if (operation.current) return;
    const parsed = tripWriteSchema.safeParse(draft);
    if (!parsed.success) {
      setError('Nhập tên chuyến và ngày khởi hành hợp lệ trước khi lưu.');
      return;
    }
    if (!owner) {
      loginToSave();
      return;
    }
    const controller = new AbortController();
    operation.current = controller;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const pending = createAttempt.current ?? {
        requestId: crypto.randomUUID(),
        draft: parsed.data,
      };
      if (!saved) createAttempt.current = pending;
      const trip = await saveTrip(
        saved ? parsed.data : pending.draft,
        saved
          ? { id: saved.id, version: saved.version }
          : { accountId: owner, requestId: pending.requestId },
        controller.signal,
      );
      if (controller.signal.aborted) return;
      allowNavigation.current = true;
      if (!saved) {
        try {
          sessionStorage.removeItem(guestDraftKey);
        } catch {
          /* Account copy is already saved. */
        }
        void navigate(`/di-choi/chuyen-di/${trip.id}`, {
          replace: true,
          state: { tripSaved: true },
        });
      } else {
        applyTrip(trip);
        allowNavigation.current = false;
        setNotice('Đã lưu lịch trình.');
      }
    } catch (cause) {
      if (controller.signal.aborted) return;
      const conflictFound =
        cause instanceof ApiRequestError && cause.code === 'CONFLICT';
      if (
        !saved &&
        cause instanceof ApiRequestError &&
        [400, 401, 403, 409].includes(cause.status)
      )
        createAttempt.current = null;
      setConflict(conflictFound);
      setError(
        cause instanceof ApiRequestError && cause.serverMessage
          ? cause.serverMessage
          : 'Chưa xác nhận được lần lưu. Hãy thử lưu lại.',
      );
    } finally {
      if (!controller.signal.aborted) {
        operation.current = null;
        setBusy(false);
      }
    }
  }

  async function handleDelete() {
    if (!saved || operation.current) return;
    const controller = new AbortController();
    operation.current = controller;
    setBusy(true);
    setError('');
    try {
      await deleteTrip(saved.id, saved.version, controller.signal);
      if (controller.signal.aborted) return;
      allowNavigation.current = true;
      void navigate('/di-choi', { replace: true });
    } catch (cause) {
      if (!controller.signal.aborted) {
        setError(
          cause instanceof ApiRequestError && cause.serverMessage
            ? cause.serverMessage
            : 'Không thể xóa chuyến đi lúc này.',
        );
        setConfirmDelete(false);
      }
    } finally {
      if (!controller.signal.aborted) {
        operation.current = null;
        setBusy(false);
      }
    }
  }

  if (id && !saved)
    return (
      <div className="grid gap-4">
        <Link className="return-link w-fit" to="/di-choi">
          Quay lại Đi chơi
        </Link>
        {loadError ? (
          <p
            role="alert"
            className="rounded-card bg-warm-surface p-4 text-warm-ink"
          >
            {loadError}{' '}
            <button className="return-link" onClick={retryLoad}>
              Thử lại
            </button>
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

  const stops = draft.days[day] ?? [];
  const canInvite =
    Boolean(invitation) || draft.days.some((items) => items.length > 0);
  const dateValid =
    /^\d{4}-\d{2}-\d{2}$/.test(draft.startDate) &&
    Number.isFinite(Date.parse(draft.startDate));
  const editingLocked = busy || (!saved && Boolean(createAttempt.current));
  return (
    <div className="grid gap-5">
      <Link to="/di-choi" className="return-link w-fit">
        <ArrowLeftIcon size={16} /> Quay lại Đi chơi
      </Link>
      <header className="flex flex-wrap items-end justify-between gap-4 rounded-hero bg-hero-surface p-5 text-on-primary sm:p-7">
        <div className="min-w-0">
          <p className="mb-2 flex items-center gap-2 text-sm text-selection-soft">
            <CalendarDotsIcon size={17} /> Cần Thơ · {draft.days.length} ngày
          </p>
          <h1 className="break-words text-hero sm:text-3xl">
            {saved
              ? draft.title || 'Lịch trình chuyến đi'
              : 'Lập lịch trình nhiều ngày'}
          </h1>
        </div>
        <div className="flex flex-wrap gap-2">
          {saved && (
            <button
              type="button"
              disabled={dirty || busy || !canInvite}
              onClick={() => setShare(true)}
              title={dirty ? 'Lưu thay đổi trước khi chia sẻ' : undefined}
              className="inline-flex min-h-11 items-center gap-2 rounded-field border border-white/40 bg-hero-media px-4 text-sm font-bold disabled:opacity-55"
            >
              <ShareNetworkIcon size={17} /> Rủ bạn cùng đi
            </button>
          )}
          <button
            type="button"
            onClick={() => void handleSave()}
            disabled={busy || conflict}
            className="inline-flex min-h-11 items-center gap-2 rounded-field bg-primary px-4 text-sm font-bold text-on-primary disabled:opacity-55"
          >
            <FloppyDiskIcon size={17} />{' '}
            {busy
              ? 'Đang xử lý…'
              : owner
                ? 'Lưu lịch trình'
                : 'Đăng nhập để lưu'}
          </button>
        </div>
      </header>
      {error && (
        <p
          role="alert"
          className="rounded-card bg-warm-surface p-3 text-sm text-warm-ink"
        >
          {error}
          {conflict && (
            <button
              type="button"
              className="return-link ml-2"
              onClick={() => {
                if (
                  window.confirm('Bỏ thay đổi trên màn hình và tải bản đã lưu?')
                )
                  retryLoad();
              }}
            >
              Tải bản đã lưu
            </button>
          )}
        </p>
      )}
      {notice && (
        <p role="status" className="text-sm font-semibold text-primary">
          {notice}
        </p>
      )}
      {saved && dirty && (
        <p className="text-sm text-ink-secondary">
          Lưu lịch trình để chia sẻ những thay đổi mới.
        </p>
      )}
      <section
        aria-label="Thông tin chuyến đi"
        className="grid gap-3 rounded-card border border-divider bg-surface p-4 sm:grid-cols-[minmax(0,1fr)_13rem]"
      >
        <label className="text-sm font-bold">
          Tên chuyến đi
          <input
            className={formField}
            placeholder="Ví dụ: Cuối tuần ở Cần Thơ"
            maxLength={120}
            value={draft.title}
            disabled={editingLocked}
            onChange={(event) => edit({ ...draft, title: event.target.value })}
          />
        </label>
        <label className="text-sm font-bold">
          Ngày khởi hành
          <input
            type="date"
            className={formField}
            min="0001-01-01"
            max="9999-12-30"
            value={draft.startDate}
            disabled={editingLocked}
            onChange={(event) =>
              edit({ ...draft, startDate: event.target.value })
            }
          />
        </label>
      </section>
      <div className="grid min-w-0 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(18rem,0.48fr)]">
        <section
          aria-labelledby="trip-days-title"
          className="grid min-w-0 gap-4 rounded-hero border border-divider bg-canvas p-4 sm:p-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 id="trip-days-title" className="section-title">
              Lịch trình theo ngày
            </h2>
            <div className="flex flex-wrap gap-x-4 text-sm">
              {draft.days.length > tripMinDays && (
                <button
                  type="button"
                  disabled={editingLocked}
                  className="return-link"
                  onClick={() =>
                    draft.days.at(-1)?.length
                      ? setRemoveDay(true)
                      : removeLastDay()
                  }
                >
                  Bỏ ngày cuối
                </button>
              )}
              {draft.days.length < tripMaxDays && (
                <button
                  type="button"
                  disabled={editingLocked}
                  className="return-link"
                  onClick={() => {
                    setDay(draft.days.length);
                    edit({ ...draft, days: [...draft.days, []] });
                  }}
                >
                  + Thêm ngày
                </button>
              )}
            </div>
          </div>
          {removeDay && (
            <div
              role="alert"
              className="rounded-field bg-warm-surface p-3 text-sm text-warm-ink"
            >
              Bỏ ngày cuối và các điểm của ngày đó?
              <div className="mt-2 flex flex-wrap gap-3">
                <button
                  className="return-link"
                  type="button"
                  onClick={() => setRemoveDay(false)}
                >
                  Giữ lại
                </button>
                <button
                  className="return-link"
                  type="button"
                  onClick={removeLastDay}
                >
                  Bỏ ngày cuối
                </button>
              </div>
            </div>
          )}
          <div className="flex min-w-0 flex-wrap gap-2" aria-label="Chọn ngày">
            {draft.days.map((items, i) => (
              <button
                key={i}
                type="button"
                aria-pressed={day === i}
                className={`min-h-11 rounded-field border px-3 text-sm font-bold ${day === i ? 'border-primary bg-selection-soft text-primary' : 'border-divider bg-surface hover:border-control-border'}`}
                onClick={() => setDay(i)}
              >
                Ngày {i + 1}
                {items.length > 0 && ` · ${items.length}`}
              </button>
            ))}
          </div>
          <h3 className="font-bold">
            Ngày {day + 1}
            {dateValid &&
              ` · ${formatTripDate(tripDayDate(draft.startDate, day), true)}`}
          </h3>
          <TripDayEditor
            stops={stops}
            cards={cards}
            onChange={replaceDay}
            disabled={editingLocked}
          />
          <p className="text-xs leading-relaxed text-ink-secondary">
            Giờ ghé tính theo giờ Cần Thơ. Kiểm tra giờ mở cửa, chi phí và thời
            gian di chuyển trước khi đi.
          </p>
        </section>
        <TripStopPicker
          selected={stops.map((stop) => stop.catalogItemId)}
          disabled={editingLocked || stops.length >= tripMaxStopsPerDay}
          onAdd={(item) => {
            setCards((current) => ({ ...current, [item.id]: item }));
            replaceDay([...stops, { catalogItemId: item.id, time: null }]);
          }}
        />
      </div>
      {saved &&
        (confirmDelete ? (
          <div
            role="alert"
            className="rounded-card bg-warm-surface p-4 text-sm text-warm-ink"
          >
            Xóa chuyến đi và tắt lời mời đang chia sẻ?
            <div className="mt-2 flex gap-4">
              <button
                className="return-link"
                type="button"
                disabled={busy}
                onClick={() => setConfirmDelete(false)}
              >
                Giữ chuyến đi
              </button>
              <button
                className="return-link"
                type="button"
                disabled={busy}
                onClick={() => void handleDelete()}
              >
                Xóa chuyến đi
              </button>
            </div>
          </div>
        ) : (
          <button
            type="button"
            disabled={busy}
            className="w-fit text-sm font-bold text-warm-ink"
            onClick={() => setConfirmDelete(true)}
          >
            Xóa chuyến đi
          </button>
        ))}
      {saved && share && (
        <TripInvitationDialog
          trip={saved}
          invitation={invitation}
          onChange={setInvitation}
          onClose={() => setShare(false)}
        />
      )}
      {blocker.state === 'blocked' && (
        <UnsavedChangesDialog
          description="Nếu rời trang, những thay đổi chưa lưu trong lịch trình sẽ bị bỏ."
          onStay={blocker.reset}
          onDiscard={blocker.proceed}
        />
      )}
    </div>
  );
}
