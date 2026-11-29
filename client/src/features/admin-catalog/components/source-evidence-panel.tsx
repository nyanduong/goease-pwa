import { useState, type FormEvent } from 'react';
import { ArrowSquareOutIcon, PlusIcon } from '@phosphor-icons/react';
import type { AdminCatalogItem, SourceEvidenceWrite } from '@goease/contracts';
import {
  formatRightsLabel,
  formatScopeLabel,
  formatSourceOutcomeLabel,
} from '../utils/admin-labels';

const ALL_SCOPES = [
  'content',
  'location',
  'price',
  'schedule',
  'media',
] as const;

interface SourceEvidencePanelProps {
  item: AdminCatalogItem;
  busy: boolean;
  onAddSource: (payload: SourceEvidenceWrite) => Promise<void>;
  onUpdateSource: (
    sourceId: string,
    payload: SourceEvidenceWrite,
  ) => Promise<void>;
}

export function SourceEvidencePanel({
  item,
  busy,
  onAddSource,
  onUpdateSource,
}: SourceEvidencePanelProps) {
  const [editingId, setEditingId] = useState<string | 'new' | null>(null);
  const [label, setLabel] = useState('');
  const [url, setUrl] = useState('');
  const [rights, setRights] = useState<'unknown' | 'permitted' | 'restricted'>(
    'permitted',
  );
  const [rightsBasis, setRightsBasis] = useState('');
  const [scopes, setScopes] = useState<Array<(typeof ALL_SCOPES)[number]>>([
    'content',
  ]);
  const [outcome, setOutcome] = useState<'pending' | 'confirmed' | 'rejected'>(
    'confirmed',
  );
  const [reviewNote, setReviewNote] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  function openNew() {
    setEditingId('new');
    setLabel('');
    setUrl('');
    setRights('permitted');
    setRightsBasis('');
    setScopes(['content']);
    setOutcome('confirmed');
    setReviewNote('');
    setFormError(null);
  }

  function openEdit(src: AdminCatalogItem['sources'][number]) {
    setEditingId(src.id);
    setLabel(src.label);
    setUrl(src.url);
    setRights(src.rights);
    setRightsBasis(src.rightsBasis ?? '');
    setScopes([...src.scopes]);
    setOutcome(src.outcome);
    setReviewNote(src.reviewNote ?? '');
    setFormError(null);
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setFormError(null);

    if (scopes.length === 0) {
      setFormError('Chọn ít nhất 1 phạm vi đối chiếu.');
      return;
    }
    if (
      outcome === 'confirmed' &&
      (rights !== 'permitted' ||
        !rightsBasis.trim() ||
        reviewNote.trim().length < 10)
    ) {
      setFormError(
        'Để xác nhận nguồn, quyền sử dụng phải là "Được phép", có căn cứ quyền và ghi chú kiểm tra ít nhất 10 ký tự.',
      );
      return;
    }

    const payload: SourceEvidenceWrite = {
      version: item.version,
      label: label.trim(),
      url: url.trim(),
      rights,
      rightsBasis: rightsBasis.trim() || null,
      observedAt: new Date().toISOString(),
      scopes,
      outcome,
      reviewNote: reviewNote.trim() || null,
    };
    try {
      if (editingId === 'new') {
        await onAddSource(payload);
      } else if (editingId) {
        await onUpdateSource(editingId, payload);
      }
      setEditingId(null);
    } catch {
      // The page displays the API error. Keep entered evidence available for retry.
    }
  }

  return (
    <section className="grid gap-4 rounded-card border border-divider bg-surface p-5 shadow-card">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-bold text-ink">
            Nguồn xác minh ({item.sources.length})
          </h2>
          <p className="mt-0.5 text-xs text-ink-secondary">
            Tài liệu tham chiếu chứng minh nội dung, vị trí, giá, lịch hoặc hình
            ảnh.
          </p>
        </div>
        <button
          type="button"
          onClick={openNew}
          className="inline-flex min-h-9 items-center gap-1.5 rounded-field bg-primary px-3.5 text-xs font-bold text-on-primary"
        >
          <PlusIcon size={14} aria-hidden="true" />
          <span>Thêm nguồn</span>
        </button>
      </div>

      {item.sources.length === 0 ? (
        <div className="rounded-field border border-divider bg-canvas p-4 text-xs text-ink-secondary">
          Chưa có nguồn xác minh nào. Hãy bấm <strong>Thêm nguồn</strong> để bổ
          sung tài liệu đối chiếu trước khi xác minh.
        </div>
      ) : (
        <ul className="grid gap-2.5">
          {item.sources.map((src) => {
            const needsReReview =
              src.outcome === 'confirmed' &&
              src.reviewedRevision !== item.contentRevision;
            return (
              <li
                key={src.id}
                className="grid gap-1.5 rounded-field border border-divider bg-canvas p-3.5 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-ink">{src.label}</span>
                    <span
                      className={`rounded-pill px-2 py-0.5 text-[11px] font-semibold ${
                        src.outcome === 'confirmed'
                          ? 'bg-selection-soft text-primary'
                          : src.outcome === 'rejected'
                            ? 'bg-warm-surface text-warm-ink'
                            : 'border border-divider bg-surface text-ink-secondary'
                      }`}
                    >
                      {formatSourceOutcomeLabel(src.outcome)}
                    </span>
                    {needsReReview && (
                      <span className="rounded-pill bg-warm-surface px-2 py-0.5 text-[11px] font-semibold text-warm-ink">
                        Cần rà soát lại sau chỉnh sửa
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => openEdit(src)}
                    className="font-semibold text-primary hover:underline"
                  >
                    Cập nhật / Đánh giá
                  </button>
                </div>

                <a
                  href={src.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex w-fit items-center gap-1 break-all text-primary hover:underline"
                >
                  <span>{src.url}</span>
                  <ArrowSquareOutIcon size={12} aria-hidden="true" />
                </a>

                <p className="text-ink-secondary">
                  Quyền sử dụng: {formatRightsLabel(src.rights)}
                  {src.rightsBasis ? ` (${src.rightsBasis})` : ''} · Phạm vi:{' '}
                  {src.scopes.map(formatScopeLabel).join(', ')}
                </p>

                {src.reviewNote && (
                  <p className="text-ink">Ghi chú kiểm tra: {src.reviewNote}</p>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {editingId && (
        <form
          onSubmit={handleSubmit}
          className="grid gap-3 rounded-field border border-primary/40 bg-canvas p-4"
        >
          <h3 className="text-xs font-bold text-ink">
            {editingId === 'new'
              ? 'Thêm nguồn xác minh mới'
              : 'Cập nhật / Đánh giá nguồn xác minh'}
          </h3>

          {formError && (
            <p
              role="alert"
              className="rounded-field bg-warm-surface px-3 py-2 text-xs font-semibold text-warm-ink"
            >
              {formError}
            </p>
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="grid gap-1 text-xs font-semibold text-ink">
              <span>Tên nguồn *</span>
              <input
                required
                placeholder="Ví dụ: Wikidata Q10748803 hoặc Trang chính thức"
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                className="min-h-9 rounded-field border border-control-border bg-surface px-2.5 text-xs"
              />
            </label>
            <label className="grid gap-1 text-xs font-semibold text-ink">
              <span>Đường dẫn nguồn *</span>
              <input
                required
                type="url"
                placeholder="https://..."
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                className="min-h-9 rounded-field border border-control-border bg-surface px-2.5 text-xs"
              />
            </label>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <label className="grid gap-1 text-xs font-semibold text-ink">
              <span>Quyền sử dụng</span>
              <select
                value={rights}
                onChange={(e) =>
                  setRights(
                    e.target.value as 'unknown' | 'permitted' | 'restricted',
                  )
                }
                className="min-h-9 rounded-field border border-control-border bg-surface px-2.5 text-xs"
              >
                <option value="permitted">Được phép sử dụng</option>
                <option value="unknown">Chưa rõ quyền</option>
                <option value="restricted">Bị giới hạn</option>
              </select>
            </label>
            <label className="grid gap-1 text-xs font-semibold text-ink">
              <span>Kết quả đánh giá</span>
              <select
                value={outcome}
                onChange={(e) =>
                  setOutcome(
                    e.target.value as 'pending' | 'confirmed' | 'rejected',
                  )
                }
                className="min-h-9 rounded-field border border-control-border bg-surface px-2.5 text-xs"
              >
                <option value="confirmed">Đã xác nhận</option>
                <option value="pending">Chờ kiểm tra</option>
                <option value="rejected">Từ chối</option>
              </select>
            </label>
            <label className="grid gap-1 text-xs font-semibold text-ink">
              <span>Căn cứ quyền</span>
              <input
                placeholder="Ví dụ: CC0 1.0 hoặc Tài liệu công khai"
                value={rightsBasis}
                onChange={(e) => setRightsBasis(e.target.value)}
                className="min-h-9 rounded-field border border-control-border bg-surface px-2.5 text-xs"
              />
            </label>
          </div>

          <div className="grid gap-1.5">
            <span className="text-xs font-semibold text-ink">
              Phạm vi nguồn này chứng minh:
            </span>
            <div className="flex flex-wrap gap-3 text-xs">
              {ALL_SCOPES.map((s) => (
                <label key={s} className="inline-flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={scopes.includes(s)}
                    onChange={() =>
                      setScopes(
                        scopes.includes(s)
                          ? scopes.filter((x) => x !== s)
                          : [...scopes, s],
                      )
                    }
                  />
                  <span>{formatScopeLabel(s)}</span>
                </label>
              ))}
            </div>
          </div>

          <label className="grid gap-1 text-xs font-semibold text-ink">
            <span>Ghi chú đối chiếu (tối thiểu 10 ký tự khi xác nhận)</span>
            <input
              placeholder="Ghi rõ nội dung đã đối chiếu từ nguồn…"
              value={reviewNote}
              onChange={(e) => setReviewNote(e.target.value)}
              className="min-h-9 rounded-field border border-control-border bg-surface px-2.5 text-xs"
            />
          </label>

          <div className="flex gap-2 pt-1">
            <button
              type="submit"
              disabled={busy}
              className="min-h-9 rounded-field bg-primary px-4 text-xs font-bold text-on-primary"
            >
              {busy ? 'Đang lưu…' : 'Lưu nguồn'}
            </button>
            <button
              type="button"
              onClick={() => setEditingId(null)}
              className="min-h-9 rounded-field border border-control-border bg-surface px-4 text-xs font-bold text-ink"
            >
              Đóng
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
