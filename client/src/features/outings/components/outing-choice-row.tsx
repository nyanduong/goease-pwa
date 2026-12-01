import { Link } from 'react-router';
import {
  ArrowDownIcon,
  ArrowUpIcon,
  MapPinIcon,
  TrashIcon,
  WarningCircleIcon,
} from '@phosphor-icons/react';
import { formatKindLabel } from '../../discover/utils/format-discovery';

export interface OutingChoiceDisplay {
  catalogItemId: string;
  note: string | null;
  availability: 'available' | 'unavailable' | 'unverified';
  title: string;
  summary: string;
  kind: 'place' | 'experience' | 'event' | null;
  imageUrl: string | null;
  priceLabel: string;
  scheduleLabel: string;
}

interface OutingChoiceRowProps {
  outingId?: string;
  index: number;
  total: number;
  item: OutingChoiceDisplay;
  disabled?: boolean;
  onMove: (index: number, direction: -1 | 1) => void;
  onRemove: (catalogItemId: string) => void;
  onNoteChange: (catalogItemId: string, note: string) => void;
  onRetryVerify?: (() => void) | undefined;
}

export function OutingChoiceRow({
  outingId,
  index,
  total,
  item,
  disabled = false,
  onMove,
  onRemove,
  onNoteChange,
  onRetryVerify,
}: OutingChoiceRowProps) {
  const isUnavailable = item.availability === 'unavailable';
  const isUnverified = item.availability === 'unverified';

  const controls = (
    <div className="flex shrink-0 items-center gap-1.5">
      <button
        type="button"
        disabled={disabled || index === 0}
        onClick={() => onMove(index, -1)}
        aria-label={`Đưa ${item.title} lên trên`}
        className="grid size-9 place-items-center rounded-icon-tile border border-divider bg-canvas text-ink hover:border-primary/40 disabled:opacity-40"
      >
        <ArrowUpIcon size={15} aria-hidden="true" />
      </button>
      <button
        type="button"
        disabled={disabled || index === total - 1}
        onClick={() => onMove(index, 1)}
        aria-label={`Đưa ${item.title} xuống dưới`}
        className="grid size-9 place-items-center rounded-icon-tile border border-divider bg-canvas text-ink hover:border-primary/40 disabled:opacity-40"
      >
        <ArrowDownIcon size={15} aria-hidden="true" />
      </button>
      <button
        type="button"
        disabled={disabled}
        onClick={() => onRemove(item.catalogItemId)}
        aria-label={`Xóa ${item.title} khỏi kèo`}
        className="grid size-9 place-items-center rounded-icon-tile border border-divider bg-warm-surface text-warm-ink hover:opacity-90 disabled:opacity-40"
      >
        <TrashIcon size={15} aria-hidden="true" />
      </button>
    </div>
  );

  return (
    <li className="grid gap-3 rounded-card border border-divider bg-surface p-3.5 shadow-card sm:p-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
        {/* Top bar on mobile (thumbnail + order left, controls right); left block on sm+ */}
        <div className="flex items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5">
            <span
              aria-label={`Thứ tự ${index + 1}`}
              className="grid size-7 shrink-0 place-items-center rounded-pill bg-primary text-xs font-extrabold text-on-primary"
            >
              {index + 1}
            </span>
            <div className="size-14 shrink-0 overflow-hidden rounded-icon-tile bg-featured-media sm:size-20">
              {!isUnavailable && !isUnverified && item.imageUrl ? (
                <img
                  src={item.imageUrl}
                  alt={item.title}
                  loading="lazy"
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="grid h-full w-full place-items-center text-primary/60">
                  {isUnavailable || isUnverified ? (
                    <WarningCircleIcon size={22} aria-hidden="true" />
                  ) : (
                    <MapPinIcon size={22} weight="duotone" aria-hidden="true" />
                  )}
                </div>
              )}
            </div>
          </div>

          <div className="sm:hidden">{controls}</div>
        </div>

        {/* Full-width Info on mobile, flex-1 on sm+ */}
        <div className="grid min-w-0 flex-1 gap-1">
          {isUnavailable ? (
            <>
              <span className="inline-flex w-fit items-center gap-1 rounded-pill bg-warm-surface px-2.5 py-0.5 text-[11px] font-bold text-warm-ink">
                Không còn công khai
              </span>
              <p className="text-sm font-bold text-ink">
                Địa điểm hoặc trải nghiệm này hiện không còn công khai
              </p>
              <p className="text-xs leading-relaxed text-ink-secondary">
                Bạn vẫn giữ được ghi chú riêng bên dưới và có thể xóa lựa chọn
                này khỏi kèo.
              </p>
            </>
          ) : isUnverified ? (
            <>
              <span className="inline-flex w-fit items-center gap-1 rounded-pill border border-divider bg-canvas px-2.5 py-0.5 text-[11px] font-bold text-ink-secondary">
                Chưa kiểm tra được (lỗi kết nối)
              </span>
              <p className="text-sm font-bold text-ink">
                Chưa thể tải thông tin địa điểm do lỗi kết nối máy chủ
              </p>
              <p className="text-xs leading-relaxed text-ink-secondary">
                Thứ tự và ghi chú riêng của bạn vẫn được giữ nguyên.
              </p>
              {onRetryVerify && (
                <div>
                  <button
                    type="button"
                    onClick={onRetryVerify}
                    className="text-xs font-bold text-primary underline"
                  >
                    Thử kiểm tra lại
                  </button>
                </div>
              )}
            </>
          ) : (
            <>
              {item.kind && (
                <span className="text-[11px] font-semibold text-primary">
                  {formatKindLabel(item.kind)}
                </span>
              )}
              <Link
                to={`/kham-pha/${item.catalogItemId}${outingId ? `?fromOuting=${outingId}` : ''}`}
                state={outingId ? { editOuting: true } : { backTo: '/di-choi' }}
                className="text-sm font-extrabold text-ink hover:text-primary hover:underline"
              >
                {item.title}
              </Link>
              <p className="line-clamp-2 text-xs leading-relaxed text-ink-secondary">
                {item.summary}
              </p>
              <p className="text-[11px] font-medium text-ink-secondary">
                {item.priceLabel} · {item.scheduleLabel}
              </p>
            </>
          )}
        </div>

        <div className="hidden sm:block">{controls}</div>
      </div>

      {/* Private Note */}
      <label className="grid gap-1 text-xs">
        <span className="font-semibold text-ink-secondary">
          Ghi chú riêng tư (chỉ bạn thấy, không xuất hiện khi chia sẻ)
        </span>
        <input
          type="text"
          maxLength={500}
          disabled={disabled}
          value={item.note ?? ''}
          onChange={(e) => onNoteChange(item.catalogItemId, e.target.value)}
          placeholder="Ví dụ: Ghé ăn sáng trước 8h, mang nón…"
          className="min-h-9 rounded-field border border-control-border bg-canvas px-3 text-xs text-ink placeholder:text-ink-secondary/60 focus:border-primary focus:bg-surface focus:outline-none disabled:opacity-70"
        />
      </label>
    </li>
  );
}
