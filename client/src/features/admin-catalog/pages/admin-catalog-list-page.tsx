import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import {
  ArrowClockwiseIcon,
  CaretLeftIcon,
  CaretRightIcon,
  MagnifyingGlassIcon,
  PencilSimpleIcon,
  PlusCircleIcon,
  WarningCircleIcon,
} from '@phosphor-icons/react';
import type { AdminCatalogItem } from '@goease/contracts';
import { useDiscoveryMetadata } from '../../discover/hooks/use-discovery-metadata';
import { formatKindLabel } from '../../discover/utils/format-discovery';
import { fetchAdminCatalogList } from '../api/admin-catalog-api';
import {
  formatPublicationLabel,
  formatVerificationLabel,
  isTestFixtureTitle,
} from '../utils/admin-labels';

export function AdminCatalogListPage() {
  const metadata = useDiscoveryMetadata();
  const [q, setQ] = useState('');
  const [kind, setKind] = useState<'' | 'place' | 'experience' | 'event'>('');
  const [publication, setPublication] = useState<'' | 'draft' | 'published'>(
    '',
  );
  const [verification, setVerification] = useState<
    '' | 'unverified' | 'verified'
  >('');
  const [page, setPage] = useState(1);

  const [items, setItems] = useState<AdminCatalogItem[]>([]);
  const [total, setTotal] = useState(0);
  const [hasNextPage, setHasNextPage] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const areaNames = useMemo(() => {
    const map = new Map<string, string>();
    for (const a of metadata.data?.areas ?? []) {
      map.set(a.code, a.name);
    }
    return map;
  }, [metadata.data]);

  const loadList = useCallback(async (signal?: AbortSignal) => {
    const ctrl = signal ?? new AbortController().signal;
    setLoading(true);
    setError(null);
    try {
      const data = await fetchAdminCatalogList(
        {
          q,
          kind: kind || undefined,
          publication: publication || undefined,
          verification: verification || undefined,
          eventState: 'all',
          page,
          pageSize: 12,
        },
        ctrl,
      );
      if (!ctrl.aborted) {
        setItems(data.items);
        setTotal(data.total);
        setHasNextPage(data.hasNextPage);
      }
    } catch {
      if (!ctrl.aborted) {
        setError('Không thể tải danh sách nội dung. Vui lòng thử lại.');
      }
    } finally {
      if (!ctrl.aborted) {
        setLoading(false);
      }
    }
  }, [q, kind, publication, verification, page]);

  useEffect(() => {
    const controller = new AbortController();
    void loadList(controller.signal);
    return () => controller.abort();
  }, [loadList]);

  return (
    <div className="grid gap-5">
      {/* Toolbar: Search + Filters */}
      <section
        aria-label="Tìm kiếm và lọc danh mục"
        className="grid gap-3 rounded-card border border-divider bg-surface p-4 shadow-card"
      >
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="relative sm:col-span-2 lg:col-span-1">
            <MagnifyingGlassIcon
              size={16}
              aria-hidden="true"
              className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-control-border"
            />
            <input
              type="search"
              placeholder="Tìm theo tên nội dung…"
              aria-label="Tìm theo tên nội dung"
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                setPage(1);
              }}
              className="min-h-10 w-full rounded-field border border-control-border bg-surface pr-3 pl-9 text-xs text-ink placeholder:text-ink-secondary/70"
            />
          </div>

          <select
            aria-label="Lọc loại hình"
            value={kind}
            onChange={(e) => {
              setKind(
                e.target.value as '' | 'place' | 'experience' | 'event',
              );
              setPage(1);
            }}
            className="min-h-10 rounded-field border border-control-border bg-surface px-3 text-xs text-ink"
          >
            <option value="">Tất cả loại hình</option>
            <option value="place">Địa điểm</option>
            <option value="experience">Trải nghiệm</option>
            <option value="event">Sự kiện</option>
          </select>

          <select
            aria-label="Lọc trạng thái xác minh"
            value={verification}
            onChange={(e) => {
              setVerification(
                e.target.value as '' | 'unverified' | 'verified',
              );
              setPage(1);
            }}
            className="min-h-10 rounded-field border border-control-border bg-surface px-3 text-xs text-ink"
          >
            <option value="">Tất cả xác minh</option>
            <option value="verified">Đã xác minh</option>
            <option value="unverified">Chưa xác minh</option>
          </select>

          <select
            aria-label="Lọc trạng thái xuất bản"
            value={publication}
            onChange={(e) => {
              setPublication(e.target.value as '' | 'draft' | 'published');
              setPage(1);
            }}
            className="min-h-10 rounded-field border border-control-border bg-surface px-3 text-xs text-ink"
          >
            <option value="">Tất cả xuất bản</option>
            <option value="published">Đã xuất bản</option>
            <option value="draft">Bản nháp</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-secondary">
          <p>
            Tổng cộng <strong className="text-ink">{total}</strong> nội dung phù
            hợp · Trang <strong className="text-ink">{page}</strong>
          </p>
          {(q || kind || publication || verification) && (
            <button
              type="button"
              onClick={() => {
                setQ('');
                setKind('');
                setPublication('');
                setVerification('');
                setPage(1);
              }}
              className="font-semibold text-primary hover:underline"
            >
              Xóa bộ lọc
            </button>
          )}
        </div>
      </section>

      {/* Error State */}
      {error && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-card border border-divider bg-warm-surface p-4 text-xs font-semibold text-warm-ink"
        >
          <div className="flex items-center gap-2">
            <WarningCircleIcon size={18} aria-hidden="true" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={() => void loadList()}
            className="inline-flex min-h-9 items-center gap-1 rounded-field bg-surface px-3 text-warm-ink"
          >
            <ArrowClockwiseIcon size={14} aria-hidden="true" />
            <span>Thử lại</span>
          </button>
        </div>
      )}

      {/* Data Table */}
      <section className="overflow-hidden rounded-card border border-divider bg-surface shadow-card">
        {loading ? (
          <div className="grid gap-2 p-4">
            {[1, 2, 3, 4, 5].map((n) => (
              <div
                key={n}
                className="h-12 animate-pulse rounded-field bg-canvas motion-reduce:animate-none"
              />
            ))}
          </div>
        ) : items.length === 0 ? (
          <div className="grid justify-items-center gap-3 p-10 text-center">
            <p className="text-sm font-semibold text-ink">
              Chưa có nội dung nào khớp với bộ lọc hiện tại.
            </p>
            <Link
              to="/admin/tao-moi"
              className="inline-flex min-h-10 items-center gap-1.5 rounded-field bg-primary px-4 text-xs font-bold text-on-primary"
            >
              <PlusCircleIcon size={16} aria-hidden="true" />
              <span>Tạo nội dung mới</span>
            </Link>
          </div>
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-divider bg-canvas text-[11px] font-semibold text-ink-secondary uppercase">
                    <th className="px-4 py-3">Tên nội dung</th>
                    <th className="px-4 py-3">Loại hình</th>
                    <th className="px-4 py-3">Khu vực</th>
                    <th className="px-4 py-3">Xác minh</th>
                    <th className="px-4 py-3">Xuất bản</th>
                    <th className="px-4 py-3 text-right">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-divider">
                  {items.map((item) => {
                    const isFixture = isTestFixtureTitle(item.title);
                    return (
                      <tr
                        key={item.id}
                        className="transition-colors hover:bg-canvas/70"
                      >
                        <td className="px-4 py-3">
                          <div className="flex flex-wrap items-center gap-2">
                            <Link
                              to={`/admin/noi-dung/${item.id}`}
                              className="font-semibold text-ink hover:text-primary hover:underline"
                            >
                              {item.title}
                            </Link>
                            {isFixture && (
                              <span className="rounded-pill bg-warm-surface px-2 py-0.5 text-[10px] font-semibold text-warm-ink">
                                Dữ liệu kiểm thử
                              </span>
                            )}
                          </div>
                          <p className="mt-0.5 line-clamp-1 text-[11px] text-ink-secondary">
                            {item.summary}
                          </p>
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap text-ink-secondary">
                          {formatKindLabel(item.kind)}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap text-ink-secondary">
                          {areaNames.get(item.areaCode) ?? item.areaCode}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <span
                            className={`inline-flex rounded-pill px-2.5 py-0.5 text-[11px] font-semibold ${
                              item.verification === 'verified'
                                ? 'bg-selection-soft text-primary'
                                : 'border border-divider bg-canvas text-ink-secondary'
                            }`}
                          >
                            {formatVerificationLabel(item.verification)}
                          </span>
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <span
                            className={`inline-flex rounded-pill px-2.5 py-0.5 text-[11px] font-semibold ${
                              item.publication === 'published'
                                ? 'bg-selection-soft text-primary'
                                : 'bg-warm-surface text-warm-ink'
                            }`}
                          >
                            {formatPublicationLabel(item.publication)}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-2">
                            <Link
                              to={`/admin/noi-dung/${item.id}`}
                              className="rounded-field border border-divider bg-surface px-2.5 py-1.5 font-semibold text-primary hover:bg-selection-soft"
                            >
                              Chi tiết
                            </Link>
                            <Link
                              to={`/admin/noi-dung/${item.id}/chinh-sua`}
                              className="inline-flex items-center gap-1 rounded-field border border-divider bg-surface px-2.5 py-1.5 font-semibold text-ink hover:bg-canvas"
                            >
                              <PencilSimpleIcon size={13} aria-hidden="true" />
                              <span>Sửa</span>
                            </Link>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile Compact Rows */}
            <ul className="divide-y divide-divider md:hidden">
              {items.map((item) => {
                const isFixture = isTestFixtureTitle(item.title);
                return (
                  <li key={item.id} className="grid gap-2 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] font-medium text-ink-secondary">
                        {formatKindLabel(item.kind)} ·{' '}
                        {areaNames.get(item.areaCode) ?? item.areaCode}
                      </span>
                      {isFixture && (
                        <span className="rounded-pill bg-warm-surface px-2 py-0.5 text-[10px] font-semibold text-warm-ink">
                          Dữ liệu kiểm thử
                        </span>
                      )}
                    </div>
                    <Link
                      to={`/admin/noi-dung/${item.id}`}
                      className="text-sm font-bold text-ink hover:text-primary"
                    >
                      {item.title}
                    </Link>
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <div className="flex flex-wrap gap-1.5">
                        <span
                          className={`rounded-pill px-2 py-0.5 text-[11px] font-semibold ${
                            item.verification === 'verified'
                              ? 'bg-selection-soft text-primary'
                              : 'border border-divider bg-canvas text-ink-secondary'
                          }`}
                        >
                          {formatVerificationLabel(item.verification)}
                        </span>
                        <span
                          className={`rounded-pill px-2 py-0.5 text-[11px] font-semibold ${
                            item.publication === 'published'
                              ? 'bg-selection-soft text-primary'
                              : 'bg-warm-surface text-warm-ink'
                          }`}
                        >
                          {formatPublicationLabel(item.publication)}
                        </span>
                      </div>
                      <Link
                        to={`/admin/noi-dung/${item.id}`}
                        className="text-xs font-bold text-primary hover:underline"
                      >
                        Mở chi tiết →
                      </Link>
                    </div>
                  </li>
                );
              })}
            </ul>
          </>
        )}

        {/* Pagination */}
        {(page > 1 || hasNextPage) && (
          <nav
            aria-label="Phân trang danh mục"
            className="flex items-center justify-between border-t border-divider bg-canvas px-4 py-3 text-xs"
          >
            <button
              type="button"
              disabled={page <= 1 || loading}
              onClick={() => setPage((p) => p - 1)}
              className="inline-flex min-h-9 items-center gap-1 rounded-field border border-control-border bg-surface px-3 font-semibold text-ink disabled:opacity-40"
            >
              <CaretLeftIcon size={14} aria-hidden="true" />
              <span>Trang trước</span>
            </button>
            <span className="font-medium text-ink-secondary">
              Trang {page}
            </span>
            <button
              type="button"
              disabled={!hasNextPage || loading}
              onClick={() => setPage((p) => p + 1)}
              className="inline-flex min-h-9 items-center gap-1 rounded-field border border-control-border bg-surface px-3 font-semibold text-ink disabled:opacity-40"
            >
              <span>Trang sau</span>
              <CaretRightIcon size={14} aria-hidden="true" />
            </button>
          </nav>
        )}
      </section>
    </div>
  );
}
