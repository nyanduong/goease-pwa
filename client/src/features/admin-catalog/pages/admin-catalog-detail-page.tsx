import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router';
import {
  ArrowClockwiseIcon,
  ArrowLeftIcon,
  CheckCircleIcon,
  EyeIcon,
  EyeSlashIcon,
  PencilSimpleIcon,
  WarningCircleIcon,
} from '@phosphor-icons/react';
import type { AdminCatalogItem, SourceEvidenceWrite } from '@goease/contracts';
import { ApiRequestError } from '../../../shared/api/client';
import { useDiscoveryMetadata } from '../../discover/hooks/use-discovery-metadata';
import {
  formatDateTimeVN,
  formatKindLabel,
  formatPriceLabel,
  formatScheduleLabel,
} from '../../discover/utils/format-discovery';
import {
  addAdminCatalogSource,
  fetchAdminCatalogItem,
  runAdminCatalogAction,
  updateAdminCatalogSource,
} from '../api/admin-catalog-api';
import { CatalogAuditPanel } from '../components/catalog-audit-panel';
import { SourceEvidencePanel } from '../components/source-evidence-panel';
import {
  evaluateWorkflowReadiness,
  formatPublicationLabel,
  formatVerificationLabel,
  isTestFixtureTitle,
} from '../utils/admin-labels';

export function AdminCatalogDetailPage() {
  const { id } = useParams<{ id: string }>();
  const location = useLocation();
  const metadata = useDiscoveryMetadata();

  const [item, setItem] = useState<AdminCatalogItem | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [busy, setBusy] = useState(false);
  const [pendingAction, setPendingAction] = useState<
    'verify' | 'publish' | 'unpublish' | null
  >(null);
  const [actionReason, setActionReason] = useState('');
  const [auditRefresh, setAuditRefresh] = useState(0);
  const [feedback, setFeedback] = useState<{
    tone: 'success' | 'error' | 'conflict';
    message: string;
  } | null>(() => {
    const initialBanner = (location.state as { banner?: string } | null)
      ?.banner;
    return initialBanner ? { tone: 'success', message: initialBanner } : null;
  });

  const loadItem = useCallback(async () => {
    if (!id) return;
    const controller = new AbortController();
    setLoading(true);
    setLoadError(null);
    try {
      const data = await fetchAdminCatalogItem(id, controller.signal);
      setItem(data);
    } catch (err: unknown) {
      if (err instanceof ApiRequestError && err.status === 404) {
        setLoadError('Không tìm thấy nội dung này.');
      } else {
        setLoadError('Không thể tải chi tiết nội dung. Vui lòng thử lại.');
      }
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void loadItem();
  }, [loadItem]);

  const areaNames = useMemo(() => {
    const map = new Map<string, string>();
    for (const a of metadata.data?.areas ?? []) map.set(a.code, a.name);
    return map;
  }, [metadata.data]);

  const categoryNames = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of metadata.data?.categories ?? []) map.set(c.code, c.name);
    return map;
  }, [metadata.data]);

  function handleMutationError(err: unknown) {
    if (err instanceof ApiRequestError) {
      if (err.status === 409 || err.code === 'CONFLICT') {
        setFeedback({
          tone: 'conflict',
          message:
            'Nội dung vừa được cập nhật ở nơi khác. Hãy tải lại bản mới nhất trước khi tiếp tục.',
        });
        return;
      }
      setFeedback({
        tone: 'error',
        message:
          err.serverMessage ?? 'Thao tác chưa hoàn tất. Vui lòng thử lại.',
      });
      return;
    }
    setFeedback({
      tone: 'error',
      message: 'Không thể kết nối máy chủ. Vui lòng thử lại.',
    });
  }

  async function handleAddSource(payload: SourceEvidenceWrite) {
    if (!item) return;
    setBusy(true);
    setFeedback(null);
    try {
      const updated = await addAdminCatalogSource(item.id, payload);
      setItem(updated);
      setAuditRefresh((n) => n + 1);
      setFeedback({
        tone: 'success',
        message: 'Đã lưu nguồn xác minh mới.',
      });
    } catch (err) {
      handleMutationError(err);
      throw err;
    } finally {
      setBusy(false);
    }
  }

  async function handleUpdateSource(
    sourceId: string,
    payload: SourceEvidenceWrite,
  ) {
    if (!item) return;
    setBusy(true);
    setFeedback(null);
    try {
      const updated = await updateAdminCatalogSource(
        item.id,
        sourceId,
        payload,
      );
      setItem(updated);
      setAuditRefresh((n) => n + 1);
      setFeedback({
        tone: 'success',
        message: 'Đã cập nhật đánh giá nguồn xác minh.',
      });
    } catch (err) {
      handleMutationError(err);
      throw err;
    } finally {
      setBusy(false);
    }
  }

  async function confirmWorkflowAction() {
    if (!item || !pendingAction) return;
    if (actionReason.trim().length < 10) {
      setFeedback({
        tone: 'error',
        message: 'Vui lòng nhập lý do tối thiểu 10 ký tự để lưu lịch sử.',
      });
      return;
    }
    setBusy(true);
    setFeedback(null);
    try {
      const updated = await runAdminCatalogAction(item.id, pendingAction, {
        version: item.version,
        reason: actionReason.trim(),
      });
      setItem(updated);
      setPendingAction(null);
      setActionReason('');
      setAuditRefresh((n) => n + 1);
      setFeedback({
        tone: 'success',
        message:
          pendingAction === 'verify'
            ? 'Đã xác minh nội dung thành công.'
            : pendingAction === 'publish'
              ? 'Đã xuất bản nội dung ra trang Khám phá.'
              : 'Đã ngừng xuất bản và đưa nội dung về Bản nháp.',
      });
    } catch (err) {
      handleMutationError(err);
    } finally {
      setBusy(false);
    }
  }

  if (loading) {
    return (
      <div className="rounded-card border border-divider bg-surface p-6 text-xs text-ink-secondary">
        Đang tải chi tiết nội dung…
      </div>
    );
  }

  if (loadError || !item) {
    return (
      <div className="grid gap-4 rounded-card border border-divider bg-surface p-6 shadow-card">
        <p className="text-sm font-semibold text-warm-ink">
          {loadError ?? 'Không tìm thấy nội dung.'}
        </p>
        <div className="flex gap-3">
          <button
            type="button"
            onClick={() => void loadItem()}
            className="action-button"
          >
            Thử lại
          </button>
          <Link to="/admin" className="return-link">
            Về Danh mục nội dung
          </Link>
        </div>
      </div>
    );
  }

  const readiness = evaluateWorkflowReadiness(item);
  const isFixture = isTestFixtureTitle(item.title);
  const activeStep =
    item.publication === 'published'
      ? 4
      : item.verification === 'verified'
        ? 3
        : readiness.hasConfirmedContent
          ? 2
          : 1;

  const steps = [
    { num: 1, label: 'Bản nháp' },
    { num: 2, label: 'Kiểm tra nguồn' },
    { num: 3, label: 'Đã xác minh' },
    { num: 4, label: 'Đã xuất bản' },
  ];

  return (
    <div className="grid gap-5">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          to="/admin"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary hover:underline"
        >
          <ArrowLeftIcon size={15} aria-hidden="true" />
          <span>Quay lại Danh mục nội dung</span>
        </Link>

        <Link
          to={`/admin/noi-dung/${item.id}/chinh-sua`}
          className="inline-flex min-h-10 items-center gap-1.5 rounded-field border border-control-border bg-surface px-4 text-xs font-bold text-ink hover:bg-canvas"
        >
          <PencilSimpleIcon size={15} aria-hidden="true" />
          <span>Chỉnh sửa nội dung</span>
        </Link>
      </div>

      {/* Feedback Banner */}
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
            <WarningCircleIcon size={18} aria-hidden="true" />
            <span>{feedback.message}</span>
          </div>
          {feedback.tone === 'conflict' && (
            <button
              type="button"
              onClick={() => {
                setFeedback(null);
                void loadItem();
              }}
              className="inline-flex items-center gap-1 rounded-field bg-surface px-3 py-1.5 text-warm-ink shadow-card"
            >
              <ArrowClockwiseIcon size={14} aria-hidden="true" />
              <span>Tải lại bản mới nhất</span>
            </button>
          )}
        </div>
      )}

      {/* Title & Status Summary + 4-step Workflow */}
      <section className="grid gap-4 rounded-card border border-divider bg-surface p-5 shadow-card">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="grid gap-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-pill border border-divider bg-canvas px-2.5 py-0.5 text-[11px] font-semibold text-ink-secondary">
                {formatKindLabel(item.kind)}
              </span>
              <span
                className={`rounded-pill px-2.5 py-0.5 text-[11px] font-semibold ${
                  item.verification === 'verified'
                    ? 'bg-selection-soft text-primary'
                    : 'border border-divider bg-canvas text-ink-secondary'
                }`}
              >
                {formatVerificationLabel(item.verification)}
              </span>
              <span
                className={`rounded-pill px-2.5 py-0.5 text-[11px] font-semibold ${
                  item.publication === 'published'
                    ? 'bg-selection-soft text-primary'
                    : 'bg-warm-surface text-warm-ink'
                }`}
              >
                {formatPublicationLabel(item.publication)}
              </span>
              {isFixture && (
                <span className="rounded-pill bg-warm-surface px-2.5 py-0.5 text-[11px] font-semibold text-warm-ink">
                  Dữ liệu kiểm thử
                </span>
              )}
            </div>
            <h2 className="mt-1 text-lg font-bold text-ink">{item.title}</h2>
            <p className="text-xs text-ink-secondary">{item.summary}</p>
          </div>
        </div>

        {/* 4-step Workflow Stepper */}
        <ol
          aria-label="Quy trình xuất bản"
          className="grid grid-cols-2 gap-2 border-t border-divider pt-4 sm:grid-cols-4"
        >
          {steps.map((step) => {
            const done = step.num < activeStep;
            const current = step.num === activeStep;
            return (
              <li
                key={step.num}
                className={`flex items-center gap-2 rounded-field border px-3 py-2 text-xs ${
                  current
                    ? 'border-primary bg-selection-soft font-bold text-primary'
                    : done
                      ? 'border-divider bg-canvas font-semibold text-ink'
                      : 'border-divider bg-surface text-ink-secondary'
                }`}
              >
                <span
                  className={`grid size-5 shrink-0 place-items-center rounded-pill text-[11px] font-bold ${
                    current || done
                      ? 'bg-primary text-on-primary'
                      : 'bg-switch-track text-ink-secondary'
                  }`}
                >
                  {step.num}
                </span>
                <span className="truncate">{step.label}</span>
              </li>
            );
          })}
        </ol>

        {/* Workflow Blockers / Readiness */}
        {item.verification !== 'verified' &&
          readiness.verifyBlockers.length > 0 && (
            <div className="rounded-field border border-divider bg-canvas p-3.5 text-xs">
              <p className="font-bold text-ink">
                Điều kiện cần trước khi Xác minh:
              </p>
              <ul className="mt-1.5 list-disc space-y-1 pl-4 text-ink-secondary">
                {readiness.verifyBlockers.map((msg) => (
                  <li key={msg}>{msg}</li>
                ))}
              </ul>
            </div>
          )}

        {item.verification !== 'verified' &&
          readiness.publishBlockers.length > 0 &&
          readiness.verifyBlockers.length === 0 && (
            <div className="rounded-field bg-selection-soft p-3.5 text-xs font-medium text-primary">
              Nguồn đã đầy đủ. Bạn có thể bấm <strong>Xác minh</strong>, sau đó{' '}
              <strong>Xuất bản</strong>.
            </div>
          )}

        {/* Action Buttons */}
        <div className="flex flex-wrap items-center gap-2.5 border-t border-divider pt-4">
          {item.verification !== 'verified' && (
            <button
              type="button"
              disabled={busy || !readiness.canVerify}
              onClick={() => {
                setPendingAction('verify');
                setActionReason('');
              }}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-field border border-primary bg-selection-soft px-4 text-xs font-bold text-primary disabled:cursor-not-allowed disabled:opacity-50"
            >
              <CheckCircleIcon size={16} aria-hidden="true" />
              <span>Xác minh nội dung</span>
            </button>
          )}

          {item.publication === 'draft' ? (
            <button
              type="button"
              disabled={busy || !readiness.canPublish}
              onClick={() => {
                setPendingAction('publish');
                setActionReason('');
              }}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-field bg-primary px-4 text-xs font-bold text-on-primary disabled:cursor-not-allowed disabled:opacity-50"
            >
              <EyeIcon size={16} aria-hidden="true" />
              <span>Xuất bản</span>
            </button>
          ) : (
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setPendingAction('unpublish');
                setActionReason('');
              }}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-field bg-warm-surface px-4 text-xs font-bold text-warm-ink disabled:opacity-50"
            >
              <EyeSlashIcon size={16} aria-hidden="true" />
              <span>Ngừng xuất bản</span>
            </button>
          )}
        </div>

        {/* Inline Confirmation Box */}
        {pendingAction && (
          <div
            role="dialog"
            aria-label="Xác nhận thao tác"
            className="grid gap-3 rounded-field border border-primary/40 bg-canvas p-4"
          >
            <p className="text-xs font-bold text-ink">
              {pendingAction === 'verify'
                ? 'Xác nhận hoàn tất đối chiếu nguồn'
                : pendingAction === 'publish'
                  ? 'Xác nhận xuất bản nội dung công khai'
                  : 'Xác nhận ngừng xuất bản (đưa về Bản nháp)'}
            </p>
            <input
              placeholder="Nhập lý do thực hiện (tối thiểu 10 ký tự)…"
              value={actionReason}
              onChange={(e) => setActionReason(e.target.value)}
              className="min-h-10 rounded-field border border-control-border bg-surface px-3 text-xs text-ink"
            />
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => void confirmWorkflowAction()}
                className="min-h-9 rounded-field bg-primary px-4 text-xs font-bold text-on-primary"
              >
                {busy ? 'Đang xử lý…' : 'Xác nhận thực hiện'}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => setPendingAction(null)}
                className="min-h-9 rounded-field border border-control-border bg-surface px-4 text-xs font-bold text-ink"
              >
                Hủy
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Content Overview + Sources Grid */}
      <div className="grid gap-5 lg:grid-cols-2 lg:items-start">
        <section className="grid gap-3 rounded-card border border-divider bg-surface p-5 shadow-card">
          <h2 className="text-sm font-bold text-ink">Thông tin nội dung</h2>
          <dl className="grid gap-2.5 text-xs">
            <div className="grid grid-cols-[120px_1fr] gap-2">
              <dt className="font-semibold text-ink-secondary">Khu vực</dt>
              <dd className="text-ink">
                {areaNames.get(item.areaCode) ?? item.areaCode}
              </dd>
            </div>
            <div className="grid grid-cols-[120px_1fr] gap-2">
              <dt className="font-semibold text-ink-secondary">Danh mục</dt>
              <dd className="text-ink">
                {item.categoryCodes
                  .map((c) => categoryNames.get(c) ?? c)
                  .join(', ')}
              </dd>
            </div>
            <div className="grid grid-cols-[120px_1fr] gap-2">
              <dt className="font-semibold text-ink-secondary">
                Giá tham khảo
              </dt>
              <dd className="text-ink">{formatPriceLabel(item.price)}</dd>
            </div>
            <div className="grid grid-cols-[120px_1fr] gap-2">
              <dt className="font-semibold text-ink-secondary">
                Lịch hoạt động
              </dt>
              <dd className="text-ink">
                {item.kind === 'event' && item.event
                  ? `${formatDateTimeVN(item.event.startsAt)} – ${formatDateTimeVN(item.event.endsAt)}`
                  : formatScheduleLabel(item.schedule)}
              </dd>
            </div>
            <div className="grid grid-cols-[120px_1fr] gap-2">
              <dt className="font-semibold text-ink-secondary">Địa chỉ</dt>
              <dd className="text-ink">
                {item.address ?? 'Chưa có thông tin'}
              </dd>
            </div>
            <div className="grid grid-cols-[120px_1fr] gap-2">
              <dt className="font-semibold text-ink-secondary">Tọa độ</dt>
              <dd className="text-ink">
                {item.location
                  ? `${item.location.latitude}, ${item.location.longitude}`
                  : 'Chưa có tọa độ'}
              </dd>
            </div>
          </dl>
          <div className="border-t border-divider pt-3">
            <p className="text-xs font-semibold text-ink-secondary">
              Mô tả chi tiết
            </p>
            <p className="mt-1 whitespace-pre-line text-xs leading-relaxed text-ink">
              {item.description}
            </p>
          </div>
        </section>

        <SourceEvidencePanel
          item={item}
          busy={busy}
          onAddSource={handleAddSource}
          onUpdateSource={handleUpdateSource}
        />
      </div>

      {/* Collapsible Technical Info & Audit */}
      <details className="rounded-card border border-divider bg-surface p-4 shadow-card">
        <summary className="cursor-pointer text-xs font-bold text-ink">
          Thông tin kỹ thuật &amp; Lịch sử thao tác
        </summary>
        <div className="mt-4 grid gap-4">
          <div className="grid gap-2 rounded-field bg-canvas p-3 text-xs text-ink-secondary sm:grid-cols-2">
            <div>
              <span className="font-semibold text-ink">Mã định danh:</span>{' '}
              {item.id}
            </div>
            <div>
              <span className="font-semibold text-ink">
                Đường dẫn định danh:
              </span>{' '}
              {item.slug}
            </div>
            <div>
              <span className="font-semibold text-ink">Phiên bản:</span> #
              {item.version} (Lần sửa nội dung: {item.contentRevision})
            </div>
            <div>
              <span className="font-semibold text-ink">Cập nhật lúc:</span>{' '}
              {formatDateTimeVN(item.updatedAt)}
            </div>
          </div>

          <CatalogAuditPanel itemId={item.id} refreshKey={auditRefresh} />
        </div>
      </details>
    </div>
  );
}
