import { MagnifyingGlassIcon, PlusIcon } from '@phosphor-icons/react';
import type { CatalogItem } from '@goease/contracts';
import { useEffect, useState } from 'react';
import { fetchDiscoveryItems } from '../../discover/api/discovery-api';

export function TripStopPicker({
  selected,
  onAdd,
  disabled,
}: {
  selected: string[];
  onAdd: (item: CatalogItem) => void;
  disabled: boolean;
}) {
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<Awaited<
    ReturnType<typeof fetchDiscoveryItems>
  > | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(
      () => {
        void fetchDiscoveryItems(
          { q: query.trim() || undefined, page: String(page), pageSize: '6' },
          controller.signal,
        )
          .then((data) => {
            if (!controller.signal.aborted) setResult(data);
          })
          .catch(() => {
            if (!controller.signal.aborted) setFailed(true);
          });
      },
      query ? 230 : 0,
    );
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [query, page, attempt]);

  function changePage(next: number) {
    setResult(null);
    setFailed(false);
    setPage(next);
  }

  function search(value: string) {
    if (value === query) return;
    changePage(1);
    setQuery(value);
  }

  return (
    <section
      className="rounded-card border border-divider bg-surface p-4 sm:p-5"
      aria-labelledby="trip-picker-title"
    >
      <h2 id="trip-picker-title" className="section-title">
        Thêm điểm đến
      </h2>
      <label
        className="mt-3 block text-sm font-semibold text-ink"
        htmlFor="trip-stop-search"
      >
        Tìm ở Cần Thơ
      </label>
      <div className="relative mt-1">
        <MagnifyingGlassIcon
          className="pointer-events-none absolute left-3 top-3.5 text-ink-secondary"
          size={17}
        />
        <input
          id="trip-stop-search"
          type="search"
          maxLength={120}
          className="min-h-11 w-full rounded-field border border-control-border bg-canvas pl-9 pr-3 text-sm"
          value={query}
          onChange={(event) => search(event.target.value)}
          placeholder="Tên địa điểm hoặc trải nghiệm"
        />
      </div>
      {!result && !failed && (
        <p role="status" className="mt-3 text-sm text-ink-secondary">
          Đang tìm địa điểm…
        </p>
      )}
      {failed && (
        <p role="alert" className="mt-3 text-sm text-warm-ink">
          Không thể tải địa điểm.{' '}
          <button
            className="return-link"
            onClick={() => {
              setFailed(false);
              setAttempt((n) => n + 1);
            }}
          >
            Thử lại
          </button>
        </p>
      )}
      {result && !result.items.length && (
        <p className="mt-3 text-sm text-ink-secondary">
          Chưa tìm thấy điểm nào phù hợp.
        </p>
      )}
      <ul className="mt-2 divide-y divide-divider">
        {result?.items.map((item) => {
          const added = selected.includes(item.id);
          return (
            <li
              key={item.id}
              className="flex items-center justify-between gap-2 py-2"
            >
              <span className="min-w-0 break-words text-sm font-semibold">
                {item.title}
              </span>
              <button
                type="button"
                className="inline-flex min-h-10 shrink-0 items-center gap-1 rounded-field px-2 text-xs font-bold text-primary hover:bg-selection-soft disabled:text-ink-secondary"
                disabled={disabled || added}
                aria-label={`${added ? 'Đã thêm' : 'Thêm'} ${item.title}`}
                onClick={() => onAdd(item)}
              >
                {!added && <PlusIcon size={15} />} {added ? 'Đã thêm' : 'Thêm'}
              </button>
            </li>
          );
        })}
      </ul>
      {(page > 1 || result?.hasNextPage) && (
        <div className="mt-3 flex justify-between gap-2 text-sm">
          <button
            type="button"
            className="return-link disabled:opacity-40"
            disabled={page === 1}
            onClick={() => changePage(page - 1)}
          >
            Trước
          </button>
          <button
            type="button"
            className="return-link disabled:opacity-40"
            disabled={!result?.hasNextPage}
            onClick={() => changePage(page + 1)}
          >
            Tiếp
          </button>
        </div>
      )}
    </section>
  );
}
