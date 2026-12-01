import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router';
import {
  ArrowClockwiseIcon,
  CaretLeftIcon,
  CaretRightIcon,
  CrosshairIcon,
  FunnelIcon,
  ListBulletsIcon,
  MagnifyingGlassIcon,
  MapTrifoldIcon,
  SquaresFourIcon,
  WarningCircleIcon,
  XIcon,
} from '@phosphor-icons/react';
import type { CatalogItem, CatalogListResponse } from '@goease/contracts';
import { fetchDiscoveryItems, fetchDiscoveryMap } from '../api/discovery-api';
import { CatalogGridCard, CompactListItem } from '../components/catalog-cards';
import { DiscoveryMap } from '../components/discovery-map';
import { useDiscoveryMetadata } from '../hooks/use-discovery-metadata';
import {
  defaultSearchFilterState,
  parseSearchFilters,
  toDiscoveryQueryInput,
  toUrlSearchParams,
  type SearchFilterState,
} from '../utils/query-params';

export function SearchPage() {
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const metadata = useDiscoveryMetadata();
  const targetOutingId = searchParams.get('targetOuting') ?? undefined;
  const currentSearchUrl = `${location.pathname}${location.search}`;

  const filters = useMemo(
    () => parseSearchFilters(searchParams),
    [searchParams],
  );
  const [draftQuery, setDraftQuery] = useState(filters.q);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [bbox, setBbox] = useState<string | undefined>(undefined);
  const [gpsNotice, setGpsNotice] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  const [listState, setListState] = useState<
    | {
        status: 'loading';
        data: CatalogListResponse['data'] | null;
        error: null;
      }
    | { status: 'ready'; data: CatalogListResponse['data']; error: null }
    | {
        status: 'error';
        data: CatalogListResponse['data'] | null;
        error: string;
      }
  >({ status: 'loading', data: null, error: null });

  const [mapItems, setMapItems] = useState<CatalogItem[]>([]);
  const [mapMeta, setMapMeta] = useState<{
    total: number;
    hasNextPage: boolean;
    page: number;
  }>({ total: 0, hasNextPage: false, page: 1 });
  const [mapLoading, setMapLoading] = useState(false);
  const [mapError, setMapError] = useState<string | null>(null);
  const mapRequestVersion = useRef(0);
  const mapLoadMoreController = useRef<AbortController | null>(null);

  useEffect(() => {
    setDraftQuery(filters.q);
  }, [filters.q]);

  function updateFilters(patch: Partial<SearchFilterState>, resetPage = true) {
    const next: SearchFilterState = {
      ...filters,
      ...patch,
      page: resetPage ? 1 : (patch.page ?? filters.page),
    };
    if (next.cost === 'unknown') {
      next.minPrice = '';
      next.maxPrice = '';
    }
    if (next.when !== 'custom') {
      next.from = '';
      next.to = '';
    }
    setBbox(undefined);
    const nextParams = toUrlSearchParams(next);
    if (targetOutingId) nextParams.set('targetOuting', targetOutingId);
    setSearchParams(nextParams);
  }

  useEffect(() => {
    if (filters.view === 'map') return;
    const controller = new AbortController();
    setListState((prev) => ({
      status: 'loading',
      data: prev.data,
      error: null,
    }));
    const query = toDiscoveryQueryInput(filters);
    void fetchDiscoveryItems(query, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) {
          setListState({ status: 'ready', data, error: null });
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setListState((prev) => ({
            status: 'error',
            data: prev.data,
            error:
              'Không thể tải danh sách kết quả. Kiểm tra bộ lọc hoặc kết nối và thử lại.',
          }));
        }
      });
    return () => controller.abort();
  }, [filters, attempt]);

  useEffect(() => {
    mapRequestVersion.current += 1;
    mapLoadMoreController.current?.abort();
    if (filters.view !== 'map') return;
    const controller = new AbortController();
    setMapLoading(true);
    setMapError(null);
    const query = {
      ...toDiscoveryQueryInput(filters),
      page: '1',
      pageSize: '50',
      ...(bbox ? { bbox } : {}),
    };
    void fetchDiscoveryMap(query, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) {
          setMapItems(data.items);
          setMapMeta({
            total: data.total,
            hasNextPage: data.hasNextPage,
            page: data.page,
          });
          setMapLoading(false);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setMapError('Không thể tải dữ liệu bản đồ. Vui lòng thử lại.');
          setMapLoading(false);
        }
      });
    return () => {
      controller.abort();
      mapLoadMoreController.current?.abort();
    };
  }, [filters, bbox, attempt]);

  async function handleLoadMoreMap() {
    if (!mapMeta.hasNextPage || mapLoading) return;
    setMapLoading(true);
    setMapError(null);
    const nextPage = mapMeta.page + 1;
    const controller = new AbortController();
    mapLoadMoreController.current = controller;
    const requestVersion = mapRequestVersion.current;
    try {
      const data = await fetchDiscoveryMap(
        {
          ...toDiscoveryQueryInput(filters),
          page: String(nextPage),
          pageSize: '50',
          ...(bbox ? { bbox } : {}),
        },
        controller.signal,
      );
      if (
        controller.signal.aborted ||
        requestVersion !== mapRequestVersion.current
      )
        return;
      setMapItems((prev) => {
        const seen = new Set(prev.map((i) => i.id));
        const merged = [...prev];
        for (const item of data.items) {
          if (!seen.has(item.id)) merged.push(item);
        }
        return merged;
      });
      setMapMeta({
        total: data.total,
        hasNextPage: data.hasNextPage,
        page: data.page,
      });
    } catch {
      if (
        !controller.signal.aborted &&
        requestVersion === mapRequestVersion.current
      ) {
        setMapError('Không thể tải thêm điểm trên bản đồ.');
      }
    } finally {
      if (
        !controller.signal.aborted &&
        requestVersion === mapRequestVersion.current
      ) {
        setMapLoading(false);
      }
    }
  }

  const categoryNames = useMemo(() => {
    const map = new Map<string, string>();
    if (metadata.data) {
      for (const c of metadata.data.categories) map.set(c.code, c.name);
    }
    return map;
  }, [metadata.data]);

  function handleSearchSubmit(event: FormEvent) {
    event.preventDefault();
    updateFilters({ q: draftQuery });
  }

  function handleRequestGps() {
    if (!navigator.geolocation) {
      setGpsNotice(
        'Trình duyệt không hỗ trợ định vị. Hãy chọn khu vực thủ công.',
      );
      return;
    }
    setGpsNotice('Đang xin vị trí hiện tại…');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGpsNotice(null);
        updateFilters({
          latitude: Number(pos.coords.latitude.toFixed(6)),
          longitude: Number(pos.coords.longitude.toFixed(6)),
          sort: 'distance',
        });
      },
      () => {
        setGpsNotice(
          'Không lấy được GPS. Bạn vẫn có thể lọc theo khu vực Cần Thơ.',
        );
      },
      { enableHighAccuracy: false, timeout: 8000 },
    );
  }

  const activeFilterCount = [
    filters.area,
    filters.category,
    filters.audience,
    filters.kind,
    filters.cost,
    filters.minPrice,
    filters.maxPrice,
    filters.when !== 'any' ? filters.when : '',
    filters.eventState !== 'upcoming' ? filters.eventState : '',
    filters.latitude !== undefined ? 'gps' : '',
  ].filter(Boolean).length;

  useEffect(() => {
    if (!filtersOpen) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') setFiltersOpen(false);
    }
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [filtersOpen]);

  const activeChips: Array<{ key: string; label: string; onClear: () => void }> =
    [];
  if (filters.q) {
    activeChips.push({
      key: 'q',
      label: `Từ khóa: "${filters.q}"`,
      onClear: () => updateFilters({ q: '' }),
    });
  }
  if (filters.area) {
    const areaLabel =
      metadata.data?.areas.find((a) => a.code === filters.area)?.name ??
      filters.area;
    activeChips.push({
      key: 'area',
      label: `Khu vực: ${areaLabel}`,
      onClear: () => updateFilters({ area: '' }),
    });
  }
  if (filters.category) {
    activeChips.push({
      key: 'category',
      label: `Danh mục: ${categoryNames.get(filters.category) ?? filters.category}`,
      onClear: () => updateFilters({ category: '' }),
    });
  }
  if (filters.audience) {
    const audLabel =
      metadata.data?.audiences.find((a) => a.code === filters.audience)?.name ??
      filters.audience;
    activeChips.push({
      key: 'audience',
      label: `Đi cùng: ${audLabel}`,
      onClear: () => updateFilters({ audience: '' }),
    });
  }
  if (filters.kind) {
    const kindLabels: Record<string, string> = {
      place: 'Địa điểm',
      experience: 'Trải nghiệm',
      event: 'Sự kiện',
    };
    activeChips.push({
      key: 'kind',
      label: `Loại: ${kindLabels[filters.kind] ?? filters.kind}`,
      onClear: () => updateFilters({ kind: '' }),
    });
  }
  if (filters.when !== 'any') {
    const whenLabels: Record<string, string> = {
      today: 'Hôm nay',
      weekend: 'Cuối tuần',
      custom: 'Tùy chọn ngày',
    };
    activeChips.push({
      key: 'when',
      label: `Thời gian: ${whenLabels[filters.when] ?? filters.when}`,
      onClear: () => updateFilters({ when: 'any', from: '', to: '' }),
    });
  }
  if (filters.cost) {
    const costLabels: Record<string, string> = {
      free: 'Miễn phí',
      known: 'Có giá cụ thể',
      unknown: 'Chưa rõ giá',
    };
    activeChips.push({
      key: 'cost',
      label: `Chi phí: ${costLabels[filters.cost] ?? filters.cost}`,
      onClear: () => updateFilters({ cost: '', minPrice: '', maxPrice: '' }),
    });
  }

  const filterForm = (
    <div className="grid gap-4 rounded-card border border-divider bg-surface p-4 shadow-card">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-extrabold text-ink">Bộ lọc khám phá</h2>
        {activeFilterCount > 0 && (
          <button
            type="button"
            onClick={() => {
              const nextParams = toUrlSearchParams({
                ...defaultSearchFilterState,
                view: filters.view,
              });
              if (targetOutingId) {
                nextParams.set('targetOuting', targetOutingId);
              }
              setSearchParams(nextParams);
            }}
            className="text-xs font-bold text-primary hover:underline"
          >
            Xóa bộ lọc ({activeFilterCount})
          </button>
        )}
      </div>

      {/* Area */}
      <label className="grid gap-1 text-xs font-bold text-ink">
        <span>Khu vực</span>
        <select
          value={filters.area}
          onChange={(e) => updateFilters({ area: e.target.value })}
          className="min-h-10 rounded-field border border-control-border bg-surface px-3 font-control text-xs text-ink"
        >
          <option value="">Tất cả khu vực</option>
          {(metadata.data?.areas ?? []).map((a) => (
            <option key={a.code} value={a.code}>
              {a.name}
            </option>
          ))}
        </select>
      </label>

      {/* Kind */}
      <label className="grid gap-1 text-xs font-bold text-ink">
        <span>Loại hình</span>
        <select
          value={filters.kind}
          onChange={(e) =>
            updateFilters({
              kind: e.target.value as SearchFilterState['kind'],
            })
          }
          className="min-h-10 rounded-field border border-control-border bg-surface px-3 font-control text-xs text-ink"
        >
          <option value="">Tất cả loại hình</option>
          <option value="place">Địa điểm</option>
          <option value="experience">Trải nghiệm</option>
          <option value="event">Sự kiện</option>
        </select>
      </label>

      {/* Category */}
      <label className="grid gap-1 text-xs font-bold text-ink">
        <span>Danh mục</span>
        <select
          value={filters.category}
          onChange={(e) => updateFilters({ category: e.target.value })}
          className="min-h-10 rounded-field border border-control-border bg-surface px-3 font-control text-xs text-ink"
        >
          <option value="">Tất cả danh mục</option>
          {(metadata.data?.categories ?? []).map((c) => (
            <option key={c.code} value={c.code}>
              {c.name}
            </option>
          ))}
        </select>
      </label>

      {/* Audience */}
      <label className="grid gap-1 text-xs font-bold text-ink">
        <span>Nhóm đi cùng</span>
        <select
          value={filters.audience}
          onChange={(e) => updateFilters({ audience: e.target.value })}
          className="min-h-10 rounded-field border border-control-border bg-surface px-3 font-control text-xs text-ink"
        >
          <option value="">Tất cả</option>
          {(metadata.data?.audiences ?? []).map((a) => (
            <option key={a.code} value={a.code}>
              {a.name}
            </option>
          ))}
        </select>
      </label>

      {/* Cost */}
      <div className="grid gap-2">
        <label className="grid gap-1 text-xs font-bold text-ink">
          <span>Chi phí</span>
          <select
            value={filters.cost}
            onChange={(e) =>
              updateFilters({
                cost: e.target.value as SearchFilterState['cost'],
              })
            }
            className="min-h-10 rounded-field border border-control-border bg-surface px-3 font-control text-xs text-ink"
          >
            <option value="">Mọi mức giá</option>
            <option value="free">Miễn phí</option>
            <option value="known">Có giá cụ thể</option>
            <option value="unknown">Chưa rõ giá</option>
          </select>
        </label>

        {filters.cost !== 'unknown' && (
          <div className="grid grid-cols-2 gap-2">
            <input
              type="number"
              min={0}
              placeholder="Từ (VND)"
              aria-label="Giá tối thiểu VND"
              value={filters.minPrice}
              onChange={(e) => updateFilters({ minPrice: e.target.value })}
              className="min-h-10 rounded-field border border-control-border bg-surface px-2.5 text-xs text-ink"
            />
            <input
              type="number"
              min={0}
              placeholder="Đến (VND)"
              aria-label="Giá tối đa VND"
              value={filters.maxPrice}
              onChange={(e) => updateFilters({ maxPrice: e.target.value })}
              className="min-h-10 rounded-field border border-control-border bg-surface px-2.5 text-xs text-ink"
            />
          </div>
        )}
      </div>

      {/* When */}
      <div className="grid gap-2">
        <label className="grid gap-1 text-xs font-bold text-ink">
          <span>Thời gian</span>
          <select
            value={filters.when}
            onChange={(e) =>
              updateFilters({
                when: e.target.value as SearchFilterState['when'],
              })
            }
            className="min-h-10 rounded-field border border-control-border bg-surface px-3 font-control text-xs text-ink"
          >
            <option value="any">Bất kỳ</option>
            <option value="today">Hôm nay (theo lịch ngày)</option>
            <option value="weekend">Cuối tuần (Thứ 7 – Chủ nhật)</option>
            <option value="custom">Tùy chọn khoảng ngày</option>
          </select>
        </label>

        {filters.when === 'custom' && (
          <div className="grid gap-2">
            <input
              type="datetime-local"
              aria-label="Từ thời điểm"
              value={filters.from.replace('+07:00', '')}
              onChange={(e) =>
                updateFilters({
                  from: e.target.value ? `${e.target.value}:00+07:00` : '',
                })
              }
              className="min-h-10 rounded-field border border-control-border bg-surface px-2.5 text-xs text-ink"
            />
            <input
              type="datetime-local"
              aria-label="Đến thời điểm"
              value={filters.to.replace('+07:00', '')}
              onChange={(e) =>
                updateFilters({
                  to: e.target.value ? `${e.target.value}:00+07:00` : '',
                })
              }
              className="min-h-10 rounded-field border border-control-border bg-surface px-2.5 text-xs text-ink"
            />
          </div>
        )}
      </div>

      {/* Event State */}
      <label className="grid gap-1 text-xs font-bold text-ink">
        <span>Trạng thái sự kiện</span>
        <select
          value={filters.eventState}
          onChange={(e) =>
            updateFilters({
              eventState: e.target.value as SearchFilterState['eventState'],
            })
          }
          className="min-h-10 rounded-field border border-control-border bg-surface px-3 font-control text-xs text-ink"
        >
          <option value="upcoming">Sắp & đang diễn ra (mặc định)</option>
          <option value="past">Đã kết thúc / Đã hủy</option>
          <option value="all">Tất cả sự kiện</option>
        </select>
      </label>

      {/* GPS / Nearby */}
      <div className="grid gap-2 border-t border-divider pt-3">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-bold text-ink">Vị trí của bạn</span>
          {filters.latitude !== undefined && (
            <button
              type="button"
              onClick={() =>
                updateFilters({
                  latitude: undefined,
                  longitude: undefined,
                  radiusMeters: undefined,
                  sort: filters.sort === 'distance' ? 'recent' : filters.sort,
                })
              }
              className="inline-flex items-center gap-1 text-xs font-bold text-warm-ink hover:underline"
            >
              <XIcon size={12} aria-hidden="true" />
              <span>Bỏ GPS</span>
            </button>
          )}
        </div>
        <button
          type="button"
          onClick={handleRequestGps}
          className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-field border border-control-border bg-surface px-3 text-xs font-bold text-primary hover:bg-selection-soft"
        >
          <CrosshairIcon size={15} aria-hidden="true" />
          <span>Gần tôi (xin GPS)</span>
        </button>
        {filters.latitude !== undefined && (
          <label className="grid gap-1 text-xs font-medium text-ink-secondary">
            <span>Bán kính (mét)</span>
            <select
              value={filters.radiusMeters ?? ''}
              onChange={(e) =>
                updateFilters({
                  radiusMeters: e.target.value
                    ? Number(e.target.value)
                    : undefined,
                })
              }
              className="min-h-9 rounded-field border border-control-border bg-surface px-2.5 text-xs text-ink"
            >
              <option value="">Không giới hạn bán kính</option>
              <option value="2000">Trong 2 km</option>
              <option value="5000">Trong 5 km</option>
              <option value="10000">Trong 10 km</option>
              <option value="25000">Trong 25 km</option>
            </select>
          </label>
        )}
        {gpsNotice && (
          <p className="text-[11px] leading-relaxed text-ink-secondary">
            {gpsNotice}
          </p>
        )}
      </div>
    </div>
  );

  return (
    <div className="grid gap-4">
      {targetOutingId && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-2 rounded-card border border-primary/40 bg-selection-soft px-4 py-3 text-xs text-primary"
        >
          <span className="font-semibold">
            Đang chọn địa điểm để thêm vào kèo đã lưu của bạn.
          </span>
          <Link
            to={`/di-choi/${encodeURIComponent(targetOutingId)}`}
            className="font-bold underline"
          >
            ← Quay lại kèo
          </Link>
        </div>
      )}

      {/* Header + Search + View Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link
            to="/"
            className="text-xs font-bold text-primary hover:underline"
          >
            ← Về Khám phá
          </Link>
          <h1 className="mt-1 text-section text-ink">Tìm kiếm &amp; Bộ lọc</h1>
        </div>

        {/* View Mode Switcher: List (default), Grid, Map */}
        <div
          className="inline-flex rounded-field bg-switch-track p-1"
          role="group"
          aria-label="Chế độ hiển thị"
        >
          <button
            type="button"
            aria-pressed={filters.view === 'list'}
            onClick={() => updateFilters({ view: 'list' }, false)}
            className={`inline-flex min-h-9 items-center gap-1.5 rounded-switch-tab px-3 text-xs font-bold transition-colors ${
              filters.view === 'list'
                ? 'bg-primary text-on-primary shadow-sm'
                : 'text-ink-secondary hover:text-ink'
            }`}
          >
            <ListBulletsIcon size={16} aria-hidden="true" />
            <span>Danh sách</span>
          </button>
          <button
            type="button"
            aria-pressed={filters.view === 'grid'}
            onClick={() => updateFilters({ view: 'grid' }, false)}
            className={`inline-flex min-h-9 items-center gap-1.5 rounded-switch-tab px-3 text-xs font-bold transition-colors ${
              filters.view === 'grid'
                ? 'bg-primary text-on-primary shadow-sm'
                : 'text-ink-secondary hover:text-ink'
            }`}
          >
            <SquaresFourIcon size={16} aria-hidden="true" />
            <span>Lưới</span>
          </button>
          <button
            type="button"
            aria-pressed={filters.view === 'map'}
            onClick={() => updateFilters({ view: 'map' }, false)}
            className={`inline-flex min-h-9 items-center gap-1.5 rounded-switch-tab px-3 text-xs font-bold transition-colors ${
              filters.view === 'map'
                ? 'bg-primary text-on-primary shadow-sm'
                : 'text-ink-secondary hover:text-ink'
            }`}
          >
            <MapTrifoldIcon size={16} aria-hidden="true" />
            <span>Bản đồ</span>
          </button>
        </div>
      </div>

      {/* Search bar + Sort + Mobile Filter Toggle */}
      <div className="flex flex-wrap items-center gap-2">
        <form
          onSubmit={handleSearchSubmit}
          className="flex min-w-[220px] flex-1 gap-2"
        >
          <div className="relative flex-1">
            <MagnifyingGlassIcon
              size={18}
              aria-hidden="true"
              className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-control-border"
            />
            <input
              type="search"
              value={draftQuery}
              onChange={(e) => setDraftQuery(e.target.value)}
              placeholder="Tìm kiếm (khớp dấu tiếng Việt)…"
              aria-label="Từ khóa tìm kiếm"
              className="min-h-11 w-full rounded-field border border-control-border bg-surface pr-3 pl-9 font-control text-sm text-ink placeholder:text-ink-secondary/60 focus:border-primary focus:outline-none"
            />
          </div>
          <button type="submit" className="action-button shrink-0">
            Tìm
          </button>
        </form>

        <select
          aria-label="Sắp xếp theo"
          value={filters.sort}
          onChange={(e) =>
            updateFilters({
              sort: e.target.value as SearchFilterState['sort'],
            })
          }
          className="min-h-11 rounded-field border border-control-border bg-surface px-3 font-control text-xs text-ink"
        >
          <option value="recent">Cập nhật gần nhất</option>
          <option value="title">Tên A–Z</option>
          <option value="price_asc">Giá tăng dần</option>
          <option value="soonest">Sắp diễn ra</option>
          {filters.latitude !== undefined && (
            <option value="distance">Gần tôi nhất</option>
          )}
        </select>

        <button
          type="button"
          onClick={() => setFiltersOpen((o) => !o)}
          aria-expanded={filtersOpen}
          className="inline-flex min-h-11 items-center gap-1.5 rounded-field border border-control-border bg-surface px-3.5 text-xs font-bold text-ink lg:hidden"
        >
          <FunnelIcon size={16} aria-hidden="true" />
          <span>
            Bộ lọc{activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}
          </span>
        </button>
      </div>

      {/* Active Filter Chips */}
      {activeChips.length > 0 && (
        <div
          aria-label="Bộ lọc đang áp dụng"
          className="flex flex-wrap items-center gap-1.5"
        >
          {activeChips.map((chip) => (
            <button
              key={chip.key}
              type="button"
              onClick={chip.onClear}
              className="inline-flex min-h-8 items-center gap-1.5 rounded-pill border border-primary/25 bg-selection-soft px-3 text-xs font-semibold text-primary transition-colors hover:bg-primary hover:text-on-primary"
            >
              <span>{chip.label}</span>
              <XIcon size={12} aria-hidden="true" />
            </button>
          ))}
        </div>
      )}

      {/* Main Content Split: Desktop Sticky Filter Sidebar + Results */}
      <div className="grid gap-6 lg:grid-cols-[290px_minmax(0,1fr)] lg:items-start">
        <aside className="hidden lg:sticky lg:top-24 lg:block">
          {filterForm}
        </aside>

        {/* Mobile Filter Sheet */}
        {filtersOpen && (
          <div
            className="fixed inset-0 z-40 flex items-end bg-hero-media/60 lg:hidden"
            role="dialog"
            aria-modal="true"
            aria-label="Bộ lọc khám phá"
            onClick={(e) => {
              if (e.target === e.currentTarget) setFiltersOpen(false);
            }}
          >
            <div className="max-h-[85vh] w-full overflow-y-auto rounded-t-hero bg-canvas p-4 pb-8 shadow-xl">
              <div className="mb-3 flex items-center justify-between">
                <span className="text-sm font-extrabold text-ink">
                  Bộ lọc tìm kiếm
                </span>
                <button
                  type="button"
                  onClick={() => setFiltersOpen(false)}
                  className="inline-flex min-h-9 items-center gap-1 rounded-field bg-primary px-3.5 text-xs font-bold text-on-primary"
                >
                  <span>Xem kết quả</span>
                </button>
              </div>
              {filterForm}
            </div>
          </div>
        )}

        <div className="grid gap-4">
          {filters.view === 'map' ? (
            <>
              {mapError && (
                <div
                  role="alert"
                  className="flex flex-wrap items-center justify-between gap-2 rounded-card bg-warm-surface p-3.5 text-xs text-warm-ink"
                >
                  <span>{mapError}</span>
                  <button
                    type="button"
                    onClick={() => setAttempt((n) => n + 1)}
                    className="font-bold underline"
                  >
                    Thử lại
                  </button>
                </div>
              )}
              <DiscoveryMap
                items={mapItems}
                total={mapMeta.total}
                hasNextPage={mapMeta.hasNextPage}
                loadingMore={mapLoading}
                targetOutingId={targetOutingId}
                backTo={currentSearchUrl}
                onLoadMore={handleLoadMoreMap}
                onSearchBbox={(nextBbox) => setBbox(nextBbox)}
              />
            </>
          ) : (
            <>
              {listState.status === 'error' && (
                <div
                  role="alert"
                  className="flex flex-wrap items-center justify-between gap-3 rounded-card border border-divider bg-warm-surface p-4 text-sm text-warm-ink"
                >
                  <div className="flex items-center gap-2">
                    <WarningCircleIcon size={20} aria-hidden="true" />
                    <span>{listState.error}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setAttempt((n) => n + 1)}
                    className="inline-flex min-h-10 items-center gap-1.5 rounded-field bg-surface px-3.5 text-xs font-bold text-warm-ink"
                  >
                    <ArrowClockwiseIcon size={15} aria-hidden="true" />
                    <span>Thử lại</span>
                  </button>
                </div>
              )}

              {listState.status === 'loading' && !listState.data ? (
                <div className="grid gap-3">
                  {[1, 2, 3, 4].map((n) => (
                    <div
                      key={n}
                      className="h-28 animate-pulse rounded-card border border-divider bg-surface motion-reduce:animate-none"
                    />
                  ))}
                </div>
              ) : listState.data ? (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-secondary">
                    <p>
                      Tìm thấy{' '}
                      <strong className="text-ink">
                        {listState.data.total}
                      </strong>{' '}
                      kết quả · Trang{' '}
                      <strong className="text-ink">
                        {listState.data.page}
                      </strong>
                    </p>
                    {filters.when !== 'any' && (
                      <p className="text-[11px]">
                        Bộ lọc ngày kiểm tra giao lịch, không đồng nghĩa đang mở
                        cửa.
                      </p>
                    )}
                  </div>

                  {listState.data.items.length === 0 ? (
                    <div className="grid justify-items-center gap-3 rounded-card border border-divider bg-surface p-8 text-center">
                      <p className="text-sm font-bold text-ink">
                        {filters.when === 'weekend'
                          ? 'Chưa có địa điểm hoặc sự kiện nào được xác nhận lịch cuối tuần.'
                          : filters.when === 'today'
                            ? 'Chưa có địa điểm hoặc sự kiện nào được xác nhận lịch hôm nay.'
                            : 'Không có kết quả phù hợp với bộ lọc hiện tại.'}
                      </p>
                      <p className="max-w-md text-xs leading-relaxed text-ink-secondary">
                        Một số thông tin về giá vé hoặc lịch mở cửa theo ngày
                        hiện chưa có trong dữ liệu nguồn mở. Bạn có thể bỏ lọc
                        thời gian để xem tất cả địa điểm hiện có.
                      </p>
                      <div className="flex flex-wrap justify-center gap-2.5">
                        {filters.when !== 'any' && (
                          <button
                            type="button"
                            onClick={() =>
                              updateFilters({ when: 'any', from: '', to: '' })
                            }
                            className="action-button"
                          >
                            Xem tất cả địa điểm
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            const nextParams = toUrlSearchParams({
                              ...defaultSearchFilterState,
                              view: filters.view,
                            });
                            if (targetOutingId) {
                              nextParams.set('targetOuting', targetOutingId);
                            }
                            setSearchParams(nextParams);
                          }}
                          className={
                            filters.when !== 'any'
                              ? 'inline-flex min-h-11 items-center justify-center rounded-field border border-control-border bg-surface px-4 font-control text-control text-ink hover:bg-canvas'
                              : 'action-button'
                          }
                        >
                          Đặt lại toàn bộ bộ lọc
                        </button>
                      </div>
                    </div>
                  ) : filters.view === 'grid' ? (
                    <div className="grid gap-3.5 sm:grid-cols-2 xl:grid-cols-3">
                      {listState.data.items.map((item) => (
                        <CatalogGridCard
                          key={item.id}
                          item={item}
                          categoryNames={categoryNames}
                          targetOutingId={targetOutingId}
                          backTo={currentSearchUrl}
                        />
                      ))}
                    </div>
                  ) : (
                    <div className="grid gap-2.5">
                      {listState.data.items.map((item) => (
                        <CompactListItem
                          key={item.id}
                          item={item}
                          categoryNames={categoryNames}
                          targetOutingId={targetOutingId}
                          backTo={currentSearchUrl}
                        />
                      ))}
                    </div>
                  )}

                  {/* Real Pagination */}
                  {(listState.data.page > 1 || listState.data.hasNextPage) && (
                    <nav
                      aria-label="Phân trang kết quả"
                      className="flex items-center justify-between gap-3 border-t border-divider pt-4"
                    >
                      <button
                        type="button"
                        disabled={listState.data.page <= 1}
                        onClick={() =>
                          updateFilters({ page: filters.page - 1 }, false)
                        }
                        className="inline-flex min-h-10 items-center gap-1 rounded-field border border-control-border bg-surface px-3.5 text-xs font-bold text-ink disabled:opacity-40"
                      >
                        <CaretLeftIcon size={15} aria-hidden="true" />
                        <span>Trang trước</span>
                      </button>
                      <span className="text-xs font-semibold text-ink-secondary">
                        Trang {listState.data.page}
                      </span>
                      <button
                        type="button"
                        disabled={!listState.data.hasNextPage}
                        onClick={() =>
                          updateFilters({ page: filters.page + 1 }, false)
                        }
                        className="inline-flex min-h-10 items-center gap-1 rounded-field border border-control-border bg-surface px-3.5 text-xs font-bold text-ink disabled:opacity-40"
                      >
                        <span>Trang sau</span>
                        <CaretRightIcon size={15} aria-hidden="true" />
                      </button>
                    </nav>
                  )}
                </>
              ) : null}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
