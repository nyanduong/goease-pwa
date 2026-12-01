import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import {
  ArrowClockwiseIcon,
  ArrowSquareOutIcon,
  CheckIcon,
  CopyIcon,
  LinkSimpleIcon,
  TrashIcon,
  WarningCircleIcon,
} from '@phosphor-icons/react';
import type {
  Outing,
  OutingShare,
  OutingShareCreateResult,
} from '@goease/contracts';
import { ApiRequestError } from '../../../shared/api/client';
import {
  createOutingShareLink,
  fetchOutingShareLinks,
  revokeOutingShareLink,
} from '../api/outings-api';
import {
  formatOutingDateTimeVN,
  vnDateTimeInputToIso,
} from '../utils/vn-datetime';

interface OutingSharePanelProps {
  outing: Outing;
  ownerId?: string | undefined;
  hasUnsavedChanges?: boolean;
}

type ShareOutcomeState =
  | 'idle'
  | 'unknown_loading'
  | 'unknown_reconciled'
  | 'unknown_failed';

const statusLabels: Record<OutingShare['status'], string> = {
  active: 'Đang hoạt động',
  expired: 'Đã hết hạn',
  revoked: 'Đã thu hồi',
};

export function OutingSharePanel({
  outing,
  ownerId,
  hasUnsavedChanges = false,
}: OutingSharePanelProps) {
  const [expiresAtInput, setExpiresAtInput] = useState('');
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [unknownState, setUnknownState] = useState<ShareOutcomeState>('idle');
  // Raw sharePath/token is kept ONLY in memory for one-time copy
  const [createdShare, setCreatedShare] =
    useState<OutingShareCreateResult | null>(null);
  const [copied, setCopied] = useState(false);

  const [shares, setShares] = useState<OutingShare[]>([]);
  const [page, setPage] = useState(1);
  const [hasNextPage, setHasNextPage] = useState(false);
  const [listLoading, setListLoading] = useState(true);
  const [listError, setListError] = useState<string | null>(null);
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const shareGenRef = useRef(0);
  const reconcileEpochRef = useRef(0);

  const hasUnavailableItem = outing.items.some(
    (item) => item.availability === 'unavailable' || !item.catalog,
  );
  const canCreateShare =
    outing.status === 'ready' &&
    outing.items.length >= 1 &&
    !hasUnavailableItem &&
    !hasUnsavedChanges;

  // Reset share state immediately if outing or owner changes
  useEffect(() => {
    shareGenRef.current += 1;
    reconcileEpochRef.current += 1;
    setCreatedShare(null);
    setCreateError(null);
    setUnknownState('idle');
    setShares([]);
    setPage(1);
  }, [outing.id, ownerId]);

  const loadShares = useCallback(
    async (targetPage?: number, signal?: AbortSignal): Promise<boolean> => {
      const gen = ++shareGenRef.current;
      const effectivePage = targetPage ?? page;
      const ctrl = signal ?? new AbortController().signal;
      setListLoading(true);
      setListError(null);
      try {
        const data = await fetchOutingShareLinks(
          outing.id,
          { page: String(effectivePage), pageSize: '10' },
          ctrl,
        );
        if (!ctrl.aborted && gen === shareGenRef.current) {
          setShares(data.items);
          setHasNextPage(data.hasNextPage);
          if (targetPage !== undefined) setPage(targetPage);
          return true;
        }
        // Discarded because a newer request superseded this one
        return false;
      } catch {
        if (!ctrl.aborted && gen === shareGenRef.current) {
          setListError('Không thể tải danh sách link đã chia sẻ.');
        }
        return false;
      } finally {
        if (!ctrl.aborted && gen === shareGenRef.current) {
          setListLoading(false);
        }
      }
    },
    [outing.id, page],
  );

  useEffect(() => {
    const controller = new AbortController();
    void loadShares(undefined, controller.signal);
    return () => controller.abort();
  }, [loadShares]);

  async function reconcileUnknownShare() {
    const epoch = ++reconcileEpochRef.current;
    setUnknownState('unknown_loading');
    const applied = await loadShares(1);
    if (epoch !== reconcileEpochRef.current) return;
    setUnknownState(applied ? 'unknown_reconciled' : 'unknown_failed');
  }

  async function handleCreateShare(event: FormEvent) {
    event.preventDefault();
    if (unknownState !== 'idle' || creating) return;

    setCreateError(null);
    setCopied(false);

    const expiresAtIso = vnDateTimeInputToIso(expiresAtInput);
    if (!expiresAtIso) {
      setCreateError('Vui lòng chọn thời điểm hết hạn hợp lệ (giờ Việt Nam).');
      return;
    }
    if (Date.parse(expiresAtIso) <= Date.now()) {
      setCreateError('Thời điểm hết hạn phải nằm trong tương lai.');
      return;
    }

    setCreating(true);
    try {
      const result = await createOutingShareLink(outing.id, {
        version: outing.version,
        expiresAt: expiresAtIso,
      });
      setCreatedShare(result);
      setExpiresAtInput('');
      await loadShares(1);
    } catch (err: unknown) {
      // Only definitive 4xx validation/permission responses (NOT INVALID_RESPONSE on 201)
      if (
        err instanceof ApiRequestError &&
        err.status >= 400 &&
        err.status < 500 &&
        err.code !== 'INVALID_RESPONSE'
      ) {
        if (err.code === 'CONFLICT') {
          setCreateError(
            'Kèo vừa được cập nhật. Hãy tải lại trang trước khi tạo link chia sẻ.',
          );
        } else if (err.code === 'CATALOG_UNAVAILABLE') {
          setCreateError(
            'Không thể chia sẻ vì có lựa chọn không còn công khai.',
          );
        } else {
          setCreateError(
            err.serverMessage ?? 'Không thể tạo link chia sẻ. Vui lòng thử lại.',
          );
        }
        return;
      }

      // Network drop / timeout / 5xx / malformed 201 body: server may have committed!
      // Block further POSTs until page=1 metadata is reconciled.
      await reconcileUnknownShare();
    } finally {
      setCreating(false);
    }
  }

  async function handleCopy() {
    if (!createdShare) return;
    const fullUrl = `${window.location.origin}${createdShare.sharePath}`;
    try {
      await navigator.clipboard.writeText(fullUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setCreateError(
        'Trình duyệt không cho phép tự sao chép. Hãy chọn và sao chép đường dẫn thủ công.',
      );
    }
  }

  async function handleRevoke(shareId: string) {
    setRevokingId(shareId);
    setListError(null);
    try {
      await revokeOutingShareLink(outing.id, shareId);
      if (createdShare?.share.id === shareId) {
        setCreatedShare(null);
      }
      await loadShares();
    } catch {
      setListError('Không thể thu hồi link này. Vui lòng thử lại.');
    } finally {
      setRevokingId(null);
    }
  }

  const submitBlockedByUnknown = unknownState !== 'idle';

  return (
    <section
      aria-labelledby="share-panel-heading"
      className="grid gap-4 rounded-card border border-divider bg-surface p-5 shadow-card"
    >
      <div className="flex items-start gap-3">
        <span className="icon-tile" aria-hidden="true">
          <LinkSimpleIcon size={20} />
        </span>
        <div className="grid gap-1">
          <h2 id="share-panel-heading" className="section-title">
            Chia sẻ kèo (chỉ đọc)
          </h2>
          <p className="text-xs leading-relaxed text-ink-secondary">
            Link chia sẻ là bản chụp tên kèo, thời gian dự kiến và thứ tự các
            điểm tại thời điểm tạo. Chỉnh sửa kèo sau đó sẽ không tự cập nhật
            link cũ; ghi chú riêng tư và tài khoản của bạn không bao giờ hiển
            thị.
          </p>
        </div>
      </div>

      {!canCreateShare ? (
        <div className="rounded-field border border-divider bg-canvas p-3.5 text-xs text-ink-secondary">
          {hasUnsavedChanges
            ? 'Hãy lưu các chỉnh sửa hiện tại trước khi tạo link chia sẻ mới.'
            : hasUnavailableItem
              ? 'Kèo đang có lựa chọn không còn công khai. Hãy xóa lựa chọn đó trước khi tạo link chia sẻ.'
              : 'Kèo cần có ít nhất 1 lựa chọn để tạo link chia sẻ.'}
        </div>
      ) : (
        <form
          onSubmit={handleCreateShare}
          className="grid gap-3 rounded-field border border-divider bg-canvas p-4"
        >
          <label className="grid gap-1 text-xs font-bold text-ink">
            <span>Chọn thời điểm hết hạn link (giờ Việt Nam) *</span>
            <input
              type="datetime-local"
              required
              disabled={creating || submitBlockedByUnknown}
              value={expiresAtInput}
              onChange={(e) => setExpiresAtInput(e.target.value)}
              className="min-h-10 max-w-xs rounded-field border border-control-border bg-surface px-3 text-xs text-ink disabled:opacity-60"
            />
          </label>

          {createError && (
            <div
              role="alert"
              className="flex items-center gap-2 rounded-field bg-warm-surface px-3 py-2 text-xs font-semibold text-warm-ink"
            >
              <WarningCircleIcon size={16} aria-hidden="true" />
              <span>{createError}</span>
            </div>
          )}

          {unknownState !== 'idle' && (
            <div
              role="status"
              className="grid gap-2.5 rounded-field bg-warm-surface px-3.5 py-3 text-xs font-semibold text-warm-ink"
            >
              <div className="flex items-start gap-2">
                <WarningCircleIcon
                  size={16}
                  className="mt-0.5 shrink-0"
                  aria-hidden="true"
                />
                <span>
                  {unknownState === 'unknown_loading'
                    ? 'Chưa xác nhận được kết quả tạo link. Đang tải lại danh sách link (trang 1) để đối chiếu…'
                    : unknownState === 'unknown_reconciled'
                      ? 'Chưa nhận được phản hồi xác nhận từ lần tạo vừa rồi; danh sách link (trang 1) bên dưới đã được cập nhật mới nhất. Nếu thấy link mới xuất hiện nhưng không còn URL, hãy thu hồi link đó rồi bấm tiếp tục.'
                      : 'Chưa xác nhận được kết quả tạo link và chưa tải lại được danh sách. Hãy bấm Kiểm tra lại danh sách trước khi tạo link mới.'}
                </span>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={unknownState === 'unknown_loading'}
                  onClick={() => void reconcileUnknownShare()}
                  className="inline-flex items-center gap-1 rounded-field bg-surface px-3 py-1.5 font-bold text-warm-ink shadow-card"
                >
                  <ArrowClockwiseIcon size={14} aria-hidden="true" />
                  <span>Kiểm tra lại danh sách</span>
                </button>
                {unknownState === 'unknown_reconciled' && (
                  <button
                    type="button"
                    onClick={() => setUnknownState('idle')}
                    className="inline-flex items-center gap-1 rounded-field border border-warm-ink/40 bg-surface px-3 py-1.5 font-bold text-ink"
                  >
                    <span>Tôi đã kiểm tra, cho phép tạo link mới</span>
                  </button>
                )}
              </div>
            </div>
          )}

          <div>
            <button
              type="submit"
              disabled={creating || submitBlockedByUnknown}
              className="action-button disabled:cursor-not-allowed disabled:opacity-50"
            >
              {creating ? 'Đang tạo link…' : 'Tạo link chia sẻ'}
            </button>
          </div>
        </form>
      )}

      {/* One-time URL display */}
      {createdShare && (
        <div
          role="status"
          className="grid gap-2.5 rounded-field border border-primary/40 bg-selection-soft p-4"
        >
          <p className="text-xs font-bold text-primary">
            Link chia sẻ vừa tạo (chỉ hiển thị một lần tại đây — hãy sao chép
            ngay):
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              readOnly
              aria-label="Đường dẫn chia sẻ vừa tạo"
              value={`${window.location.origin}${createdShare.sharePath}`}
              className="min-h-10 min-w-[200px] flex-1 rounded-field border border-control-border bg-surface px-3 text-xs text-ink"
            />
            <button
              type="button"
              onClick={() => void handleCopy()}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-field bg-primary px-3.5 text-xs font-bold text-on-primary"
            >
              {copied ? (
                <>
                  <CheckIcon size={15} aria-hidden="true" />
                  <span>Đã sao chép</span>
                </>
              ) : (
                <>
                  <CopyIcon size={15} aria-hidden="true" />
                  <span>Sao chép link</span>
                </>
              )}
            </button>
            <a
              href={createdShare.sharePath}
              target="_blank"
              rel="noreferrer noopener"
              className="inline-flex min-h-10 items-center gap-1 rounded-field border border-control-border bg-surface px-3 text-xs font-bold text-ink hover:bg-canvas"
            >
              <span>Mở thử</span>
              <ArrowSquareOutIcon size={14} aria-hidden="true" />
            </a>
          </div>
        </div>
      )}

      {/* Share Links History */}
      <div className="grid gap-2.5 border-t border-divider pt-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-xs font-bold text-ink">
              Danh sách link đã tạo
            </h3>
            <p className="mt-0.5 text-[11px] text-ink-secondary">
              Vì lý do bảo mật, đường dẫn đầy đủ không hiển thị lại sau khi tải
              lại trang. Bạn có thể thu hồi link cũ bất kỳ lúc nào và tạo link
              mới.
            </p>
          </div>
          <button
            type="button"
            disabled={listLoading}
            onClick={() => void loadShares()}
            className="inline-flex min-h-8 items-center gap-1 rounded-field border border-divider bg-canvas px-2.5 text-[11px] font-bold text-primary hover:bg-selection-soft"
          >
            <ArrowClockwiseIcon size={13} aria-hidden="true" />
            <span>Làm mới</span>
          </button>
        </div>

        {listError && (
          <p role="alert" className="text-xs font-semibold text-warm-ink">
            {listError}
          </p>
        )}

        {listLoading ? (
          <p className="text-xs text-ink-secondary">Đang tải danh sách link…</p>
        ) : shares.length === 0 ? (
          <p className="text-xs text-ink-secondary">
            Chưa có link chia sẻ nào được tạo cho kèo này.
          </p>
        ) : (
          <ul className="grid gap-2">
            {shares.map((s) => (
              <li
                key={s.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-field border border-divider bg-canvas p-3 text-xs"
              >
                <div className="grid gap-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`rounded-pill px-2 py-0.5 text-[11px] font-bold ${
                        s.status === 'active'
                          ? 'bg-selection-soft text-primary'
                          : 'bg-warm-surface text-warm-ink'
                      }`}
                    >
                      {statusLabels[s.status]}
                    </span>
                    <span className="text-ink-secondary">
                      Tạo lúc: {formatOutingDateTimeVN(s.createdAt)}
                    </span>
                  </div>
                  <span className="text-ink-secondary">
                    Hết hạn: {formatOutingDateTimeVN(s.expiresAt)}
                  </span>
                </div>

                {s.status === 'active' && (
                  <button
                    type="button"
                    disabled={revokingId === s.id}
                    onClick={() => void handleRevoke(s.id)}
                    className="inline-flex min-h-9 items-center gap-1 rounded-field border border-divider bg-warm-surface px-3 text-xs font-bold text-warm-ink hover:opacity-90 disabled:opacity-50"
                  >
                    <TrashIcon size={14} aria-hidden="true" />
                    <span>
                      {revokingId === s.id ? 'Đang thu hồi…' : 'Thu hồi'}
                    </span>
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}

        {(page > 1 || hasNextPage) && (
          <div className="flex items-center justify-between pt-1 text-xs">
            <button
              type="button"
              disabled={page <= 1 || unknownState === 'unknown_loading'}
              onClick={() => setPage((p) => p - 1)}
              className="font-bold text-primary disabled:opacity-40"
            >
              ← Trang trước
            </button>
            <span className="text-ink-secondary">Trang {page}</span>
            <button
              type="button"
              disabled={!hasNextPage || unknownState === 'unknown_loading'}
              onClick={() => setPage((p) => p + 1)}
              className="font-bold text-primary disabled:opacity-40"
            >
              Trang sau →
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
