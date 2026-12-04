import {
  ArrowDownIcon,
  ArrowUpIcon,
  MapPinIcon,
  MinusCircleIcon,
} from '@phosphor-icons/react';
import type { Trip, TripWrite } from '@goease/contracts';

export function TripDayEditor({
  stops,
  cards,
  onChange,
  disabled,
}: {
  stops: TripWrite['days'][number];
  cards: Record<
    string,
    NonNullable<Trip['days'][number][number]['catalog']> | null
  >;
  onChange: (stops: TripWrite['days'][number]) => void;
  disabled: boolean;
}) {
  function move(from: number, to: number) {
    const next = [...stops];
    const [stop] = next.splice(from, 1);
    if (!stop) return;
    next.splice(to, 0, stop);
    onChange(next);
  }
  return stops.length ? (
    <ol className="grid gap-2">
      {stops.map((stop, index) => {
        const card = cards[stop.catalogItemId];
        const title = card?.title ?? 'Điểm đến không còn công khai';
        return (
          <li
            key={stop.catalogItemId}
            className="grid gap-2 rounded-card border border-divider bg-surface p-3 sm:grid-cols-[minmax(0,1fr)_auto]"
          >
            <div className="flex min-w-0 items-start gap-3">
              <span className="grid size-9 shrink-0 place-items-center rounded-full bg-selection-soft font-bold text-primary">
                {index + 1}
              </span>
              <div className="min-w-0">
                <p className="break-words font-bold">{title}</p>
                {card?.address && (
                  <p className="text-xs text-ink-secondary">{card.address}</p>
                )}
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-1 sm:justify-end">
              <input
                type="time"
                aria-label={`Giờ ghé ${title}`}
                value={stop.time ?? ''}
                disabled={disabled}
                onChange={(event) =>
                  onChange(
                    stops.map((item, i) =>
                      i === index
                        ? { ...item, time: event.target.value || null }
                        : item,
                    ),
                  )
                }
                className="mr-1 min-h-10 rounded-field border border-control-border px-2 text-sm"
              />
              <button
                type="button"
                aria-label={`Đưa ${title} lên`}
                disabled={disabled || index === 0}
                onClick={() => move(index, index - 1)}
                className="grid size-10 place-items-center rounded-field text-primary hover:bg-selection-soft disabled:opacity-35"
              >
                <ArrowUpIcon size={17} />
              </button>
              <button
                type="button"
                aria-label={`Đưa ${title} xuống`}
                disabled={disabled || index === stops.length - 1}
                onClick={() => move(index, index + 1)}
                className="grid size-10 place-items-center rounded-field text-primary hover:bg-selection-soft disabled:opacity-35"
              >
                <ArrowDownIcon size={17} />
              </button>
              <button
                type="button"
                aria-label={`Bỏ ${title}`}
                disabled={disabled}
                onClick={() => onChange(stops.filter((_, i) => i !== index))}
                className="grid size-10 place-items-center rounded-field text-warm-ink hover:bg-warm-surface"
              >
                <MinusCircleIcon size={18} />
              </button>
            </div>
          </li>
        );
      })}
    </ol>
  ) : (
    <div className="grid justify-items-center gap-2 rounded-card border border-dashed border-control-border bg-surface px-5 py-10 text-center">
      <MapPinIcon size={30} className="text-primary" />
      <p className="font-bold">Ngày này còn trống</p>
      <p className="text-sm text-ink-secondary">
        Tìm và thêm điểm đến để bắt đầu.
      </p>
    </div>
  );
}
