import { useEffect, useState } from 'react';
import { fetchAdminCatalogAudit } from '../api/admin-catalog-api';
import { formatDateTimeVN } from '../../discover/utils/format-discovery';
import { formatAuditActionLabel } from '../utils/admin-labels';

type AuditEntry = Awaited<
  ReturnType<typeof fetchAdminCatalogAudit>
>['entries'][number];

export function CatalogAuditPanel({
  itemId,
  refreshKey,
}: {
  itemId: string;
  refreshKey: number;
}) {
  const [page, setPage] = useState(1);
  const [entries, setEntries] = useState<AuditEntry[]>([]);
  const [hasNextPage, setHasNextPage] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    void fetchAdminCatalogAudit(itemId, page, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) {
          setEntries(data.entries);
          setHasNextPage(data.hasNextPage);
          setLoading(false);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setError('Không thể tải lịch sử thao tác.');
          setLoading(false);
        }
      });
    return () => controller.abort();
  }, [itemId, page, refreshKey]);

  return (
    <div className="grid gap-3">
      {loading && <p className="text-xs text-ink-secondary">Đang tải…</p>}
      {error && <p className="text-xs text-warm-ink">{error}</p>}
      {!loading && !error && entries.length === 0 && (
        <p className="text-xs text-ink-secondary">Chưa có lịch sử thao tác.</p>
      )}
      {entries.length > 0 && (
        <ul className="grid gap-2">
          {entries.map((entry) => (
            <li
              key={entry.id}
              className="grid gap-0.5 rounded-field border border-divider bg-canvas p-3 text-xs"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold text-primary">
                  {formatAuditActionLabel(entry.action)}
                </span>
                <span className="text-[11px] text-ink-secondary">
                  {formatDateTimeVN(entry.createdAt)}
                </span>
              </div>
              <p className="text-ink">{entry.reason}</p>
              <p className="text-[11px] text-ink-secondary">
                Phiên bản #{entry.itemVersion} · Mã yêu cầu: {entry.requestId}
              </p>
            </li>
          ))}
        </ul>
      )}
      {(page > 1 || hasNextPage) && (
        <div className="flex items-center justify-between text-xs">
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => setPage((p) => p - 1)}
            className="font-semibold text-primary disabled:opacity-40"
          >
            ← Trang trước
          </button>
          <span className="text-ink-secondary">Trang {page}</span>
          <button
            type="button"
            disabled={!hasNextPage}
            onClick={() => setPage((p) => p + 1)}
            className="font-semibold text-primary disabled:opacity-40"
          >
            Trang sau →
          </button>
        </div>
      )}
    </div>
  );
}
