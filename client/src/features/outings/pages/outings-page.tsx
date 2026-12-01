import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import {
  ArrowClockwiseIcon,
  ArrowRightIcon,
  CalendarBlankIcon,
  CaretLeftIcon,
  CaretRightIcon,
  CompassIcon,
  MapTrifoldIcon,
  SignInIcon,
  SparkleIcon,
  TrashIcon,
  WarningCircleIcon,
} from '@phosphor-icons/react';
import type { CatalogItem, Outing } from '@goease/contracts';
import { ApiRequestError } from '../../../shared/api/client';
import { fetchDiscoveryItemDetail } from '../../discover/api/discovery-api';
import {
  formatPriceLabel,
  formatScheduleLabel,
} from '../../discover/utils/format-discovery';
import { useAuthSession } from '../../identity/hooks/use-auth-session';
import { withReturnTo } from '../../identity/utils/return-to';
import { fetchOutings } from '../api/outings-api';
import { OutingChoiceRow } from '../components/outing-choice-row';
import { useLocalOutingDraft } from '../hooks/use-local-outing-draft';
import {
  formatOutingDateTimeVN,
  isoToVnDateTimeInput,
  vnDateTimeInputToIso,
} from '../utils/vn-datetime';

type RevalidatedItemState =
  | { status: 'checking' }
  | { status: 'available'; catalog: CatalogItem }
  | { status: 'unavailable' }
  | { status: 'error' };

export function OutingsPage() {
  const navigate = useNavigate();
  const { status: authStatus, account } = useAuthSession();
  const {
    draft,
    storageWarning,
    saving,
    saveError,
    reconciledOuting,
    collision,
    removeChoice,
    moveChoice,
    updateNote,
    setTitle,
    setProposedTime,
    resetDraft,
    resolveCollision,
    saveDraftToAccount,
  } = useLocalOutingDraft();

  const [statusFilter, setStatusFilter] = useState<'' | 'ready' | 'draft'>('');
  const [page, setPage] = useState(1);
  const [showEmptyBuilder, setShowEmptyBuilder] = useState(false);
  const [showDraftMeta, setShowDraftMeta] = useState(false);
  const [listState, setListState] = useState<{
    loading: boolean;
    items: Outing[];
    total: number;
    hasNextPage: boolean;
    error: string | null;
  }>({
    loading: false,
    items: [],
    total: 0,
    hasNextPage: false,
    error: null,
  });
  const listGenRef = useRef(0);
  const isCurrentPage = useRef(false);
  useLayoutEffect(() => {
    isCurrentPage.current = true;
    return () => {
      isCurrentPage.current = false;
    };
  }, []);

  const [revalidatedMap, setRevalidatedMap] = useState<
    Record<string, RevalidatedItemState>
  >({});

  // Revalidate local draft items against real Discovery API
  const draftIdsKey = draft.items.map((i) => i.catalogItemId).join(',');
  useEffect(() => {
    if (draft.items.length === 0) {
      setRevalidatedMap({});
      return;
    }
    const controller = new AbortController();
    const ids = draft.items.map((i) => i.catalogItemId);

    void Promise.all(
      ids.map(async (id) => {
        try {
          const item = await fetchDiscoveryItemDetail(id, controller.signal);
          return [id, { status: 'available', catalog: item }] as const;
        } catch (err: unknown) {
          if (controller.signal.aborted) return null;
          if (err instanceof ApiRequestError && err.status === 404) {
            return [id, { status: 'unavailable' }] as const;
          }
          return [id, { status: 'error' }] as const;
        }
      }),
    ).then((results) => {
      if (controller.signal.aborted) return;
      const next: Record<string, RevalidatedItemState> = {};
      for (const entry of results) {
        if (entry) next[entry[0]] = entry[1];
      }
      setRevalidatedMap(next);
    });

    return () => controller.abort();
  }, [draftIdsKey]);

  const lastListOwnerRef = useRef<string | undefined>(account?.id);

  // Immediately clear stale list projection when principal changes
  useEffect(() => {
    if (lastListOwnerRef.current !== account?.id || authStatus === 'guest') {
      lastListOwnerRef.current = account?.id;
      listGenRef.current += 1;
      setListState({
        loading: false,
        items: [],
        total: 0,
        hasNextPage: false,
        error: null,
      });
    }
  }, [account?.id, authStatus]);

  const loadOutings = useCallback(
    async (signal?: AbortSignal) => {
      if (
        authStatus !== 'authenticated' ||
        !account?.id ||
        account.role !== 'traveler'
      ) {
        return;
      }
      const gen = ++listGenRef.current;
      const expectedOwner = account.id;
      const ctrl = signal ?? new AbortController().signal;
      setListState((prev) => ({ ...prev, loading: true, error: null }));
      try {
        const data = await fetchOutings(
          {
            page: String(page),
            pageSize: '12',
            ...(statusFilter ? { status: statusFilter } : {}),
          },
          ctrl,
        );
        if (
          !ctrl.aborted &&
          gen === listGenRef.current &&
          lastListOwnerRef.current === expectedOwner
        ) {
          setListState({
            loading: false,
            items: data.items,
            total: data.total,
            hasNextPage: data.hasNextPage,
            error: null,
          });
        }
      } catch {
        if (
          !ctrl.aborted &&
          gen === listGenRef.current &&
          lastListOwnerRef.current === expectedOwner
        ) {
          setListState((prev) => ({
            ...prev,
            loading: false,
            error: 'Không thể tải danh sách kèo của bạn. Vui lòng thử lại.',
          }));
        }
      }
    },
    [authStatus, account?.id, account?.role, page, statusFilter],
  );

  useEffect(() => {
    if (saving) return;
    const controller = new AbortController();
    void loadOutings(controller.signal);
    return () => controller.abort();
  }, [loadOutings, saving]);

  async function handleSaveDraft() {
    const outcome = await saveDraftToAccount();
    if (outcome.kind === 'saved' && isCurrentPage.current) {
      navigate(`/di-choi/${outcome.outing.id}`, {
        state: { banner: 'Đã lưu kèo vào tài khoản của bạn.' },
      });
    }
  }

  const hasUnavailableDraftItem = draft.items.some(
    (i) => revalidatedMap[i.catalogItemId]?.status === 'unavailable',
  );
  const hasUnverifiedNetworkItem = draft.items.some(
    (i) => revalidatedMap[i.catalogItemId]?.status === 'error',
  );
  const hasActiveDraft =
    draft.items.length > 0 ||
    draft.title !== 'Kèo đi chơi mới' ||
    draft.proposedTime !== null ||
    draft.pendingCreate !== null ||
    Boolean(saveError) ||
    Boolean(collision);
  const showDraftSection = hasActiveDraft || showEmptyBuilder;

  return (
    <div className="grid gap-6">
      {/* Compact Editorial Header */}
      <section className="flex flex-wrap items-center justify-between gap-4 rounded-hero border border-hero-surface bg-hero-surface p-5 text-on-primary sm:p-6">
        <div className="grid max-w-2xl gap-1">
          <p className="inline-flex items-center gap-1.5 text-supporting text-selection-soft">
            <MapTrifoldIcon size={15} aria-hidden="true" />
            <span>Kèo ngắn · Tối đa 5 điểm</span>
          </p>
          <h1 className="text-hero">Đi chơi</h1>
          <p className="text-sm leading-relaxed text-selection-soft/90">
            Gom địa điểm yêu thích thành một hành trình gọn nhẹ, sắp xếp thứ
            tự và chia sẻ link chỉ đọc cho bạn bè.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Link
            to="/tim-kiem"
            className="inline-flex min-h-11 items-center gap-2 rounded-field bg-primary px-4 font-control text-control text-on-primary shadow-sm transition-opacity hover:opacity-95"
          >
            <CompassIcon size={18} aria-hidden="true" />
            <span>Khám phá địa điểm</span>
          </Link>
          {!showDraftSection && (
            <button
              type="button"
              onClick={() => setShowEmptyBuilder(true)}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-field border border-white/25 bg-hero-media px-4 text-xs font-bold text-on-primary hover:bg-white/10"
            >
              <span>Tạo nháp mới</span>
            </button>
          )}
        </div>
      </section>

      {storageWarning && (
        <div
          role="status"
          className="rounded-card bg-warm-surface px-4 py-3 text-xs font-semibold text-warm-ink"
        >
          {storageWarning}
        </div>
      )}

      {authStatus === 'error' && (
        <div
          role="status"
          className="rounded-card bg-warm-surface px-4 py-3 text-xs font-semibold text-warm-ink"
        >
          Chưa thể kiểm tra trạng thái đăng nhập do lỗi kết nối. Nháp trên
          thiết bị vẫn được giữ nguyên.
        </div>
      )}

      {collision && (
        <div
          role="alertdialog"
          aria-labelledby="draft-collision-title"
          className="grid gap-3 rounded-card border border-primary/40 bg-selection-soft p-4 text-xs text-ink"
        >
          <div>
            <p id="draft-collision-title" className="font-bold text-primary">
              Phát hiện có hai bản nháp kèo
            </p>
            <p className="mt-0.5 leading-relaxed text-ink-secondary">
              {collision.source === 'guest'
                ? `Bạn vừa chuẩn bị nháp "${collision.incoming.title}" (${collision.incoming.items.length} điểm) trước khi đăng nhập, trong khi tài khoản cũng đang có nháp "${draft.title}" (${draft.items.length} điểm). Hãy chọn bản muốn giữ:`
                : `Tìm thấy nháp cũ "${collision.incoming.title}" (${collision.incoming.items.length} điểm) cùng với nháp hiện tại "${draft.title}" (${draft.items.length} điểm). Hãy chọn bản muốn giữ:`}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => resolveCollision('use_incoming')}
              className="min-h-9 rounded-field bg-primary px-3.5 font-bold text-on-primary"
            >
              Dùng nháp "{collision.incoming.title}"
            </button>
            <button
              type="button"
              onClick={() => resolveCollision('keep_current')}
              className="min-h-9 rounded-field border border-control-border bg-surface px-3.5 font-bold text-ink"
            >
              Giữ nháp hiện tại "{draft.title}"
            </button>
          </div>
        </div>
      )}

      {/* Active Draft Workspace (only shown when user has a draft or opens builder) */}
      {showDraftSection && (
        <section
          aria-labelledby="draft-builder-heading"
          className="grid gap-4 rounded-card border border-primary/30 bg-surface p-5 shadow-card"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <span className="inline-flex rounded-pill bg-selection-soft px-2.5 py-0.5 text-[11px] font-bold text-primary">
                Nháp trên thiết bị · {draft.items.length}/5 điểm
              </span>
              <h2 id="draft-builder-heading" className="mt-1.5 section-title">
                {draft.title || 'Kèo đi chơi mới'}
              </h2>
              <p className="mt-0.5 text-supporting text-ink-secondary">
                {storageWarning
                  ? 'Chỉ lưu tạm trong phiên hiện tại (trình duyệt chặn bộ nhớ cục bộ).'
                  : authStatus === 'authenticated'
                    ? 'Bấm Lưu vào tài khoản để đồng bộ và chia sẻ.'
                    : 'Nháp được giữ an toàn trên thiết bị ngay cả khi tải lại trang.'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setShowDraftMeta((v) => !v)}
                aria-expanded={showDraftMeta}
                className="inline-flex min-h-9 items-center rounded-field border border-divider bg-canvas px-3 text-xs font-bold text-ink hover:border-primary/40"
              >
                {showDraftMeta ? 'Ẩn tên & thời gian' : 'Đổi tên / thời gian'}
              </button>
              {!saving && (
                <Link
                  to="/tim-kiem"
                  className="inline-flex min-h-9 items-center gap-1.5 rounded-field border border-primary bg-selection-soft px-3 text-xs font-bold text-primary hover:bg-primary hover:text-on-primary"
                >
                  <CompassIcon size={15} aria-hidden="true" />
                  <span>Thêm điểm</span>
                </Link>
              )}
            </div>
          </div>

          {/* Progressive Disclosure for Draft Title & Time (always mounted if user renamed or toggled) */}
          {(showDraftMeta ||
            draft.title !== 'Kèo đi chơi mới' ||
            draft.proposedTime !== null ||
            showEmptyBuilder) && (
            <div className="grid gap-3 rounded-field border border-divider bg-canvas p-3.5 sm:grid-cols-2">
              <label className="grid gap-1 text-xs font-bold text-ink">
                <span>Tên kèo *</span>
                <input
                  type="text"
                  maxLength={120}
                  disabled={saving}
                  value={draft.title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Ví dụ: Chiều cuối tuần Cần Thơ"
                  className="min-h-10 rounded-field border border-control-border bg-surface px-3 text-sm font-medium text-ink disabled:bg-canvas"
                />
              </label>

              <label className="grid gap-1 text-xs font-bold text-ink">
                <span>Thời gian dự kiến (giờ Việt Nam)</span>
                <input
                  type="datetime-local"
                  disabled={saving}
                  value={isoToVnDateTimeInput(draft.proposedTime)}
                  onChange={(e) =>
                    setProposedTime(vnDateTimeInputToIso(e.target.value))
                  }
                  className="min-h-10 rounded-field border border-control-border bg-surface px-3 text-xs font-medium text-ink disabled:bg-canvas"
                />
              </label>
            </div>
          )}

          {hasUnavailableDraftItem && (
            <div
              role="alert"
              className="rounded-field bg-warm-surface px-3.5 py-2.5 text-xs font-semibold text-warm-ink"
            >
              Một hoặc nhiều địa điểm trong nháp hiện không còn công khai. Bạn
              vẫn giữ được ghi chú riêng và cần xóa mục không còn công khai
              trước khi lưu.
            </div>
          )}

          {hasUnverifiedNetworkItem && (
            <p className="text-[11px] text-ink-secondary">
              Chưa kiểm tra được trạng thái mới nhất của một số điểm do lỗi mạng.
            </p>
          )}

          {draft.items.length === 0 ? (
            <div className="grid justify-items-center gap-2.5 rounded-field border border-dashed border-control-border/50 bg-canvas p-5 text-center">
              <p className="text-xs leading-relaxed text-ink-secondary">
                Chưa có địa điểm nào trong nháp. Mở một địa điểm trong Khám phá
                và bấm <strong>Thêm vào kèo Đi chơi</strong>.
              </p>
              <Link to="/tim-kiem" className="action-button">
                Khám phá ngay
              </Link>
            </div>
          ) : (
            <ul className="grid gap-3">
              {draft.items.map((item, idx) => {
                const reval = revalidatedMap[item.catalogItemId];
                const isUnavailable = reval?.status === 'unavailable';
                const live = reval?.status === 'available' ? reval.catalog : null;

                return (
                  <OutingChoiceRow
                    key={item.catalogItemId}
                    index={idx}
                    total={draft.items.length}
                    item={{
                      catalogItemId: item.catalogItemId,
                      note: item.note,
                      availability: isUnavailable ? 'unavailable' : 'available',
                      title: live ? live.title : item.preview.title,
                      summary: live ? live.summary : item.preview.summary,
                      kind: live ? live.kind : item.preview.kind,
                      imageUrl: live
                        ? (live.images[0]?.url ?? null)
                        : item.preview.imageUrl,
                      priceLabel: live
                        ? formatPriceLabel(live.price)
                        : item.preview.priceLabel,
                      scheduleLabel: live
                        ? formatScheduleLabel(live.schedule)
                        : item.preview.scheduleLabel,
                    }}
                    disabled={saving}
                    onMove={moveChoice}
                    onRemove={removeChoice}
                    onNoteChange={updateNote}
                  />
                );
              })}
            </ul>
          )}

          {saveError && (
            <div
              role="alert"
              className="grid gap-2 rounded-field bg-warm-surface p-3.5 text-xs font-semibold text-warm-ink"
            >
              <div className="flex items-start gap-2">
                <WarningCircleIcon
                  size={18}
                  className="mt-0.5 shrink-0"
                  aria-hidden="true"
                />
                <span>{saveError}</span>
              </div>
              {reconciledOuting && (
                <div>
                  <Link
                    to={`/di-choi/${reconciledOuting.id}`}
                    className="inline-flex items-center gap-1 font-bold underline"
                  >
                    <span>Mở kèo "{reconciledOuting.title}" đã lưu →</span>
                  </Link>
                </div>
              )}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-divider pt-3">
            {authStatus === 'authenticated' ? (
              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  disabled={saving || !draft.title.trim() || hasUnavailableDraftItem}
                  onClick={() => void handleSaveDraft()}
                  className="action-button disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {saving ? 'Đang lưu…' : 'Lưu vào tài khoản'}
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => {
                    resetDraft();
                    setShowEmptyBuilder(false);
                  }}
                  className="inline-flex min-h-11 items-center gap-1 rounded-field border border-divider bg-canvas px-3.5 text-xs font-bold text-ink-secondary hover:text-ink"
                >
                  <TrashIcon size={15} aria-hidden="true" />
                  <span>Hủy nháp</span>
                </button>
              </div>
            ) : (
              <div className="flex w-full flex-wrap items-center justify-between gap-3 rounded-field bg-selection-soft p-3.5">
                <p className="max-w-xl text-xs leading-relaxed text-ink">
                  Đăng nhập GoEase để lưu kèo vào tài khoản và tạo link chia sẻ
                  chỉ đọc. Nháp hiện tại sẽ được giữ nguyên.
                </p>
                <button
                  type="button"
                  onClick={() =>
                    navigate(withReturnTo('/dang-nhap', '/di-choi'), {
                      state: { from: '/di-choi' },
                    })
                  }
                  className="action-button shrink-0"
                >
                  <SignInIcon size={16} aria-hidden="true" />
                  <span>Đăng nhập để lưu kèo</span>
                </button>
              </div>
            )}
          </div>
        </section>
      )}

      {/* Saved Outings List (Primary Workspace) */}
      <section
        aria-labelledby="saved-outings-heading"
        className="grid gap-4 rounded-card border border-divider bg-surface p-5 shadow-card"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <h2 id="saved-outings-heading" className="section-title">
              Kèo đã lưu
            </h2>
            {authStatus === 'authenticated' && (
              <span className="rounded-pill bg-switch-track px-2.5 py-0.5 text-xs font-bold text-ink-secondary">
                {listState.total}
              </span>
            )}
          </div>

          {authStatus === 'authenticated' && (
            <div
              className="inline-flex w-fit rounded-field bg-switch-track p-1"
              role="group"
              aria-label="Lọc trạng thái kèo"
            >
              {[
                { key: '', label: 'Tất cả' },
                { key: 'ready', label: 'Sẵn sàng' },
                { key: 'draft', label: 'Bản nháp' },
              ].map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  aria-pressed={statusFilter === tab.key}
                  onClick={() => {
                    setStatusFilter(tab.key as '' | 'ready' | 'draft');
                    setPage(1);
                  }}
                  className={`min-h-8 rounded-switch-tab px-3 text-xs font-bold transition-colors ${
                    statusFilter === tab.key
                      ? 'bg-primary text-on-primary shadow-sm'
                      : 'text-ink-secondary hover:text-ink'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          )}
        </div>

        {authStatus !== 'authenticated' ? (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-field bg-canvas p-5 text-xs leading-relaxed text-ink-secondary">
            <span>
              Đăng nhập để xem lại các kèo đã lưu trong tài khoản, chỉnh sửa
              hành trình và chia sẻ cho bạn bè.
            </span>
            <button
              type="button"
              onClick={() =>
                navigate(withReturnTo('/dang-nhap', '/di-choi'), {
                  state: { from: '/di-choi' },
                })
              }
              className="inline-flex min-h-9 items-center gap-1.5 rounded-field bg-primary px-3.5 font-bold text-on-primary"
            >
              <SignInIcon size={15} aria-hidden="true" />
              <span>Đăng nhập để lưu kèo</span>
            </button>
          </div>
        ) : (
          <>
            {listState.error && (
              <div
                role="alert"
                className="flex flex-wrap items-center justify-between gap-2 rounded-field bg-warm-surface p-3 text-xs font-semibold text-warm-ink"
              >
                <span>{listState.error}</span>
                <button
                  type="button"
                  onClick={() => void loadOutings()}
                  className="inline-flex items-center gap-1 underline"
                >
                  <ArrowClockwiseIcon size={14} aria-hidden="true" />
                  <span>Thử lại</span>
                </button>
              </div>
            )}

            {listState.loading ? (
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {[1, 2, 3].map((n) => (
                  <div
                    key={n}
                    className="h-28 animate-pulse rounded-card bg-canvas motion-reduce:animate-none"
                  />
                ))}
              </div>
            ) : listState.items.length === 0 ? (
              <div className="grid justify-items-center gap-2.5 rounded-field bg-canvas p-6 text-center text-xs leading-relaxed text-ink-secondary">
                <p>Chưa có kèo nào được lưu trong mục này.</p>
                {!showDraftSection && (
                  <Link
                    to="/tim-kiem"
                    className="font-bold text-primary hover:underline"
                  >
                    Khám phá địa điểm để tạo kèo đầu tiên →
                  </Link>
                )}
              </div>
            ) : (
              <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {listState.items.map((outing) => (
                  <li key={outing.id}>
                    <Link
                      to={`/di-choi/${outing.id}`}
                      className="group flex h-full flex-col justify-between gap-3 rounded-card border border-divider bg-canvas p-4 transition-colors hover:border-primary/40 hover:bg-surface"
                    >
                      <div className="grid gap-1.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span
                            className={`rounded-pill px-2.5 py-0.5 text-[10px] font-bold ${
                              outing.status === 'ready'
                                ? 'bg-selection-soft text-primary'
                                : 'bg-warm-surface text-warm-ink'
                            }`}
                          >
                            {outing.status === 'ready'
                              ? 'Sẵn sàng'
                              : 'Bản nháp'}
                          </span>
                          <span className="text-[11px] font-semibold text-ink-secondary">
                            {outing.items.length}/5 điểm
                          </span>
                        </div>
                        <h3 className="line-clamp-2 text-sm font-extrabold text-ink group-hover:text-primary">
                          {outing.title}
                        </h3>
                      </div>

                      <div className="flex items-center justify-between gap-2 border-t border-divider pt-2.5 text-[11px] text-ink-secondary">
                        <span className="inline-flex items-center gap-1 truncate">
                          <CalendarBlankIcon size={12} aria-hidden="true" />
                          <span>
                            {formatOutingDateTimeVN(outing.proposedTime)}
                          </span>
                        </span>
                        <span className="inline-flex shrink-0 items-center gap-1 font-bold text-primary">
                          <span>Xem</span>
                          <ArrowRightIcon
                            size={14}
                            aria-hidden="true"
                            className="transition-transform group-hover:translate-x-0.5 motion-reduce:transition-none"
                          />
                        </span>
                      </div>
                    </Link>
                  </li>
                ))}
              </ul>
            )}

            {(page > 1 || listState.hasNextPage) && (
              <div className="flex items-center justify-between border-t border-divider pt-3 text-xs">
                <button
                  type="button"
                  disabled={page <= 1 || listState.loading}
                  onClick={() => setPage((p) => p - 1)}
                  className="inline-flex items-center gap-1 font-bold text-primary disabled:opacity-40"
                >
                  <CaretLeftIcon size={14} aria-hidden="true" />
                  <span>Trang trước</span>
                </button>
                <span className="text-ink-secondary">Trang {page}</span>
                <button
                  type="button"
                  disabled={!listState.hasNextPage || listState.loading}
                  onClick={() => setPage((p) => p + 1)}
                  className="inline-flex items-center gap-1 font-bold text-primary disabled:opacity-40"
                >
                  <span>Trang sau</span>
                  <CaretRightIcon size={14} aria-hidden="true" />
                </button>
              </div>
            )}
          </>
        )}
      </section>

      {/* Subtle Future Trip Note */}
      <p className="flex items-center justify-center gap-1.5 text-center text-xs text-ink-secondary">
        <SparkleIcon size={14} className="text-primary" aria-hidden="true" />
        <span>
          Tính năng lập lịch chuyến đi nhiều ngày (Trip) sẽ mở ở giai đoạn tiếp
          theo.
        </span>
      </p>
    </div>
  );
}
