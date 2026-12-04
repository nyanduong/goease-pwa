import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Link,
  useBeforeUnload,
  useBlocker,
  useLocation,
  useNavigate,
  useParams,
} from 'react-router';
import {
  ArrowClockwiseIcon,
  ArrowLeftIcon,
  CalendarBlankIcon,
  CheckCircleIcon,
  CompassIcon,
  MapPinIcon,
  PencilSimpleIcon,
  ShareNetworkIcon,
  TrashIcon,
  WarningCircleIcon,
} from '@phosphor-icons/react';
import type { Outing, OutingShare } from '@goease/contracts';
import { ApiRequestError } from '../../../shared/api/client';
import { fetchDiscoveryItemDetail } from '../../discover/api/discovery-api';
import {
  formatKindLabel,
  formatPriceLabel,
  formatScheduleLabel,
} from '../../discover/utils/format-discovery';
import { useAuthSession } from '../../identity/hooks/use-auth-session';
import {
  deleteOuting,
  fetchOutingDetail,
  fetchOutingInvitationStatus,
  updateOuting,
} from '../api/outings-api';
import { OutingChoiceRow } from '../components/outing-choice-row';
import { OutingSharePanel } from '../components/outing-share-panel';
import { UnsavedChangesDialog } from '../../../shared/ui/unsaved-changes-dialog';
import {
  clearSavedEditorDraft,
  loadSavedEditorDraft,
  saveSavedEditorDraft,
} from '../utils/editor-draft-storage';
import {
  formatOutingDateTimeVN,
  isoToVnDateTimeInput,
  vnDateTimeInputToIso,
} from '../utils/vn-datetime';

export function OutingDetailPage() {
  const { id } = useParams<{ id: string }>();
  const location = useLocation();
  const navigate = useNavigate();
  const { status: authStatus, account, verifyCurrentAccount } = useAuthSession();

  const [serverOuting, setServerOuting] = useState<Outing | null>(null);
  const [editBaseVersion, setEditBaseVersion] = useState<number | null>(null);
  const [title, setTitle] = useState('');
  const [proposedTime, setProposedTime] = useState<string | null>(null);
  const [items, setItems] = useState<Outing['items']>([]);
  const [unverifiedIds, setUnverifiedIds] = useState<Record<string, boolean>>(
    {},
  );
  const [dirty, setDirty] = useState(false);
  const [storageWarning, setStorageWarning] = useState<string | null>(null);

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<{
    message: string;
    notFound: boolean;
  } | null>(null);
  const [saving, setSaving] = useState(false);
  const [editing, setEditing] = useState(location.state?.editOuting === true);
  const [shareOpen, setShareOpen] = useState(false);
  const [activeShare, setActiveShare] = useState<OutingShare | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [feedback, setFeedback] = useState<{
    tone: 'success' | 'error' | 'conflict';
    message: string;
  } | null>(() => {
    const banner = (location.state as { banner?: string } | null)?.banner;
    return banner ? { tone: 'success', message: banner } : null;
  });

  const loadGenRef = useRef(0);
  const verifyGenRef = useRef<Record<string, number>>({});
  const dirtyRef = useRef(dirty);
  dirtyRef.current = dirty;
  const savingRef = useRef(false);
  const lastOwnerRef = useRef<string | undefined>(account?.id);
  const activeOwnerRef = useRef<string | undefined>(account?.id);
  activeOwnerRef.current = account?.id;
  const activeOutingIdRef = useRef<string | undefined>(id);
  activeOutingIdRef.current = id;

  // Invalidate per-item retry generations whenever owner or outing route changes
  useEffect(() => {
    for (const k of Object.keys(verifyGenRef.current)) {
      verifyGenRef.current[k] = (verifyGenRef.current[k] ?? 0) + 1;
    }
  }, [account?.id, id]);

  // Immediately clear stale projection if principal changes
  useEffect(() => {
    if (lastOwnerRef.current !== account?.id) {
      lastOwnerRef.current = account?.id;
      loadGenRef.current += 1;
      for (const k of Object.keys(verifyGenRef.current)) {
        verifyGenRef.current[k] = (verifyGenRef.current[k] ?? 0) + 1;
      }
      setServerOuting(null);
      setActiveShare(null);
      setShareOpen(false);
      setEditBaseVersion(null);
      setItems([]);
      setUnverifiedIds({});
      setDirty(false);
      setFeedback(null);
      setLoadError(null);
    }
  }, [account?.id]);

  const persistEditor = useCallback(
    (
      nextTitle: string,
      nextProposedTime: string | null,
      nextItems: Outing['items'],
      nextDirty: boolean,
      baseVersionOverride?: number,
    ) => {
      if (!account?.id || !serverOuting) return;
      if (!nextDirty) {
        clearSavedEditorDraft(account.id, serverOuting.id);
        setStorageWarning(null);
        return;
      }
      const persisted = saveSavedEditorDraft({
        outingId: serverOuting.id,
        ownerId: account.id,
        baseVersion:
          baseVersionOverride ?? editBaseVersion ?? serverOuting.version,
        title: nextTitle,
        proposedTime: nextProposedTime,
        items: nextItems.map((i) => ({
          catalogItemId: i.catalogItemId,
          note: i.note,
        })),
        dirty: true,
      });
      setStorageWarning(
        persisted
          ? null
          : 'Trình duyệt không cho phép lưu bộ nhớ cục bộ; chỉnh sửa chỉ được giữ trong phiên hiện tại.',
      );
    },
    [account?.id, serverOuting, editBaseVersion],
  );

  const hydrateAndRestoreDraft = useCallback(
    async (data: Outing, forceReset: boolean, signal?: AbortSignal) => {
      setServerOuting(data);
      const savedDraft =
        !forceReset && account?.id
          ? loadSavedEditorDraft(account.id, data.id)
          : null;

      if (savedDraft && savedDraft.dirty) {
        // Hydrate live catalog & availability from serverOuting + Discovery API (never stale cache)
        const serverMap = new Map(
          data.items.map((item) => [item.catalogItemId.toLowerCase(), item]),
        );

        const nextUnverified: Record<string, boolean> = {};
        const hydratedItems = await Promise.all(
          savedDraft.items.map(async (choice, idx): Promise<Outing['items'][number]> => {
            const idLower = choice.catalogItemId.toLowerCase();
            const fromServer = serverMap.get(idLower);
            if (fromServer) {
              return {
                ...fromServer,
                position: idx + 1,
                note: choice.note,
              };
            }
            // Newly added choice (not yet saved to serverOuting): fetch live Discovery card
            try {
              const live = await fetchDiscoveryItemDetail(
                idLower,
                signal ?? new AbortController().signal,
              );
              return {
                catalogItemId: idLower,
                note: choice.note,
                position: idx + 1,
                availability: 'available',
                catalog: {
                  id: live.id,
                  kind: live.kind,
                  title: live.title,
                  summary: live.summary,
                  areaCode: live.areaCode,
                  address: live.address,
                  location: live.location,
                  price: live.price,
                  schedule: live.schedule,
                  images: live.images,
                  eventState: live.eventState,
                  directionsUrl: live.directionsUrl,
                },
              };
            } catch (err: unknown) {
              const confirmedWithdrawn =
                err instanceof ApiRequestError &&
                (err.status === 404 || err.status === 400);
              if (!confirmedWithdrawn) {
                nextUnverified[idLower] = true;
              }
              return {
                catalogItemId: idLower,
                note: choice.note,
                position: idx + 1,
                availability: 'unavailable',
                catalog: null,
              };
            }
          }),
        );

        if (signal?.aborted) return;

        setTitle(savedDraft.title);
        setProposedTime(savedDraft.proposedTime);
        setItems(hydratedItems);
        setUnverifiedIds(nextUnverified);
        setEditBaseVersion(savedDraft.baseVersion);
        setDirty(true);

        if (savedDraft.baseVersion !== data.version) {
          setFeedback({
            tone: 'conflict',
            message:
              'Kèo trên máy chủ đã thay đổi kể từ lúc bạn bắt đầu chỉnh sửa. Hãy tải lại bản mới nhất để tránh ghi đè, hoặc đối chiếu trước khi lưu.',
          });
        }
        return;
      }

      if (!forceReset && dirtyRef.current) {
        return;
      }

      setTitle(data.title);
      setProposedTime(data.proposedTime);
      setItems(data.items);
      setEditBaseVersion(data.version);
      setDirty(false);
      if (account?.id) {
        clearSavedEditorDraft(account.id, data.id);
      }
    },
    [account?.id],
  );

  const handleRetryVerifyItem = useCallback(
    async (catalogItemId: string) => {
      const ownerSnapshot = activeOwnerRef.current;
      const outingIdSnapshot = activeOutingIdRef.current;
      const loadGenSnapshot = loadGenRef.current;
      if (!ownerSnapshot || !outingIdSnapshot) return;
      const idLower = catalogItemId.toLowerCase();
      const gen = (verifyGenRef.current[idLower] ?? 0) + 1;
      verifyGenRef.current[idLower] = gen;

      try {
        const live = await fetchDiscoveryItemDetail(
          idLower,
          new AbortController().signal,
        );
        if (
          activeOwnerRef.current !== ownerSnapshot ||
          activeOutingIdRef.current !== outingIdSnapshot ||
          loadGenRef.current !== loadGenSnapshot ||
          verifyGenRef.current[idLower] !== gen
        ) {
          return;
        }
        setItems((prev) =>
          prev.map((it) =>
            it.catalogItemId.toLowerCase() === idLower
              ? {
                  ...it,
                  availability: 'available',
                  catalog: {
                    id: live.id,
                    kind: live.kind,
                    title: live.title,
                    summary: live.summary,
                    areaCode: live.areaCode,
                    address: live.address,
                    location: live.location,
                    price: live.price,
                    schedule: live.schedule,
                    images: live.images,
                    eventState: live.eventState,
                    directionsUrl: live.directionsUrl,
                  },
                }
              : it,
          ),
        );
        setUnverifiedIds((prev) => {
          if (!prev[idLower]) return prev;
          const next = { ...prev };
          delete next[idLower];
          return next;
        });
      } catch (err: unknown) {
        if (
          activeOwnerRef.current !== ownerSnapshot ||
          activeOutingIdRef.current !== outingIdSnapshot ||
          loadGenRef.current !== loadGenSnapshot ||
          verifyGenRef.current[idLower] !== gen
        ) {
          return;
        }
        const confirmedWithdrawn =
          err instanceof ApiRequestError &&
          (err.status === 404 || err.status === 400);
        if (confirmedWithdrawn) {
          setUnverifiedIds((prev) => {
            if (!prev[idLower]) return prev;
            const next = { ...prev };
            delete next[idLower];
            return next;
          });
        }
      }
    },
    [],
  );

  const loadOuting = useCallback(
    async (forceReset = false, signal?: AbortSignal) => {
      if (!id || authStatus !== 'authenticated' || !account?.id) return;
      const gen = ++loadGenRef.current;
      const ctrl = signal ?? new AbortController().signal;
      setLoading((prev) => (serverOuting ? prev : true));
      setLoadError(null);
      try {
        const [data, invitationStatus] = await Promise.all([
          fetchOutingDetail(id, ctrl),
          fetchOutingInvitationStatus(id, ctrl).catch(() => ({
            activeShare: null,
          })),
        ]);
        if (!ctrl.aborted && gen === loadGenRef.current) {
          setActiveShare(invitationStatus.activeShare);
          await hydrateAndRestoreDraft(data, forceReset, ctrl);
        }
      } catch (err: unknown) {
        if (ctrl.aborted || gen !== loadGenRef.current) return;
        const notFound =
          err instanceof ApiRequestError &&
          (err.status === 404 || err.status === 410 || err.status === 400);
        setLoadError({
          message: notFound
            ? 'Không tìm thấy kèo này hoặc bạn không có quyền truy cập.'
            : 'Không thể tải thông tin kèo. Vui lòng thử lại.',
          notFound,
        });
      } finally {
        if (!ctrl.aborted && gen === loadGenRef.current) {
          setLoading(false);
        }
      }
    },
    [id, authStatus, account?.id, hydrateAndRestoreDraft, serverOuting],
  );

  useEffect(() => {
    if (authStatus === 'authenticated' && account?.id) {
      const controller = new AbortController();
      void loadOuting(false, controller.signal);
      return () => controller.abort();
    }
    if (authStatus === 'guest') {
      setLoading(false);
    }
    return undefined;
  }, [id, authStatus, account?.id]);

  const blocker = useBlocker(({ nextLocation }) => {
    if (!dirty || saving || deleting) return false;
    const isPickingRoute =
      nextLocation.pathname === '/tim-kiem' &&
      new URLSearchParams(nextLocation.search).get('targetOuting') === id;
    const isDetailView = nextLocation.pathname.startsWith('/kham-pha/');
    return !isPickingRoute && !isDetailView;
  });

  useBeforeUnload((e) => {
    if (dirty && !saving) {
      e.preventDefault();
    }
  });

  useEffect(() => {
    if (!dirty && blocker.state === 'blocked') {
      blocker.proceed();
    }
  }, [dirty, blocker]);

  function handleTitleChange(nextTitle: string) {
    if (savingRef.current) return;
    setTitle(nextTitle);
    setDirty(true);
    persistEditor(nextTitle, proposedTime, items, true);
  }

  function handleProposedTimeChange(nextTime: string | null) {
    if (savingRef.current) return;
    setProposedTime(nextTime);
    setDirty(true);
    persistEditor(title, nextTime, items, true);
  }

  function handleMove(index: number, direction: -1 | 1) {
    if (savingRef.current) return;
    const target = index + direction;
    if (target < 0 || target >= items.length) return;
    const next = [...items];
    const [moved] = next.splice(index, 1);
    if (!moved) return;
    next.splice(target, 0, moved);
    setItems(next);
    setDirty(true);
    persistEditor(title, proposedTime, next, true);
  }

  function handleRemove(catalogItemId: string) {
    if (savingRef.current) return;
    const next = items.filter((i) => i.catalogItemId !== catalogItemId);
    setItems(next);
    setDirty(true);
    persistEditor(title, proposedTime, next, true);
  }

  function handleNoteChange(catalogItemId: string, note: string) {
    if (savingRef.current) return;
    const next = items.map((i) =>
      i.catalogItemId === catalogItemId
        ? { ...i, note: note.slice(0, 500) }
        : i,
    );
    setItems(next);
    setDirty(true);
    persistEditor(title, proposedTime, next, true);
  }

  async function handleSave(): Promise<boolean> {
    if (!serverOuting || !account?.id || savingRef.current) return false;
    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      setFeedback({
        tone: 'error',
        message: 'Tên kèo không được để trống.',
      });
      return false;
    }

    savingRef.current = true;
    setSaving(true);
    setFeedback(null);

    const expectedAccountId = account.id;
    const versionToSend = editBaseVersion ?? serverOuting.version;
    const genAtSubmit = loadGenRef.current;

    try {
      const liveCheck = await verifyCurrentAccount();
      if (!liveCheck.ok || liveCheck.account.id !== expectedAccountId) {
        setFeedback({
          tone: 'error',
          message:
            'Phiên đăng nhập đã thay đổi hoặc hết hạn. Các chỉnh sửa của bạn vẫn được giữ lại.',
        });
        return false;
      }

      const updated = await updateOuting(serverOuting.id, {
        version: versionToSend,
        outing: {
          title: trimmedTitle,
          proposedTime,
          status: items.length > 0 ? 'ready' : 'draft',
          items: items.map((i) => ({
            catalogItemId: i.catalogItemId,
            note: i.note && i.note.trim().length > 0 ? i.note.trim() : null,
          })),
        },
      });
      if (genAtSubmit !== loadGenRef.current) return false;
      clearSavedEditorDraft(expectedAccountId, serverOuting.id);
      if (updated.status === 'draft') {
        setActiveShare(null);
      } else {
        void fetchOutingInvitationStatus(
          serverOuting.id,
          new AbortController().signal,
        )
          .then((res) => {
            if (genAtSubmit === loadGenRef.current) {
              setActiveShare(res.activeShare);
            }
          })
          .catch(() => {
            // Keep existing status if status check fails transiently
          });
      }
      await hydrateAndRestoreDraft(updated, true);
      setEditing(false);
      setFeedback({
        tone: 'success',
        message: 'Đã lưu thay đổi kèo thành công.',
      });
      return true;
    } catch (err: unknown) {
      if (err instanceof ApiRequestError) {
        if (err.code === 'CONFLICT' || err.status === 409) {
          const controller = new AbortController();
          try {
            const latest = await fetchOutingDetail(
              serverOuting.id,
              controller.signal,
            );
            setServerOuting(latest);
          } catch {
            // Keep existing serverOuting if refetch fails
          }
          setFeedback({
            tone: 'conflict',
            message:
              'Kèo vừa được cập nhật ở nơi khác. Chỉnh sửa của bạn vẫn được giữ bên dưới; hãy tải lại bản mới nhất hoặc bấm Ghi đè bằng bản của tôi.',
          });
          return false;
        }
        if (err.code === 'OUTING_REMOVED' || err.status === 410) {
          setFeedback({
            tone: 'error',
            message: 'Kèo này đã bị xóa nên không thể lưu thay đổi.',
          });
          return false;
        }
        if (err.code === 'CATALOG_UNAVAILABLE') {
          setFeedback({
            tone: 'error',
            message:
              'Có địa điểm không còn công khai. Vui lòng xóa mục đó trước khi lưu.',
          });
          return false;
        }
        setFeedback({
          tone: 'error',
          message:
            err.serverMessage ?? 'Không thể lưu thay đổi. Vui lòng thử lại.',
        });
        return false;
      }
      setFeedback({
        tone: 'error',
        message: 'Mất kết nối máy chủ. Các chỉnh sửa của bạn vẫn được giữ.',
      });
      return false;
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (!serverOuting || !account?.id) return;
    setDeleting(true);
    setFeedback(null);
    try {
      await deleteOuting(serverOuting.id, { version: serverOuting.version });
      clearSavedEditorDraft(account.id, serverOuting.id);
      setDirty(false);
      navigate('/di-choi', { replace: true });
    } catch (err: unknown) {
      if (err instanceof ApiRequestError && err.status === 409) {
        setFeedback({
          tone: 'conflict',
          message:
            'Kèo vừa được cập nhật. Hãy tải lại bản mới nhất trước khi xóa.',
        });
      } else {
        setFeedback({
          tone: 'error',
          message: 'Không thể xóa kèo lúc này. Vui lòng thử lại.',
        });
      }
    } finally {
      setDeleting(false);
      setConfirmDelete(false);
    }
  }

  if (authStatus === 'guest') {
    return (
      <div className="mx-auto grid max-w-lg gap-4 rounded-card border border-divider bg-surface p-6 shadow-card">
        <h1 className="text-section text-ink">Cần đăng nhập để xem kèo</h1>
        <p className="text-sm text-ink-secondary">
          Kèo đi chơi đã lưu thuộc về tài khoản riêng của bạn.
        </p>
        <div className="flex flex-wrap gap-3">
          <Link
            to="/dang-nhap"
            state={{ from: `/di-choi/${id ?? ''}` }}
            className="action-button"
          >
            Đăng nhập
          </Link>
          <Link to="/di-choi" className="return-link">
            Về Đi chơi
          </Link>
        </div>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="grid gap-4">
        <div className="h-32 animate-pulse rounded-card bg-surface motion-reduce:animate-none" />
        <div className="h-56 animate-pulse rounded-card bg-surface motion-reduce:animate-none" />
      </div>
    );
  }

  if (loadError || !serverOuting) {
    return (
      <div className="mx-auto grid max-w-lg gap-4 rounded-card border border-divider bg-surface p-6 text-center shadow-card">
        <div className="mx-auto grid size-12 place-items-center rounded-icon-tile bg-warm-surface text-warm-ink">
          <WarningCircleIcon size={26} aria-hidden="true" />
        </div>
        <h1 className="text-section text-ink">Không thể mở kèo</h1>
        <p className="text-sm text-ink-secondary">
          {loadError?.message ?? 'Kèo không tồn tại.'}
        </p>
        <div className="flex flex-wrap justify-center gap-3">
          {!loadError?.notFound && (
            <button
              type="button"
              onClick={() => void loadOuting(false)}
              className="action-button"
            >
              <ArrowClockwiseIcon size={16} aria-hidden="true" />
              <span>Thử lại</span>
            </button>
          )}
          <Link to="/di-choi" className="return-link">
            Về danh sách Đi chơi
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="grid gap-5">
      {blocker.state === 'blocked' && (
        <UnsavedChangesDialog
          description="Nếu rời trang, những thay đổi vừa thực hiện trong kèo này sẽ bị bỏ."
          onStay={blocker.reset}
          onDiscard={() => {
            if (account?.id) clearSavedEditorDraft(account.id, serverOuting.id);
            setDirty(false);
          }}
        />
      )}

      {storageWarning && (
        <div
          role="status"
          className="rounded-card bg-warm-surface px-4 py-3 text-xs font-semibold text-warm-ink"
        >
          {storageWarning}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link
          to="/di-choi"
          className="inline-flex items-center gap-1.5 text-xs font-bold text-primary hover:underline"
        >
          <ArrowLeftIcon size={15} aria-hidden="true" />
          <span>Quay lại Đi chơi</span>
        </Link>

        <div className="flex items-center gap-2">
          {dirty && (
            <span className="rounded-pill bg-warm-surface px-2.5 py-1 text-[11px] font-bold text-warm-ink">
              Có thay đổi chưa lưu
            </span>
          )}
          <span className="rounded-pill border border-divider bg-surface px-2.5 py-1 text-[11px] font-bold text-ink-secondary">
            {activeShare?.status === 'active' ? 'Đang mời bạn' : 'Riêng tư'}
          </span>
          <span
            className={`rounded-pill px-3 py-1 text-xs font-bold ${
              serverOuting.status === 'ready'
                ? 'bg-selection-soft text-primary'
                : 'bg-warm-surface text-warm-ink'
            }`}
          >
            {serverOuting.status === 'ready' ? 'Sẵn sàng' : 'Bản nháp'}
          </span>
        </div>
      </div>

      {feedback && (
        <div
          role="status"
          className={`flex flex-wrap items-center justify-between gap-3 rounded-card p-4 text-xs font-semibold ${
            feedback.tone === 'success'
              ? 'bg-selection-soft text-primary'
              : 'bg-warm-surface text-warm-ink'
          }`}
        >
          <div className="flex items-center gap-2">
            {feedback.tone === 'success' ? (
              <CheckCircleIcon size={18} aria-hidden="true" />
            ) : (
              <WarningCircleIcon size={18} aria-hidden="true" />
            )}
            <span>{feedback.message}</span>
          </div>
          {feedback.tone === 'conflict' && (
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  setFeedback(null);
                  void loadOuting(true);
                }}
                className="inline-flex items-center gap-1 rounded-field bg-surface px-3 py-1.5 font-bold text-warm-ink shadow-card"
              >
                <ArrowClockwiseIcon size={14} aria-hidden="true" />
                <span>Tải lại bản mới nhất</span>
              </button>
              {editBaseVersion !== serverOuting.version && (
                <button
                  type="button"
                  onClick={() => {
                    setEditBaseVersion(serverOuting.version);
                    persistEditor(
                      title,
                      proposedTime,
                      items,
                      true,
                      serverOuting.version,
                    );
                    setFeedback(null);
                  }}
                  className="inline-flex items-center gap-1 rounded-field border border-warm-ink/40 bg-surface px-3 py-1.5 font-bold text-warm-ink"
                >
                  <span>Chấp nhận phiên bản mới &amp; giữ chỉnh sửa</span>
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* Outing Hero Header + Mode Controls */}
      <section className="flex flex-wrap items-start justify-between gap-4 rounded-hero border border-hero-surface bg-hero-surface p-5 text-on-primary sm:p-6">
        <div className="grid max-w-2xl gap-1.5">
          <div className="flex flex-wrap items-center gap-2 text-supporting text-selection-soft">
            <span>{items.length}/5 điểm</span>
            <span>·</span>
            <span className="inline-flex items-center gap-1">
              <CalendarBlankIcon size={13} aria-hidden="true" />
              <span>{formatOutingDateTimeVN(proposedTime)}</span>
            </span>
          </div>
          <h1 className="text-hero">{title || serverOuting.title}</h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => setShareOpen(true)}
            aria-haspopup="dialog"
            aria-expanded={shareOpen}
            className={`inline-flex min-h-11 items-center gap-1.5 rounded-field px-4 font-control text-control transition-colors ${
              serverOuting.status === 'ready' && !editing && !dirty
                ? 'bg-primary text-on-primary shadow-sm hover:opacity-95'
                : 'border border-white/25 bg-hero-media text-on-primary hover:bg-white/10'
            }`}
          >
            <ShareNetworkIcon size={17} aria-hidden="true" />
            <span>Rủ bạn đi chơi</span>
          </button>
          {!editing && !dirty && (
            <button
              type="button"
              onClick={() => setEditing(true)}
              className={`inline-flex min-h-11 items-center gap-1.5 rounded-field px-4 font-control text-control transition-colors ${
                serverOuting.status === 'ready'
                  ? 'border border-white/25 bg-hero-media text-on-primary hover:bg-white/10'
                  : 'bg-primary text-on-primary shadow-sm hover:opacity-95'
              }`}
            >
              <PencilSimpleIcon size={17} aria-hidden="true" />
              <span>Chỉnh sửa kèo</span>
            </button>
          )}
        </div>
      </section>

      {/* Progressive Disclosure: Invite Friends Dialog */}
      <OutingSharePanel
        open={shareOpen}
        onClose={() => setShareOpen(false)}
        outing={serverOuting}
        ownerId={account?.id}
        activeShare={activeShare}
        onActiveShareChange={setActiveShare}
        onReloadOuting={() => {
          setShareOpen(false);
          void loadOuting(true);
        }}
        hasUnsavedChanges={dirty}
        isEditing={editing}
        onSaveBeforeInvite={handleSave}
        onReturnToEdit={() => setEditing(true)}
        savingOuting={saving}
      />

      {/* View Mode vs Edit Mode */}
      {!editing && !dirty ? (
        <section
          aria-label="Hành trình kèo"
          className="grid gap-4 rounded-card border border-divider bg-surface p-5 shadow-card"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="section-title">
              Thứ tự hành trình ({items.length}/5)
            </h2>
            {items.length < 5 && (
              <Link
                to={`/tim-kiem?targetOuting=${encodeURIComponent(serverOuting.id)}`}
                className="inline-flex items-center gap-1 text-xs font-bold text-primary hover:underline"
              >
                <CompassIcon size={15} aria-hidden="true" />
                <span>Thêm địa điểm</span>
              </Link>
            )}
          </div>

          {items.length === 0 ? (
            <div className="grid justify-items-center gap-3 rounded-field bg-canvas p-6 text-center">
              <p className="text-sm font-bold text-ink">
                Kèo hiện chưa có địa điểm nào
              </p>
              <p className="max-w-md text-xs text-ink-secondary">
                Thêm 1–5 địa điểm từ Khám phá để chuyển kèo sang trạng thái Sẵn
                sàng chia sẻ.
              </p>
              <Link
                to={`/tim-kiem?targetOuting=${encodeURIComponent(serverOuting.id)}`}
                className="action-button"
              >
                Tìm địa điểm ngay
              </Link>
            </div>
          ) : (
            <ol className="grid gap-3">
              {items.map((item, idx) => {
                const isNetErr = Boolean(unverifiedIds[item.catalogItemId]);
                const catalog = item.catalog;
                const primaryImage = catalog?.images[0];

                return (
                  <li
                    key={item.catalogItemId}
                    className="flex flex-col overflow-hidden rounded-card border border-divider bg-canvas sm:flex-row"
                  >
                    <div className="relative h-36 shrink-0 bg-featured-media sm:h-auto sm:w-44">
                      {primaryImage ? (
                        <img
                          src={primaryImage.url}
                          alt={primaryImage.alt || catalog?.title || ''}
                          loading="lazy"
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <div className="grid h-full w-full place-items-center text-primary/60">
                          <MapPinIcon
                            size={24}
                            weight="duotone"
                            aria-hidden="true"
                          />
                        </div>
                      )}
                      <span className="absolute top-2.5 left-2.5 grid size-7 place-items-center rounded-pill bg-hero-surface text-xs font-extrabold text-on-primary shadow-sm">
                        {idx + 1}
                      </span>
                    </div>

                    <div className="grid flex-1 gap-2 p-4">
                      {item.availability === 'unavailable' && !isNetErr ? (
                        <div className="grid gap-1">
                          <span className="inline-flex w-fit rounded-pill bg-warm-surface px-2.5 py-0.5 text-[11px] font-bold text-warm-ink">
                            Không còn công khai
                          </span>
                          <p className="text-sm font-bold text-ink">
                            Địa điểm này hiện không còn công khai. Bấm Chỉnh
                            sửa kèo để xóa hoặc thay thế.
                          </p>
                        </div>
                      ) : (
                        <>
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div className="grid gap-0.5">
                              {catalog && (
                                <span className="text-[11px] font-semibold text-primary">
                                  {formatKindLabel(catalog.kind)}
                                </span>
                              )}
                              <h3 className="text-base font-extrabold text-ink">
                                {catalog?.title ?? 'Đang kiểm tra thông tin…'}
                              </h3>
                            </div>
                            {catalog && (
                              <Link
                                to={`/kham-pha/${catalog.id}?fromOuting=${serverOuting.id}`}
                                className="text-xs font-bold text-primary hover:underline"
                              >
                                Chi tiết →
                              </Link>
                            )}
                          </div>

                          {catalog?.summary && (
                            <p className="line-clamp-2 text-xs leading-relaxed text-ink-secondary">
                              {catalog.summary}
                            </p>
                          )}

                          {catalog && (
                            <p className="text-[11px] font-medium text-ink-secondary">
                              {formatPriceLabel(catalog.price)} ·{' '}
                              {formatScheduleLabel(catalog.schedule)}
                            </p>
                          )}

                          {item.note && (
                            <p className="rounded-field border border-divider bg-surface px-3 py-2 text-xs text-ink">
                              <span className="font-bold text-ink-secondary">
                                Ghi chú riêng:{' '}
                              </span>
                              {item.note}
                            </p>
                          )}
                        </>
                      )}
                    </div>
                  </li>
                );
              })}
            </ol>
          )}
        </section>
      ) : (
        /* Outing Editor (Progressive Disclosure) */
        <section className="grid gap-4 rounded-card border border-divider bg-surface p-5 shadow-card">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-divider pb-3">
            <h2 className="section-title">Chỉnh sửa kèo</h2>
            {!dirty && (
              <button
                type="button"
                onClick={() => setEditing(false)}
                className="text-xs font-bold text-ink-secondary hover:text-ink"
              >
                Đóng chỉnh sửa
              </button>
            )}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <label className="grid gap-1 text-xs font-bold text-ink">
              <span>Tên kèo *</span>
              <input
                type="text"
                maxLength={120}
                disabled={saving}
                value={title}
                onChange={(e) => handleTitleChange(e.target.value)}
                className="min-h-10 rounded-field border border-control-border bg-surface px-3 text-sm font-medium text-ink disabled:bg-canvas"
              />
            </label>

            <label className="grid gap-1 text-xs font-bold text-ink">
              <span>Thời gian dự kiến (giờ Việt Nam)</span>
              <input
                type="datetime-local"
                disabled={saving}
                value={isoToVnDateTimeInput(proposedTime)}
                onChange={(e) =>
                  handleProposedTimeChange(vnDateTimeInputToIso(e.target.value))
                }
                className="min-h-10 rounded-field border border-control-border bg-surface px-3 text-xs font-medium text-ink disabled:bg-canvas"
              />
            </label>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <h3 className="text-sm font-extrabold text-ink">
              Các điểm trong kèo ({items.length}/5)
            </h3>
            {items.length < 5 && !saving && (
              <Link
                to={`/tim-kiem?targetOuting=${encodeURIComponent(serverOuting.id)}`}
                className="inline-flex items-center gap-1 text-xs font-bold text-primary hover:underline"
              >
                <CompassIcon size={15} aria-hidden="true" />
                <span>Tìm thêm địa điểm</span>
              </Link>
            )}
          </div>

          {items.length === 0 ? (
            <div className="rounded-field bg-canvas p-5 text-center text-xs text-ink-secondary">
              Kèo hiện chưa có lựa chọn nào (đang ở trạng thái Bản nháp).
            </div>
          ) : (
            <ul className="grid gap-3">
              {items.map((item, idx) => {
                const isNetErr = Boolean(unverifiedIds[item.catalogItemId]);
                return (
                  <OutingChoiceRow
                    key={item.catalogItemId}
                    outingId={serverOuting.id}
                    index={idx}
                    total={items.length}
                    item={{
                      catalogItemId: item.catalogItemId,
                      note: item.note,
                      availability: isNetErr ? 'unverified' : item.availability,
                      title:
                        item.catalog?.title ??
                        'Địa điểm/trải nghiệm không còn công khai',
                      summary: item.catalog?.summary ?? '',
                      kind: item.catalog?.kind ?? null,
                      imageUrl: item.catalog?.images[0]?.url ?? null,
                      priceLabel: item.catalog
                        ? formatPriceLabel(item.catalog.price)
                        : '',
                      scheduleLabel: item.catalog
                        ? formatScheduleLabel(item.catalog.schedule)
                        : '',
                    }}
                    disabled={saving}
                    onMove={handleMove}
                    onRemove={handleRemove}
                    onNoteChange={handleNoteChange}
                    onRetryVerify={
                      isNetErr
                        ? () => void handleRetryVerifyItem(item.catalogItemId)
                        : undefined
                    }
                  />
                );
              })}
            </ul>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-divider pt-4">
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                disabled={saving || !dirty}
                onClick={() => void handleSave()}
                className="action-button disabled:cursor-not-allowed disabled:opacity-50"
              >
                {saving ? 'Đang lưu…' : 'Lưu thay đổi'}
              </button>
              {dirty && (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => {
                    void hydrateAndRestoreDraft(serverOuting, true);
                    setEditing(false);
                  }}
                  className="min-h-11 rounded-field border border-control-border bg-surface px-4 text-xs font-bold text-ink"
                >
                  Hoàn tác
                </button>
              )}
            </div>

            <button
              type="button"
              disabled={saving || deleting}
              onClick={() => setConfirmDelete(true)}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-field bg-warm-surface px-3.5 text-xs font-bold text-warm-ink hover:opacity-90"
            >
              <TrashIcon size={15} aria-hidden="true" />
              <span>Xóa kèo</span>
            </button>
          </div>

          {confirmDelete && (
            <div
              role="alertdialog"
              aria-label="Xác nhận xóa kèo"
              className="grid gap-3 rounded-field border border-warm-ink/30 bg-warm-surface p-4 text-xs text-warm-ink"
            >
              <p className="font-bold">
                Bạn chắc chắn muốn xóa kèo "{serverOuting.title}"?
              </p>
              <p>
                Thao tác này sẽ xóa kèo khỏi danh sách của bạn và thu hồi ngay
                lập tức mọi link chia sẻ đang hoạt động.
              </p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={deleting}
                  onClick={() => void handleDelete()}
                  className="min-h-9 rounded-field bg-warm-ink px-4 font-bold text-on-primary"
                >
                  {deleting ? 'Đang xóa…' : 'Xác nhận xóa kèo'}
                </button>
                <button
                  type="button"
                  disabled={deleting}
                  onClick={() => setConfirmDelete(false)}
                  className="min-h-9 rounded-field bg-surface px-4 font-bold text-ink"
                >
                  Hủy
                </button>
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
