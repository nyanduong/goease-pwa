import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import {
  ArrowClockwiseIcon,
  ArrowRightIcon,
  BookmarkSimpleIcon,
  CalendarBlankIcon,
  CompassIcon,
  CrosshairIcon,
  ForkKnifeIcon,
  MagnifyingGlassIcon,
  MapPinIcon,
  SparkleIcon,
  StorefrontIcon,
  TreeIcon,
  UsersIcon,
  WarningCircleIcon,
  WavesIcon,
} from '@phosphor-icons/react';
import type { DiscoveryFeed } from '@goease/contracts';
import { fetchDiscoveryFeed } from '../api/discovery-api';
import { CatalogGridCard } from '../components/catalog-cards';
import { useDiscoveryMetadata } from '../hooks/use-discovery-metadata';
import { getCategoryTone } from '../utils/format-discovery';

const categoryIcons: Record<string, typeof CompassIcon> = {
  'am-thuc': ForkKnifeIcon,
  'cho-dia-phuong': StorefrontIcon,
  'song-nuoc': WavesIcon,
  'su-kien': CalendarBlankIcon,
  'thien-nhien': TreeIcon,
  'van-hoa': CompassIcon,
};

export function DiscoverPage() {
  const navigate = useNavigate();
  const metadata = useDiscoveryMetadata();
  const [contextMode, setContextMode] = useState<'nearby' | 'destination'>(
    'nearby',
  );
  const [area, setArea] = useState('can-tho');
  const [audience, setAudience] = useState('');
  const [searchText, setSearchText] = useState('');
  const [gpsStatus, setGpsStatus] = useState<string | null>(null);

  const [feedState, setFeedState] = useState<
    | { status: 'loading'; data: DiscoveryFeed | null; error: null }
    | { status: 'ready'; data: DiscoveryFeed; error: null }
    | { status: 'error'; data: DiscoveryFeed | null; error: string }
  >({ status: 'loading', data: null, error: null });
  const [feedAttempt, setFeedAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setFeedState((prev) => ({
      status: 'loading',
      data: prev.data,
      error: null,
    }));
    void fetchDiscoveryFeed(
      { area, audience: audience || undefined },
      controller.signal,
    )
      .then((data) => {
        if (!controller.signal.aborted) {
          setFeedState({ status: 'ready', data, error: null });
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setFeedState((prev) => ({
            status: 'error',
            data: prev.data,
            error:
              'Không thể tải bảng tin khám phá từ máy chủ. Vui lòng thử lại.',
          }));
        }
      });
    return () => controller.abort();
  }, [area, audience, feedAttempt]);

  const categoryNames = useMemo(() => {
    const map = new Map<string, string>();
    if (metadata.data) {
      for (const cat of metadata.data.categories) {
        map.set(cat.code, cat.name);
      }
    }
    return map;
  }, [metadata.data]);

  const activeAreaName =
    metadata.data?.areas.find((a) => a.code === area)?.name ?? 'Cần Thơ';

  function handleSearchSubmit(event: FormEvent) {
    event.preventDefault();
    const params = new URLSearchParams();
    if (searchText.trim()) params.set('q', searchText.trim());
    if (area) params.set('area', area);
    if (audience) params.set('audience', audience);
    navigate(`/tim-kiem?${params.toString()}`);
  }

  function handleRequestGps() {
    if (!navigator.geolocation) {
      setGpsStatus('Trình duyệt không hỗ trợ định vị. Hãy chọn khu vực thủ công.');
      return;
    }
    setGpsStatus('Đang xác định vị trí của bạn…');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const params = new URLSearchParams();
        params.set('latitude', pos.coords.latitude.toFixed(6));
        params.set('longitude', pos.coords.longitude.toFixed(6));
        params.set('sort', 'distance');
        if (area) params.set('area', area);
        navigate(`/tim-kiem?${params.toString()}`);
      },
      () => {
        setGpsStatus(
          'Không thể lấy vị trí (quyền định vị bị từ chối hoặc không khả dụng). Bạn vẫn có thể khám phá theo khu vực.',
        );
      },
      { enableHighAccuracy: false, timeout: 8000 },
    );
  }

  return (
    <div className="grid gap-5">
      {/* Context Switch + Area selector */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          className="grid w-full grid-cols-2 gap-1 rounded-field bg-switch-track p-1 sm:w-auto sm:min-w-[300px]"
          role="tablist"
          aria-label="Ngữ cảnh khám phá"
        >
          <button
            type="button"
            role="tab"
            aria-selected={contextMode === 'nearby'}
            onClick={() => setContextMode('nearby')}
            className={`min-h-10 rounded-switch-tab px-3 text-center text-control transition-colors duration-200 ${
              contextMode === 'nearby'
                ? 'bg-primary text-on-primary shadow-sm'
                : 'text-ink-secondary hover:text-ink'
            }`}
          >
            Gần mình
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={contextMode === 'destination'}
            onClick={() => setContextMode('destination')}
            className={`min-h-10 rounded-switch-tab px-3 text-center text-control transition-colors duration-200 ${
              contextMode === 'destination'
                ? 'bg-primary text-on-primary shadow-sm'
                : 'text-ink-secondary hover:text-ink'
            }`}
          >
            Khám phá điểm đến
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {contextMode === 'nearby' && (
            <button
              type="button"
              onClick={handleRequestGps}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-field border border-control-border bg-surface px-3 text-control text-primary hover:bg-selection-soft"
            >
              <CrosshairIcon size={16} aria-hidden="true" />
              <span>Tìm quanh tôi</span>
            </button>
          )}
          <label className="inline-flex min-h-10 items-center gap-2 rounded-field border border-control-border bg-surface px-3 text-control text-ink">
            <span className="size-2 rounded-pill bg-primary" aria-hidden="true" />
            <span className="sr-only">Chọn khu vực</span>
            <select
              aria-label="Khu vực"
              value={area}
              onChange={(e) => setArea(e.target.value)}
              className="bg-transparent font-control text-control text-ink focus:outline-none"
            >
              {metadata.data ? (
                metadata.data.areas.map((a) => (
                  <option key={a.code} value={a.code}>
                    {a.name}
                  </option>
                ))
              ) : (
                <option value="can-tho">Cần Thơ</option>
              )}
            </select>
          </label>
        </div>
      </div>

      {gpsStatus && (
        <div
          role="status"
          className="rounded-field border border-divider bg-surface px-3.5 py-2.5 text-xs font-medium text-ink-secondary"
        >
          {gpsStatus}
        </div>
      )}

      {/* Hero E2 — River Night Weekend */}
      <section className="foundation-hero" aria-labelledby="discover-hero-title">
        <div className="hero-art">
          <img
            src="/brand/e2-river-night.svg"
            alt=""
            width="358"
            height="125"
          />
          <span>Minh họa tạm</span>
        </div>
        <div className="hero-copy">
          <p className="hero-region inline-flex items-center gap-1.5">
            <MapPinIcon size={14} weight="fill" aria-hidden="true" />
            <span>{activeAreaName}</span>
          </p>
          <h1 id="discover-hero-title" className="hero-title">
            Khám phá {activeAreaName} đáng tin cậy
          </h1>
          <p>
            Địa điểm, trải nghiệm và sự kiện bản địa được đối chiếu từ nguồn mở
            rõ ràng. Xem ngay mà không cần đăng nhập.
          </p>
        </div>
      </section>

      {/* Search + Quick Filters */}
      <section aria-label="Tìm kiếm nhanh" className="grid gap-3">
        <form onSubmit={handleSearchSubmit} className="flex gap-2">
          <div className="relative flex-1">
            <MagnifyingGlassIcon
              size={18}
              aria-hidden="true"
              className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-control-border"
            />
            <input
              type="search"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder="Tìm bến Ninh Kiều, chợ nổi, bảo tàng…"
              aria-label="Tìm kiếm địa điểm, trải nghiệm hoặc sự kiện"
              className="min-h-11 w-full rounded-field border border-control-border bg-surface pr-3.5 pl-10 font-control text-sm text-ink shadow-card placeholder:text-ink-secondary/70 focus:border-primary focus:outline-none"
            />
          </div>
          <button type="submit" className="action-button shrink-0">
            Tìm
          </button>
        </form>

        <div className="grid grid-cols-4 gap-1.5 sm:flex sm:flex-wrap sm:gap-2">
          <Link
            to={`/tim-kiem?area=${encodeURIComponent(area)}`}
            className="flex min-h-11 items-center justify-center rounded-pill bg-primary px-2 text-center text-xs font-bold text-on-primary shadow-sm sm:px-4"
          >
            Tất cả
          </Link>
          <Link
            to={`/tim-kiem?area=${encodeURIComponent(area)}&when=today`}
            className="flex min-h-11 items-center justify-center rounded-pill border border-divider bg-surface px-2 text-center text-xs font-bold text-ink shadow-card hover:border-primary/40 sm:px-4"
          >
            Hôm nay
          </Link>
          <Link
            to={`/tim-kiem?area=${encodeURIComponent(area)}&when=weekend`}
            className="flex min-h-11 items-center justify-center rounded-pill border border-divider bg-surface px-2 text-center text-xs font-bold text-ink shadow-card hover:border-primary/40 sm:px-4"
          >
            Cuối tuần
          </Link>
          <Link
            to={`/tim-kiem?area=${encodeURIComponent(area)}&cost=free`}
            className="flex min-h-11 items-center justify-center rounded-pill border border-divider bg-surface px-2 text-center text-xs font-bold text-ink shadow-card hover:border-primary/40 sm:px-4"
          >
            Miễn phí
          </Link>
        </div>
      </section>

      {/* Categories Grid */}
      <section aria-labelledby="categories-heading" className="grid gap-3">
        <div className="flex items-center justify-between gap-2">
          <h2 id="categories-heading" className="section-title">
            Danh mục khám phá
          </h2>
          <Link
            to={`/tim-kiem?area=${encodeURIComponent(area)}&view=map`}
            className="inline-flex items-center gap-1 text-control text-primary hover:underline"
          >
            <span>Xem bản đồ</span>
            <ArrowRightIcon size={14} aria-hidden="true" />
          </Link>
        </div>

        {metadata.status === 'error' ? (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-card border border-divider bg-warm-surface p-3.5 text-xs text-warm-ink">
            <span>{metadata.error}</span>
            <button
              type="button"
              onClick={metadata.retry}
              className="inline-flex items-center gap-1 font-bold underline"
            >
              <ArrowClockwiseIcon size={14} aria-hidden="true" />
              <span>Thử lại</span>
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-6">
            {(metadata.data?.categories ?? []).map((cat) => {
              const Icon = categoryIcons[cat.code] ?? CompassIcon;
              const isWarm = getCategoryTone(cat.code) === 'warm';
              return (
                <Link
                  key={cat.code}
                  to={`/tim-kiem?area=${encodeURIComponent(area)}&category=${encodeURIComponent(cat.code)}`}
                  className="flex flex-col items-center justify-center gap-2 rounded-card border border-divider bg-surface px-2 py-3.5 text-center shadow-card transition-colors duration-150 hover:border-primary/40"
                >
                  <span
                    className={`grid size-10 place-items-center rounded-icon-tile ${
                      isWarm
                        ? 'bg-warm-surface text-warm-ink'
                        : 'bg-selection-soft text-primary'
                    }`}
                  >
                    <Icon size={20} aria-hidden="true" />
                  </span>
                  <span className="text-category text-ink">{cat.name}</span>
                </Link>
              );
            })}
          </div>
        )}
      </section>

      {/* Audience Filter Row */}
      {metadata.data && metadata.data.audiences.length > 0 && (
        <section aria-label="Lọc theo nhóm đi cùng" className="grid gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 text-xs font-bold text-ink-secondary">
              <UsersIcon size={15} aria-hidden="true" />
              <span>Đi cùng:</span>
            </span>
            <button
              type="button"
              onClick={() => setAudience('')}
              className={`rounded-pill px-3 py-1.5 text-xs font-bold transition-colors ${
                audience === ''
                  ? 'bg-primary text-on-primary'
                  : 'border border-divider bg-surface text-ink-secondary hover:text-ink'
              }`}
            >
              Tất cả
            </button>
            {metadata.data.audiences.map((aud) => (
              <button
                key={aud.code}
                type="button"
                onClick={() =>
                  setAudience((prev) => (prev === aud.code ? '' : aud.code))
                }
                className={`rounded-pill px-3 py-1.5 text-xs font-bold transition-colors ${
                  audience === aud.code
                    ? 'bg-primary text-on-primary'
                    : 'border border-divider bg-surface text-ink-secondary hover:text-ink'
                }`}
              >
                {aud.name}
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Feed Error */}
      {feedState.status === 'error' && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-card border border-divider bg-warm-surface p-4 text-sm text-warm-ink"
        >
          <div className="flex items-center gap-2">
            <WarningCircleIcon size={20} aria-hidden="true" />
            <span>{feedState.error}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedAttempt((n) => n + 1)}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-field bg-surface px-3.5 text-xs font-bold text-warm-ink shadow-card"
          >
            <ArrowClockwiseIcon size={15} aria-hidden="true" />
            <span>Thử lại</span>
          </button>
        </div>
      )}

      {/* Featured Section */}
      <section aria-labelledby="featured-heading" className="grid gap-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h2 id="featured-heading" className="section-title">
              Nổi bật tại {activeAreaName}
            </h2>
            {feedState.data && (
              <p className="mt-0.5 text-supporting text-ink-secondary">
                {feedState.data.featuredExplanation}
              </p>
            )}
          </div>
          <Link
            to={`/tim-kiem?area=${encodeURIComponent(area)}`}
            className="inline-flex items-center gap-1 text-control text-primary hover:underline"
          >
            <span>Xem thêm</span>
            <ArrowRightIcon size={14} aria-hidden="true" />
          </Link>
        </div>

        {feedState.status === 'loading' && !feedState.data ? (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {[1, 2, 3].map((n) => (
              <div
                key={n}
                className="h-64 animate-pulse rounded-featured border border-divider bg-surface motion-reduce:animate-none"
              />
            ))}
          </div>
        ) : feedState.data && feedState.data.featured.length > 0 ? (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {feedState.data.featured.map((item) => (
              <CatalogGridCard
                key={item.id}
                item={item}
                categoryNames={categoryNames}
              />
            ))}
          </div>
        ) : (
          <div className="rounded-card border border-divider bg-surface p-5 text-center text-sm text-ink-secondary">
            Chưa có mục nổi bật phù hợp với bộ lọc hiện tại.{' '}
            <Link
              to={`/tim-kiem?area=${encodeURIComponent(area)}`}
              className="font-bold text-primary underline"
            >
              Xem toàn bộ danh mục
            </Link>
          </div>
        )}
      </section>

      {/* Today & Weekend Sections */}
      <div className="grid gap-5 lg:grid-cols-2">
        <section
          aria-labelledby="today-heading"
          className="grid content-start gap-3 rounded-card border border-divider bg-surface p-4 shadow-card"
        >
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 id="today-heading" className="section-title">
                Hôm nay
              </h2>
              <p className="text-supporting text-ink-secondary">
                Lọc theo lịch hoạt động trong ngày (không đồng nghĩa đang mở
                cửa).
              </p>
            </div>
            <Link
              to={`/tim-kiem?area=${encodeURIComponent(area)}&when=today`}
              className="inline-flex shrink-0 items-center gap-1 text-control text-primary hover:underline"
            >
              <span>Xem tất cả</span>
              <ArrowRightIcon size={14} aria-hidden="true" />
            </Link>
          </div>

          {feedState.data && feedState.data.today.length > 0 ? (
            <div className="grid gap-2.5">
              {feedState.data.today.map((item) => (
                <CatalogGridCard
                  key={item.id}
                  item={item}
                  categoryNames={categoryNames}
                />
              ))}
            </div>
          ) : (
            <div className="rounded-field bg-canvas p-4 text-xs leading-relaxed text-ink-secondary">
              Chưa có hoạt động hoặc sự kiện nào được đối chiếu lịch cho hôm nay.
            </div>
          )}
        </section>

        <section
          aria-labelledby="weekend-heading"
          className="grid content-start gap-3 rounded-card border border-divider bg-surface p-4 shadow-card"
        >
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 id="weekend-heading" className="section-title">
                Cuối tuần này
              </h2>
              <p className="text-supporting text-ink-secondary">
                Các mục có lịch vào Thứ Bảy hoặc Chủ nhật (giờ Việt Nam).
              </p>
            </div>
            <Link
              to={`/tim-kiem?area=${encodeURIComponent(area)}&when=weekend`}
              className="inline-flex shrink-0 items-center gap-1 text-control text-primary hover:underline"
            >
              <span>Xem tất cả</span>
              <ArrowRightIcon size={14} aria-hidden="true" />
            </Link>
          </div>

          {feedState.data && feedState.data.weekend.length > 0 ? (
            <div className="grid gap-2.5">
              {feedState.data.weekend.map((item) => (
                <CatalogGridCard
                  key={item.id}
                  item={item}
                  categoryNames={categoryNames}
                />
              ))}
            </div>
          ) : (
            <div className="rounded-field bg-canvas p-4 text-xs leading-relaxed text-ink-secondary">
              Chưa có hoạt động hoặc sự kiện nào được đối chiếu lịch cho cuối
              tuần này.
            </div>
          )}
        </section>
      </div>

      {/* Honest Dấu ấn Teaser Card (E2) */}
      <Link
        to="/dau-an"
        className="flex items-center justify-between gap-3 rounded-card border border-divider bg-surface p-4 shadow-card transition-colors hover:border-primary/40"
      >
        <div className="flex items-center gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-icon-tile bg-primary text-on-primary">
            <BookmarkSimpleIcon size={20} weight="fill" aria-hidden="true" />
          </span>
          <div className="grid gap-0.5">
            <span className="text-sm font-extrabold text-ink">Dấu ấn</span>
            <span className="text-supporting text-ink-secondary">
              Lưu lại kỷ niệm bản địa (sẽ mở ở giai đoạn tiếp theo)
            </span>
          </div>
        </div>
        <span className="inline-flex items-center gap-1 rounded-pill bg-selection-soft px-3 py-1 text-xs font-bold text-primary">
          <SparkleIcon size={13} aria-hidden="true" />
          <span>0 mục</span>
        </span>
      </Link>
    </div>
  );
}
