import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type FormEvent,
} from 'react';
import {
  ArrowClockwiseIcon,
  CheckIcon,
  ClockIcon,
  CopyIcon,
  DownloadSimpleIcon,
  LinkSimpleIcon,
  QrCodeIcon,
  ShareNetworkIcon,
  ShieldCheckIcon,
  TrashIcon,
  WarningCircleIcon,
  XIcon,
} from '@phosphor-icons/react';
import type {
  Outing,
  OutingInvitationResult,
  OutingShare,
  PublicOutingInvitation,
} from '@goease/contracts';
import { ApiRequestError } from '../../../shared/api/client';
import {
  ensureOutingInvitation,
  fetchOutingShareLinks,
  fetchPublicOutingInvitation,
  revokeOutingShareLink,
  updateOutingInvitationExpiry,
} from '../api/outings-api';
import { exportInvitationCardPng } from '../utils/invitation-card-export';
import {
  generateInvitationQrDataUrl,
  generateInvitationQrPngBlob,
} from '../../../shared/utils/qr-code';
import {
  formatOutingDateTimeVN,
  isoToVnDateTimeInput,
  vnDateTimeInputToIso,
} from '../utils/vn-datetime';
import { InvitationCard } from './invitation-card';

interface OutingSharePanelProps {
  open: boolean;
  onClose: () => void;
  outing: Outing;
  ownerId?: string | undefined;
  activeShare: OutingShare | null;
  onActiveShareChange: (share: OutingShare | null) => void;
  onReloadOuting: () => void;
  hasUnsavedChanges?: boolean;
  isEditing?: boolean;
  onSaveBeforeInvite?: () => Promise<boolean>;
  onReturnToEdit?: () => void;
  savingOuting?: boolean;
}

const statusLabels: Record<OutingShare['status'], string> = {
  active: 'Đang hoạt động',
  expired: 'Đã hết hạn',
  revoked: 'Đã thu hồi',
};

function mapInvitationError(err: unknown, fallback: string): string {
  if (err instanceof ApiRequestError) {
    switch (err.code) {
      case 'UNAUTHENTICATED':
        return 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.';
      case 'FORBIDDEN':
      case 'INVALID_ORIGIN':
        return 'Bạn không có quyền thực hiện thao tác này.';
      case 'NOT_FOUND':
        return 'Không tìm thấy lời mời hoặc kèo này.';
      case 'CONFLICT':
        return 'Kèo vừa được cập nhật. Hãy tải lại bản mới nhất trước khi tiếp tục.';
      case 'CATALOG_UNAVAILABLE':
        return 'Có địa điểm không còn công khai. Hãy chỉnh sửa kèo trước khi mời bạn.';
      case 'OUTING_INCOMPLETE':
        return 'Kèo cần ở trạng thái Sẵn sàng với 1–5 điểm công khai để bật lời mời.';
      case 'INVITATION_KEY_UNAVAILABLE':
        return 'Hệ thống tạm thời chưa sẵn sàng cấp link lời mời (503). Vui lòng thử lại sau.';
      case 'DATABASE_NOT_CONFIGURED':
      case 'DATABASE_UNAVAILABLE':
        return 'Dịch vụ dữ liệu tạm thời gián đoạn (503). Vui lòng thử lại sau.';
      case 'INTERNAL_ERROR':
        return fallback;
      default:
        return err.serverMessage ?? fallback;
    }
  }
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return 'Bạn đang ngoại tuyến. Vui lòng kiểm tra kết nối mạng và thử lại.';
  }
  return fallback;
}

function triggerBlobDownload(blob: Blob, filename: string) {
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
}

export function OutingSharePanel({
  open,
  onClose,
  outing,
  ownerId,
  activeShare,
  onActiveShareChange,
  onReloadOuting,
  hasUnsavedChanges = false,
  isEditing = false,
  onSaveBeforeInvite,
  onReturnToEdit,
  savingOuting = false,
}: OutingSharePanelProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  const [initialExpiresInput, setInitialExpiresInput] = useState('');
  const [ensuring, setEnsuring] = useState(false);
  const [ensureError, setEnsureError] = useState<string | null>(null);
  const [isVersionConflict, setIsVersionConflict] = useState(false);

  // Kept strictly in memory for the active session
  const [invitationResult, setInvitationResult] =
    useState<OutingInvitationResult | null>(null);
  const [publicPreview, setPublicPreview] =
    useState<PublicOutingInvitation | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);

  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [shareFeedback, setShareFeedback] = useState<{
    tone: 'success' | 'info' | 'error';
    message: string;
  } | null>(null);
  const [copied, setCopied] = useState(false);
  const [exportingPng, setExportingPng] = useState(false);
  const [sharingNative, setSharingNative] = useState(false);

  // Secondary options: expiry update & revoke
  const [editExpiresInput, setEditExpiresInput] = useState('');
  const [updatingExpiry, setUpdatingExpiry] = useState(false);
  const [revokingLive, setRevokingLive] = useState(false);
  const [optionFeedback, setOptionFeedback] = useState<{
    tone: 'success' | 'error';
    message: string;
  } | null>(null);

  // Advanced options: legacy snapshot list
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [legacyShares, setLegacyShares] = useState<OutingShare[]>([]);
  const [legacyPage, setLegacyPage] = useState(1);
  const [legacyHasNext, setLegacyHasNext] = useState(false);
  const [legacyLoading, setLegacyLoading] = useState(false);
  const [legacyError, setLegacyError] = useState<string | null>(null);
  const [revokingLegacyId, setRevokingLegacyId] = useState<string | null>(null);

  const requestGenRef = useRef(0);
  const legacyGenRef = useRef(0);
  const invitationResultRef = useRef(invitationResult);
  invitationResultRef.current = invitationResult;

  const hasUnavailableItem = outing.items.some(
    (item) => item.availability === 'unavailable' || !item.catalog,
  );
  const canInvite =
    outing.status === 'ready' &&
    outing.items.length >= 1 &&
    !hasUnavailableItem &&
    !hasUnsavedChanges;

  const inviteUrl = invitationResult
    ? new URL(invitationResult.sharePath, window.location.origin).toString()
    : null;

  // Reset in-memory invitation state when outing or owner changes
  useEffect(() => {
    requestGenRef.current += 1;
    legacyGenRef.current += 1;
    setInvitationResult(null);
    setPublicPreview(null);
    setQrDataUrl(null);
    setEnsureError(null);
    setIsVersionConflict(false);
    setPreviewError(null);
    setShareFeedback(null);
    setOptionFeedback(null);
    setLegacyShares([]);
    setLegacyPage(1);
    setAdvancedOpen(false);
  }, [outing.id, ownerId]);

  // Clear in-memory token if activeShare was revoked/nullified externally
  useEffect(() => {
    if (!activeShare) {
      setInvitationResult(null);
      setPublicPreview(null);
      setQrDataUrl(null);
    } else {
      setEditExpiresInput(isoToVnDateTimeInput(activeShare.expiresAt));
    }
  }, [activeShare]);

  // Modal dialog open/close + focus restoration
  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open) {
      previousFocusRef.current =
        document.activeElement instanceof HTMLElement
          ? document.activeElement
          : null;
      if (!dialog.open) {
        dialog.showModal();
      }
    } else if (dialog.open) {
      dialog.close();
      previousFocusRef.current?.focus();
    }
  }, [open]);

  const loadPublicPreviewAndQr = useCallback(
    async (result: OutingInvitationResult, gen: number, signal?: AbortSignal) => {
      const url = new URL(result.sharePath, window.location.origin).toString();
      setPreviewLoading(true);
      setPreviewError(null);
      try {
        const [preview, qrUrl] = await Promise.all([
          fetchPublicOutingInvitation(
            result.token,
            signal ?? new AbortController().signal,
          ),
          generateInvitationQrDataUrl(url, 220),
        ]);
        if (signal?.aborted || gen !== requestGenRef.current) return;
        setPublicPreview(preview);
        setQrDataUrl(qrUrl);
      } catch (err: unknown) {
        if (signal?.aborted || gen !== requestGenRef.current) return;
        setPreviewError(
          mapInvitationError(
            err,
            'Không thể tải bản xem trước thiệp mời. Vui lòng thử lại.',
          ),
        );
      } finally {
        if (!signal?.aborted && gen === requestGenRef.current) {
          setPreviewLoading(false);
        }
      }
    },
    [],
  );

  const handleEnsureInvitation = useCallback(
    async (customExpiresAt?: string, signal?: AbortSignal) => {
      const gen = ++requestGenRef.current;
      setEnsuring(true);
      setEnsureError(null);
      setIsVersionConflict(false);
      setShareFeedback(null);

      try {
        const payload = customExpiresAt
          ? { version: outing.version, expiresAt: customExpiresAt }
          : { version: outing.version };
        const result = await ensureOutingInvitation(outing.id, payload, signal);
        if (signal?.aborted || gen !== requestGenRef.current) return;
        setInvitationResult(result);
        onActiveShareChange(result.share);
        await loadPublicPreviewAndQr(result, gen, signal);
      } catch (err: unknown) {
        if (signal?.aborted || gen !== requestGenRef.current) return;
        setIsVersionConflict(
          err instanceof ApiRequestError && err.code === 'CONFLICT',
        );
        setEnsureError(
          mapInvitationError(
            err,
            'Không thể bật lời mời lúc này. Vui lòng thử lại.',
          ),
        );
      } finally {
        if (!signal?.aborted && gen === requestGenRef.current) {
          setEnsuring(false);
        }
      }
    },
    [outing.id, outing.version, onActiveShareChange, loadPublicPreviewAndQr],
  );

  const activeShareId = activeShare?.id ?? null;

  // When dialog opens and an activeShare ALREADY exists, recover the URL & preview
  // (Never auto-creates when activeShare is null!)
  useEffect(() => {
    if (!open || !canInvite || !activeShareId || invitationResultRef.current) {
      return;
    }
    const controller = new AbortController();
    void handleEnsureInvitation(undefined, controller.signal);
    return () => controller.abort();
  }, [open, canInvite, activeShareId, handleEnsureInvitation]);

  const loadLegacyShares = useCallback(
    async (targetPage = legacyPage, signal?: AbortSignal) => {
      const gen = ++legacyGenRef.current;
      const ctrl = signal ?? new AbortController().signal;
      setLegacyLoading(true);
      setLegacyError(null);
      try {
        const data = await fetchOutingShareLinks(
          outing.id,
          { page: String(targetPage), pageSize: '8' },
          ctrl,
        );
        if (!ctrl.aborted && gen === legacyGenRef.current) {
          setLegacyShares(data.items);
          setLegacyHasNext(data.hasNextPage);
          setLegacyPage(targetPage);
        }
      } catch (err: unknown) {
        if (!ctrl.aborted && gen === legacyGenRef.current) {
          setLegacyError(
            mapInvitationError(err, 'Không thể tải danh sách link cũ.'),
          );
        }
      } finally {
        if (!ctrl.aborted && gen === legacyGenRef.current) {
          setLegacyLoading(false);
        }
      }
    },
    [outing.id, legacyPage],
  );

  useEffect(() => {
    if (!open || !advancedOpen) return;
    const controller = new AbortController();
    void loadLegacyShares(1, controller.signal);
    return () => controller.abort();
  }, [open, advancedOpen, loadLegacyShares]);

  async function handleEnableSubmit(event: FormEvent) {
    event.preventDefault();
    if (ensuring) return;

    let expiresAtIso: string | undefined;
    if (initialExpiresInput.trim()) {
      const parsed = vnDateTimeInputToIso(initialExpiresInput);
      if (!parsed || Date.parse(parsed) <= Date.now()) {
        setEnsureError('Thời điểm hết hạn phải hợp lệ và nằm trong tương lai.');
        return;
      }
      expiresAtIso = parsed;
    }
    await handleEnsureInvitation(expiresAtIso);
  }

  async function handleCopyLink() {
    if (!inviteUrl) return;
    setShareFeedback(null);
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setCopied(true);
      setShareFeedback({
        tone: 'success',
        message: 'Đã sao chép link lời mời.',
      });
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      setShareFeedback({
        tone: 'error',
        message:
          'Trình duyệt không cho phép tự sao chép. Hãy chọn và sao chép link thủ công bên dưới.',
      });
    }
  }

  async function handleDownloadPng() {
    if (!publicPreview || exportingPng) return;
    setExportingPng(true);
    setShareFeedback(null);
    try {
      const blob = await exportInvitationCardPng(publicPreview);
      triggerBlobDownload(blob, 'goease-loi-moi.png');
      setShareFeedback({
        tone: 'success',
        message: 'Đã tải thiệp mời PNG về máy.',
      });
    } catch {
      setShareFeedback({
        tone: 'error',
        message: 'Không thể xuất ảnh thiệp PNG lúc này. Vui lòng thử lại.',
      });
    } finally {
      setExportingPng(false);
    }
  }

  async function handleDownloadQr() {
    if (!inviteUrl) return;
    setShareFeedback(null);
    try {
      const blob = await generateInvitationQrPngBlob(inviteUrl);
      triggerBlobDownload(blob, 'goease-ma-qr.png');
      setShareFeedback({
        tone: 'success',
        message: 'Đã tải mã QR PNG về máy.',
      });
    } catch {
      setShareFeedback({
        tone: 'error',
        message: 'Không thể tải mã QR lúc này.',
      });
    }
  }

  async function handleNativeShare() {
    if (!inviteUrl || !publicPreview || typeof navigator.share !== 'function') {
      return;
    }
    setSharingNative(true);
    setShareFeedback(null);
    try {
      const pngBlob = await exportInvitationCardPng(publicPreview);
      const file = new File([pngBlob], 'goease-loi-moi.png', {
        type: 'image/png',
      });
      const canShareFile =
        typeof navigator.canShare === 'function' &&
        navigator.canShare({ files: [file] });

      await navigator.share(
        canShareFile
          ? {
              title: publicPreview.title,
              text: `Đi chơi cùng mình nhé: ${publicPreview.title}`,
              url: inviteUrl,
              files: [file],
            }
          : {
              title: publicPreview.title,
              text: `Đi chơi cùng mình nhé: ${publicPreview.title}`,
              url: inviteUrl,
            },
      );
      setShareFeedback({
        tone: 'success',
        message: 'Đã chia sẻ lời mời qua hệ thống.',
      });
    } catch (err: unknown) {
      if (err instanceof Error && err.name === 'AbortError') {
        setShareFeedback({
          tone: 'info',
          message: 'Đã hủy chia sẻ qua hệ thống.',
        });
        return;
      }
      setShareFeedback({
        tone: 'error',
        message:
          'Thiết bị chưa hỗ trợ chia sẻ qua hệ thống. Bạn có thể sao chép link hoặc tải thiệp PNG.',
      });
    } finally {
      setSharingNative(false);
    }
  }

  async function handleUpdateExpiry(event: FormEvent) {
    event.preventDefault();
    if (!activeShare || updatingExpiry) return;
    const parsed = vnDateTimeInputToIso(editExpiresInput);
    if (!parsed || Date.parse(parsed) <= Date.now()) {
      setOptionFeedback({
        tone: 'error',
        message: 'Thời điểm hết hạn phải hợp lệ và nằm trong tương lai.',
      });
      return;
    }

    setUpdatingExpiry(true);
    setOptionFeedback(null);
    try {
      const updated = await updateOutingInvitationExpiry(
        outing.id,
        activeShare.id,
        parsed,
      );
      onActiveShareChange(updated);
      setOptionFeedback({
        tone: 'success',
        message: 'Đã cập nhật thời hạn lời mời (link giữ nguyên).',
      });
      if (invitationResult) {
        void loadPublicPreviewAndQr(invitationResult, requestGenRef.current);
      }
    } catch (err: unknown) {
      setOptionFeedback({
        tone: 'error',
        message: mapInvitationError(
          err,
          'Không thể cập nhật thời hạn lời mời.',
        ),
      });
    } finally {
      setUpdatingExpiry(false);
    }
  }

  async function handleRevokeLive() {
    if (!activeShare || revokingLive) return;
    setRevokingLive(true);
    setOptionFeedback(null);
    try {
      await revokeOutingShareLink(outing.id, activeShare.id);
      requestGenRef.current += 1;
      setInvitationResult(null);
      setPublicPreview(null);
      setQrDataUrl(null);
      onActiveShareChange(null);
      setOptionFeedback({
        tone: 'success',
        message: 'Đã thu hồi lời mời. Link cũ không còn hiệu lực.',
      });
    } catch (err: unknown) {
      setOptionFeedback({
        tone: 'error',
        message: mapInvitationError(err, 'Không thể thu hồi lời mời lúc này.'),
      });
    } finally {
      setRevokingLive(false);
    }
  }

  async function handleRevokeLegacy(shareId: string) {
    setRevokingLegacyId(shareId);
    setLegacyError(null);
    try {
      await revokeOutingShareLink(outing.id, shareId);
      if (activeShare?.id === shareId) {
        onActiveShareChange(null);
      }
      await loadLegacyShares(legacyPage);
    } catch (err: unknown) {
      setLegacyError(
        mapInvitationError(err, 'Không thể thu hồi link này. Vui lòng thử lại.'),
      );
    } finally {
      setRevokingLegacyId(null);
    }
  }

  const supportsNativeShare =
    typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="invite-dialog-title"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      className="fixed inset-0 m-auto max-h-[92dvh] w-[calc(100%-1.5rem)] max-w-4xl overflow-y-auto rounded-hero border border-divider bg-surface p-0 text-ink shadow-card backdrop:bg-hero-surface/65 motion-reduce:transition-none"
    >
      {/* Dialog Header */}
      <div className="sticky top-0 z-20 flex items-center justify-between gap-3 border-b border-divider bg-surface px-5 py-4">
        <div className="flex items-center gap-2.5">
          <span className="icon-tile" aria-hidden="true">
            <ShareNetworkIcon size={18} />
          </span>
          <div>
            <h2 id="invite-dialog-title" className="section-title">
              Rủ bạn đi chơi
            </h2>
            <p className="text-xs text-ink-secondary">
              {activeShare
                ? 'Lời mời đang bật · Cập nhật theo bản lưu mới nhất'
                : 'Lời mời đang tắt · Chỉ chia sẻ khi bạn bật'}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label="Đóng hộp thoại rủ bạn đi chơi"
          className="grid size-10 place-items-center rounded-field border border-divider bg-canvas text-ink hover:bg-switch-track"
        >
          <XIcon size={18} aria-hidden="true" />
        </button>
      </div>

      {/* Dialog Body */}
      <div className="grid gap-5 p-5">
        {hasUnsavedChanges || isEditing ? (
          <div className="grid gap-3 rounded-card border border-divider bg-canvas p-5">
            <div className="flex items-start gap-2.5 text-warm-ink">
              <WarningCircleIcon
                size={20}
                className="mt-0.5 shrink-0"
                aria-hidden="true"
              />
              <div className="grid gap-1">
                <p className="text-sm font-bold text-ink">
                  Bạn đang có chỉnh sửa chưa lưu
                </p>
                <p className="text-xs leading-relaxed text-ink-secondary">
                  Lời mời chỉ chia sẻ dữ liệu đã lưu trên máy chủ để bạn bè
                  không thấy nháp dở dang. Hãy lưu thay đổi trước hoặc quay lại
                  chỉnh sửa.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2.5 pt-1">
              {hasUnsavedChanges && onSaveBeforeInvite && (
                <button
                  type="button"
                  disabled={savingOuting}
                  onClick={async () => {
                    const saved = await onSaveBeforeInvite();
                    if (!saved) return;
                  }}
                  className="action-button disabled:opacity-50"
                >
                  {savingOuting ? 'Đang lưu…' : 'Lưu thay đổi'}
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onReturnToEdit?.();
                }}
                className="min-h-11 rounded-field border border-control-border bg-surface px-4 text-xs font-bold text-ink"
              >
                Quay lại chỉnh sửa
              </button>
            </div>
          </div>
        ) : !canInvite ? (
          <div className="grid gap-3 rounded-card border border-divider bg-canvas p-5">
            <p className="text-sm font-bold text-ink">
              {hasUnavailableItem
                ? 'Kèo đang có điểm không còn công khai'
                : 'Kèo chưa sẵn sàng để rủ bạn'}
            </p>
            <p className="text-xs leading-relaxed text-ink-secondary">
              {hasUnavailableItem
                ? 'Vui lòng quay lại chỉnh sửa để xóa hoặc thay thế địa điểm không còn công khai trước khi bật lời mời.'
                : 'Kèo cần ở trạng thái Sẵn sàng với 1–5 điểm công khai để bật lời mời.'}
            </p>
            <div>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onReturnToEdit?.();
                }}
                className="action-button"
              >
                Quay lại chỉnh sửa kèo
              </button>
            </div>
          </div>
        ) : !activeShare ? (
          /* Opt-in Gate: Explain clearly before enabling */
          <form
            onSubmit={handleEnableSubmit}
            className="grid gap-4 rounded-card border border-divider bg-canvas p-5"
          >
            <div className="flex items-start gap-3">
              <ShieldCheckIcon
                size={22}
                className="mt-0.5 shrink-0 text-primary"
                aria-hidden="true"
              />
              <div className="grid gap-1.5">
                <h3 className="text-base font-extrabold text-ink">
                  Người nhận sẽ thấy kế hoạch mới nhất đã lưu
                </h3>
                <p className="text-xs leading-relaxed text-ink-secondary">
                  Khi bật lời mời, bất kỳ ai có link đều xem được tên kèo, thời
                  gian dự kiến và danh sách địa điểm ở chế độ chỉ đọc. Khi bạn
                  sửa và lưu kèo sau này, lời mời sẽ tự cập nhật theo bản mới
                  nhất. Ghi chú riêng tư và tài khoản của bạn không bao giờ hiển
                  thị.
                </p>
              </div>
            </div>

            {ensureError && (
              <div
                role="alert"
                className="flex flex-wrap items-center justify-between gap-2 rounded-field bg-warm-surface px-3.5 py-2.5 text-xs font-semibold text-warm-ink"
              >
                <span>{ensureError}</span>
                {isVersionConflict && (
                  <button
                    type="button"
                    onClick={onReloadOuting}
                    className="inline-flex items-center gap-1 rounded-field bg-surface px-3 py-1 font-bold text-warm-ink shadow-card"
                  >
                    <ArrowClockwiseIcon size={14} aria-hidden="true" />
                    <span>Tải lại kèo</span>
                  </button>
                )}
              </div>
            )}

            <details className="rounded-field border border-divider bg-surface px-3.5 py-2.5 text-xs">
              <summary className="cursor-pointer font-bold text-ink-secondary hover:text-ink">
                Tùy chọn thời hạn (mặc định 7 ngày)
              </summary>
              <label className="mt-3 grid gap-1 font-bold text-ink">
                <span>Hết hạn vào (giờ Việt Nam, bỏ trống = 7 ngày)</span>
                <input
                  type="datetime-local"
                  disabled={ensuring}
                  value={initialExpiresInput}
                  onChange={(e) => setInitialExpiresInput(e.target.value)}
                  className="min-h-10 max-w-xs rounded-field border border-control-border bg-surface px-3 text-xs text-ink"
                />
              </label>
            </details>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="submit"
                disabled={ensuring}
                className="action-button disabled:opacity-50"
              >
                {ensuring
                  ? 'Đang tạo lời mời…'
                  : 'Bật lời mời & xem thiệp'}
              </button>
            </div>
          </form>
        ) : (
          /* Active Invitation: Preview + Share + Secondary Options */
          <div className="grid gap-5">
            {ensureError && (
              <div
                role="alert"
                className="flex flex-wrap items-center justify-between gap-3 rounded-field bg-warm-surface px-4 py-3 text-xs font-semibold text-warm-ink"
              >
                <span>{ensureError}</span>
                <div className="flex gap-2">
                  {isVersionConflict ? (
                    <button
                      type="button"
                      onClick={onReloadOuting}
                      className="inline-flex items-center gap-1 rounded-field bg-surface px-3 py-1.5 font-bold text-warm-ink shadow-card"
                    >
                      <ArrowClockwiseIcon size={14} aria-hidden="true" />
                      <span>Tải lại kèo</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void handleEnsureInvitation()}
                      className="inline-flex items-center gap-1 rounded-field bg-surface px-3 py-1.5 font-bold text-warm-ink shadow-card"
                    >
                      <ArrowClockwiseIcon size={14} aria-hidden="true" />
                      <span>Thử lại</span>
                    </button>
                  )}
                </div>
              </div>
            )}

            {ensuring || previewLoading ? (
              <div className="grid gap-4 md:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
                <div className="h-80 animate-pulse rounded-hero bg-canvas motion-reduce:animate-none" />
                <div className="h-64 animate-pulse rounded-card bg-canvas motion-reduce:animate-none" />
              </div>
            ) : previewError ? (
              <div
                role="alert"
                className="flex flex-wrap items-center justify-between gap-3 rounded-card bg-warm-surface p-4 text-xs font-semibold text-warm-ink"
              >
                <span>{previewError}</span>
                {invitationResult && (
                  <button
                    type="button"
                    onClick={() =>
                      void loadPublicPreviewAndQr(
                        invitationResult,
                        requestGenRef.current,
                      )
                    }
                    className="inline-flex items-center gap-1 rounded-field bg-surface px-3 py-1.5 font-bold text-warm-ink shadow-card"
                  >
                    <ArrowClockwiseIcon size={14} aria-hidden="true" />
                    <span>Tải lại thiệp</span>
                  </button>
                )}
              </div>
            ) : (
              publicPreview &&
              inviteUrl && (
                <div className="grid items-start gap-5 md:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
                  {/* Shared Invitation Card Preview */}
                  <div className="grid gap-2">
                    <InvitationCard invitation={publicPreview} />
                    <p className="text-[11px] leading-relaxed text-ink-secondary">
                      Thiệp PNG giữ hình ảnh tại thời điểm tải; link lời mời sẽ
                      tự cập nhật khi bạn lưu thay đổi kèo.
                    </p>
                  </div>

                  {/* Share Actions + QR */}
                  <div className="grid gap-4 rounded-card border border-divider bg-canvas p-4">
                    <div className="grid gap-2.5">
                      {supportsNativeShare && (
                        <button
                          type="button"
                          disabled={sharingNative}
                          onClick={() => void handleNativeShare()}
                          className="action-button w-full justify-center disabled:opacity-50"
                        >
                          <ShareNetworkIcon size={17} aria-hidden="true" />
                          <span>
                            {sharingNative
                              ? 'Đang chuẩn bị chia sẻ…'
                              : 'Chia sẻ qua hệ thống'}
                          </span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => void handleCopyLink()}
                        className={
                          supportsNativeShare
                            ? 'inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-field border border-control-border bg-surface px-4 text-xs font-bold text-ink hover:bg-selection-soft'
                            : 'action-button w-full justify-center'
                        }
                      >
                        {copied ? (
                          <CheckIcon size={16} aria-hidden="true" />
                        ) : (
                          <CopyIcon size={16} aria-hidden="true" />
                        )}
                        <span>{copied ? 'Đã sao chép link' : 'Sao chép link'}</span>
                      </button>

                      <button
                        type="button"
                        disabled={exportingPng}
                        onClick={() => void handleDownloadPng()}
                        className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-field border border-control-border bg-surface px-4 text-xs font-bold text-ink hover:bg-selection-soft disabled:opacity-50"
                      >
                        <DownloadSimpleIcon size={16} aria-hidden="true" />
                        <span>
                          {exportingPng ? 'Đang xuất PNG…' : 'Tải thiệp PNG'}
                        </span>
                      </button>
                    </div>

                    {shareFeedback && (
                      <div
                        role="status"
                        className={`rounded-field px-3 py-2 text-xs font-semibold ${
                          shareFeedback.tone === 'error'
                            ? 'bg-warm-surface text-warm-ink'
                            : shareFeedback.tone === 'success'
                              ? 'bg-selection-soft text-primary'
                              : 'bg-surface text-ink-secondary'
                        }`}
                      >
                        {shareFeedback.message}
                      </div>
                    )}

                    {/* Selectable URL for manual copy */}
                    <div className="grid gap-1">
                      <label
                        htmlFor="invite-url-readonly"
                        className="text-[11px] font-bold text-ink-secondary"
                      >
                        Link lời mời
                      </label>
                      <input
                        id="invite-url-readonly"
                        type="text"
                        readOnly
                        value={inviteUrl}
                        onFocus={(e) => e.currentTarget.select()}
                        className="min-h-9 w-full rounded-field border border-divider bg-surface px-3 text-xs text-ink"
                      />
                    </div>

                    {/* Client-side QR Code */}
                    {qrDataUrl && (
                      <div className="flex items-center gap-3.5 rounded-field border border-divider bg-surface p-3">
                        <img
                          src={qrDataUrl}
                          width="96"
                          height="96"
                          alt="Mã QR lời mời GoEase"
                          className="size-24 shrink-0 rounded-field border border-divider bg-surface"
                        />
                        <div className="grid gap-1.5">
                          <div className="flex items-center gap-1.5 text-xs font-bold text-ink">
                            <QrCodeIcon size={15} aria-hidden="true" />
                            <span>Quét mã QR để mở lời mời</span>
                          </div>
                          <p className="text-[11px] text-ink-secondary">
                            Tạo trực tiếp trên thiết bị của bạn.
                          </p>
                          <button
                            type="button"
                            onClick={() => void handleDownloadQr()}
                            className="inline-flex w-fit items-center gap-1.5 rounded-field border border-control-border bg-canvas px-3 py-1.5 text-[11px] font-bold text-ink hover:bg-selection-soft"
                          >
                            <DownloadSimpleIcon size={13} aria-hidden="true" />
                            <span>Tải mã QR</span>
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )
            )}

            {/* Secondary Options: Status, Expiry, Revoke */}
            <details className="rounded-card border border-divider bg-canvas p-4">
              <summary className="cursor-pointer text-xs font-bold text-ink">
                Tùy chọn lời mời (trạng thái, đổi hạn, thu hồi)
              </summary>
              <div className="mt-4 grid gap-4">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-secondary">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-primary">
                    <LinkSimpleIcon size={14} aria-hidden="true" />
                    <span>Trạng thái: {statusLabels[activeShare.status]}</span>
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <ClockIcon size={14} aria-hidden="true" />
                    <span>
                      Hết hạn: {formatOutingDateTimeVN(activeShare.expiresAt)}
                    </span>
                  </span>
                </div>

                {optionFeedback && (
                  <div
                    role="status"
                    className={`rounded-field px-3 py-2 text-xs font-semibold ${
                      optionFeedback.tone === 'error'
                        ? 'bg-warm-surface text-warm-ink'
                        : 'bg-selection-soft text-primary'
                    }`}
                  >
                    {optionFeedback.message}
                  </div>
                )}

                <form
                  onSubmit={handleUpdateExpiry}
                  className="flex flex-wrap items-end gap-2.5"
                >
                  <label className="grid gap-1 text-xs font-bold text-ink">
                    <span>Đổi thời điểm hết hạn (giờ Việt Nam)</span>
                    <input
                      type="datetime-local"
                      required
                      disabled={updatingExpiry}
                      value={editExpiresInput}
                      onChange={(e) => setEditExpiresInput(e.target.value)}
                      className="min-h-10 rounded-field border border-control-border bg-surface px-3 text-xs text-ink"
                    />
                  </label>
                  <button
                    type="submit"
                    disabled={updatingExpiry}
                    className="min-h-10 rounded-field border border-control-border bg-surface px-4 text-xs font-bold text-ink hover:bg-selection-soft disabled:opacity-50"
                  >
                    {updatingExpiry ? 'Đang cập nhật…' : 'Cập nhật hạn'}
                  </button>
                </form>

                <div className="border-t border-divider pt-3">
                  <button
                    type="button"
                    disabled={revokingLive}
                    onClick={() => void handleRevokeLive()}
                    className="inline-flex min-h-10 items-center gap-1.5 rounded-field bg-warm-surface px-4 text-xs font-bold text-warm-ink hover:opacity-90 disabled:opacity-50"
                  >
                    <TrashIcon size={15} aria-hidden="true" />
                    <span>
                      {revokingLive ? 'Đang thu hồi…' : 'Thu hồi lời mời'}
                    </span>
                  </button>
                </div>
              </div>
            </details>
          </div>
        )}

        {/* Advanced Options: Legacy Snapshot Links */}
        <details
          open={advancedOpen}
          onToggle={(e) => setAdvancedOpen(e.currentTarget.open)}
          className="rounded-card border border-divider bg-surface p-4"
        >
          <summary className="cursor-pointer text-xs font-bold text-ink-secondary hover:text-ink">
            Tùy chọn nâng cao · Quản lý link snapshot cũ
          </summary>
          <div className="mt-3 grid gap-3">
            {legacyError && (
              <div
                role="alert"
                className="rounded-field bg-warm-surface px-3 py-2 text-xs font-semibold text-warm-ink"
              >
                {legacyError}
              </div>
            )}

            {legacyLoading ? (
              <p className="text-xs text-ink-secondary">Đang tải danh sách…</p>
            ) : legacyShares.length === 0 ? (
              <p className="text-xs text-ink-secondary">
                Chưa có lịch sử link chia sẻ cũ nào.
              </p>
            ) : (
              <ul className="grid gap-2">
                {legacyShares.map((share) => (
                  <li
                    key={share.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-field border border-divider bg-canvas px-3 py-2.5 text-xs"
                  >
                    <div className="grid gap-0.5">
                      <div className="flex items-center gap-2">
                        <span
                          className={`rounded-pill px-2 py-0.5 text-[11px] font-bold ${
                            share.status === 'active'
                              ? 'bg-selection-soft text-primary'
                              : 'bg-switch-track text-ink-secondary'
                          }`}
                        >
                          {statusLabels[share.status]}
                        </span>
                        <span className="font-semibold text-ink">
                          Phiên bản #{share.outingVersion}
                        </span>
                      </div>
                      <span className="text-[11px] text-ink-secondary">
                        Hạn: {formatOutingDateTimeVN(share.expiresAt)}
                      </span>
                    </div>

                    {share.status === 'active' && (
                      <button
                        type="button"
                        disabled={revokingLegacyId === share.id}
                        onClick={() => void handleRevokeLegacy(share.id)}
                        className="inline-flex min-h-8 items-center gap-1 rounded-field bg-warm-surface px-3 text-[11px] font-bold text-warm-ink disabled:opacity-50"
                      >
                        <TrashIcon size={13} aria-hidden="true" />
                        <span>
                          {revokingLegacyId === share.id
                            ? 'Đang thu hồi…'
                            : 'Thu hồi'}
                        </span>
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}

            {(legacyPage > 1 || legacyHasNext) && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={legacyPage <= 1 || legacyLoading}
                  onClick={() => void loadLegacyShares(legacyPage - 1)}
                  className="rounded-field border border-divider bg-canvas px-3 py-1 text-xs font-bold text-ink disabled:opacity-40"
                >
                  Trang trước
                </button>
                <span className="text-xs text-ink-secondary">
                  Trang {legacyPage}
                </span>
                <button
                  type="button"
                  disabled={!legacyHasNext || legacyLoading}
                  onClick={() => void loadLegacyShares(legacyPage + 1)}
                  className="rounded-field border border-divider bg-canvas px-3 py-1 text-xs font-bold text-ink disabled:opacity-40"
                >
                  Trang sau
                </button>
              </div>
            )}
          </div>
        </details>
      </div>
    </dialog>
  );
}
