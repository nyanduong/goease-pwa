import { rewardsTestEnabled } from '../../../config/rewards-test';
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

  function buildSearchHref(extra: Record<string, string | undefined> = {}) {
    const params = new URLSearchParams();
    if (area) params.set('area', area);
    if (audience) params.set('audience', audience);
    for (const [key, value] of Object.entries(extra)) {
      if (value) params.set(key, value);
      else params.delete(key);
    }
    return `/tim-kiem?${params.toString()}`;
  }

  function handleSearchSubmit(event: FormEvent) {
    event.preventDefault();
    navigate(
      buildSearchHref({
        q: searchText.trim() || undefined,
      }),
    );
  }

  function handleRequestGps() {
    if (!navigator.geolocation) {
      setGpsStatus(
        'Trình duyệt không hỗ trợ định vị. Hãy chọn khu vực thủ công.',
      );
      return;
    }
    setGpsStatus('Đang xác định vị trí của bạn…');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        navigate(
          buildSearchHref({
            latitude: pos.coords.latitude.toFixed(6),
            longitude: pos.coords.longitude.toFixed(6),
            sort: 'distance',
          }),
        );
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
    <div className="grid gap-6 lg:gap-7">
      {/* Top Discovery Context Bar */}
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
          {rewardsTestEnabled && (
            <Link className="return-link" to="/uu-dai">
              Ưu đãi thử nghiệm
            </Link>
          )}
          {contextMode === 'nearby' && (
            <button
              type="button"
              onClick={handleRequestGps}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-field border border-control-border bg-surface px-3 text-control text-primary transition-colors hover:bg-selection-soft"
            >
              <CrosshairIcon size={16} aria-hidden="true" />
              <span>Tìm quanh tôi</span>
            </button>
          )}
          <label className="inline-flex min-h-10 items-center gap-2 rounded-field border border-control-border bg-surface px-3 text-control text-ink">
            <span
              className="size-2 rounded-pill bg-primary"
              aria-hidden="true"
            />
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

      {/* Editorial Hero E2 + Integrated Search & Quick Filters */}
      <section
        className="overflow-hidden rounded-hero border border-hero-surface bg-hero-surface text-on-primary md:grid md:grid-cols-[minmax(0,1.3fr)_minmax(300px,0.9fr)]"
        aria-labelledby="discover-hero-title"
      >
        <div className="relative h-32 overflow-hidden bg-hero-media md:order-last md:h-auto md:min-h-[240px]">
          <img
            src="/brand/mien-tay-chibi.webp"
            alt=""
            width="1440"
            height="480"
            className="h-full w-full object-cover object-[74%_center]"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 hidden bg-gradient-to-r from-hero-surface via-hero-surface/20 to-transparent md:block"
          />
        </div>

        <div className="grid gap-4 p-4 sm:p-6 lg:p-7">
          <div className="grid gap-1.5">
            <p className="inline-flex items-center gap-1.5 text-supporting text-selection-soft">
              <MapPinIcon size={14} weight="fill" aria-hidden="true" />
              <span>{activeAreaName} · Nguồn đối chiếu rõ ràng</span>
            </p>
            <h1 id="discover-hero-title" className="hero-title">
              Khám phá {activeAreaName} đáng tin cậy
            </h1>
            <p className="max-w-xl text-sm leading-relaxed text-selection-soft/90">
              Chọn nhanh địa điểm, trải nghiệm và sự kiện bản địa đáng tin cậy
              để lên kèo đi chơi ngay.
            </p>
          </div>

          <form
            onSubmit={handleSearchSubmit}
            className="flex flex-wrap gap-2"
            role="search"
          >
            <div className="relative min-w-[200px] flex-1">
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
                className="min-h-11 w-full rounded-field border border-white/15 bg-surface pr-3.5 pl-10 font-control text-sm text-ink placeholder:text-ink-secondary/70 focus:border-primary focus:outline-none"
              />
            </div>
            <button
              type="submit"
              className="inline-flex min-h-11 shrink-0 items-center justify-center rounded-field bg-primary px-5 font-control text-control text-on-primary shadow-sm transition-opacity hover:opacity-95"
            >
              Tìm kiếm
            </button>
          </form>

          {/* Quick Filters (preserving area + selected audience) */}
          <div
            aria-label="Lọc nhanh"
            className="grid grid-cols-4 gap-1.5 sm:flex sm:flex-wrap sm:gap-2"
          >
            <Link
              to={buildSearchHref()}
              className="flex min-h-9 items-center justify-center rounded-pill bg-primary px-2 text-center text-xs font-bold text-on-primary shadow-xs transition-opacity hover:opacity-95 sm:px-4"
            >
              Tất cả
            </Link>
            <Link
              to={buildSearchHref({ when: 'today' })}
              className="flex min-h-9 items-center justify-center rounded-pill border border-white/20 bg-hero-media px-2 text-center text-xs font-bold text-on-primary transition-colors hover:bg-primary sm:px-4"
            >
              Hôm nay
            </Link>
            <Link
              to={buildSearchHref({ when: 'weekend' })}
              className="flex min-h-9 items-center justify-center rounded-pill border border-white/20 bg-hero-media px-2 text-center text-xs font-bold text-on-primary transition-colors hover:bg-primary sm:px-4"
            >
              Cuối tuần
            </Link>
            <Link
              to={buildSearchHref({ cost: 'free' })}
              className="flex min-h-9 items-center justify-center rounded-pill border border-white/20 bg-hero-media px-2 text-center text-xs font-bold text-on-primary transition-colors hover:bg-primary sm:px-4"
            >
              Miễn phí
            </Link>
          </div>
        </div>
      </section>

      {/* Categories Strip + Audience Chips */}
      <section aria-labelledby="categories-heading" className="grid gap-3.5">
        <div className="flex items-center justify-between gap-2">
          <h2 id="categories-heading" className="section-title">
            Danh mục khám phá
          </h2>
          <Link
            to={buildSearchHref({ view: 'map' })}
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
                  to={buildSearchHref({ category: cat.code })}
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

        {metadata.data && metadata.data.audiences.length > 0 && (
          <div
            aria-label="Lọc theo nhóm đi cùng"
            className="flex flex-wrap items-center gap-2 pt-0.5"
          >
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
        )}
      </section>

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
      <section aria-labelledby="featured-heading" className="grid gap-3.5">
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
            to={buildSearchHref()}
            className="inline-flex items-center gap-1 text-control text-primary hover:underline"
          >
            <span>Xem toàn bộ ({feedState.data?.featured.length ?? '…'})</span>
            <ArrowRightIcon size={14} aria-hidden="true" />
          </Link>
        </div>

        {feedState.status === 'loading' && !feedState.data ? (
          <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
            {[1, 2, 3].map((n) => (
              <div
                key={n}
                className="h-72 animate-pulse rounded-featured border border-divider bg-surface motion-reduce:animate-none"
              />
            ))}
          </div>
        ) : feedState.data && feedState.data.featured.length > 0 ? (
          <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
            {feedState.data.featured.map((item) => (
              <CatalogGridCard
                key={item.id}
                item={item}
                categoryNames={categoryNames}
                backTo="/"
              />
            ))}
          </div>
        ) : (
          <div className="rounded-card border border-divider bg-surface p-6 text-center text-sm text-ink-secondary">
            Chưa có mục nổi bật phù hợp với bộ lọc hiện tại.{' '}
            <Link
              to={buildSearchHref()}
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
          className="grid content-start gap-3 rounded-card border border-divider bg-surface p-5 shadow-card"
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 id="today-heading" className="section-title">
                Hôm nay
              </h2>
              <p className="mt-0.5 text-supporting text-ink-secondary">
                Các điểm đã có lịch hoạt động trong ngày (giờ Việt Nam).
              </p>
            </div>
            <Link
              to={buildSearchHref({ when: 'today' })}
              className="inline-flex shrink-0 items-center gap-1 text-control text-primary hover:underline"
            >
              <span>Xem tất cả</span>
              <ArrowRightIcon size={14} aria-hidden="true" />
            </Link>
          </div>

          {feedState.data && feedState.data.today.length > 0 ? (
            <div className="grid gap-3">
              {feedState.data.today.map((item) => (
                <CatalogGridCard
                  key={item.id}
                  item={item}
                  categoryNames={categoryNames}
                  backTo="/"
                />
              ))}
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-field bg-canvas p-4 text-xs leading-relaxed text-ink-secondary">
              <span>
                Chưa có địa điểm hoặc sự kiện nào được đối chiếu lịch mở cửa
                riêng cho hôm nay.
              </span>
              <Link
                to={buildSearchHref()}
                className="font-bold text-primary hover:underline"
              >
                Khám phá tất cả tại {activeAreaName} →
              </Link>
            </div>
          )}
        </section>

        <section
          aria-labelledby="weekend-heading"
          className="grid content-start gap-3 rounded-card border border-divider bg-surface p-5 shadow-card"
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 id="weekend-heading" className="section-title">
                Cuối tuần này
              </h2>
              <p className="mt-0.5 text-supporting text-ink-secondary">
                Các mục có lịch hoạt động vào Thứ Bảy hoặc Chủ nhật.
              </p>
            </div>
            <Link
              to={buildSearchHref({ when: 'weekend' })}
              className="inline-flex shrink-0 items-center gap-1 text-control text-primary hover:underline"
            >
              <span>Xem tất cả</span>
              <ArrowRightIcon size={14} aria-hidden="true" />
            </Link>
          </div>

          {feedState.data && feedState.data.weekend.length > 0 ? (
            <div className="grid gap-3">
              {feedState.data.weekend.map((item) => (
                <CatalogGridCard
                  key={item.id}
                  item={item}
                  categoryNames={categoryNames}
                  backTo="/"
                />
              ))}
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-field bg-canvas p-4 text-xs leading-relaxed text-ink-secondary">
              <span>
                Dữ liệu hiện tại chưa có lịch cuối tuần xác nhận từ nguồn mở.
                Bạn vẫn có thể xem toàn bộ địa điểm để tự lên kèo cuối tuần.
              </span>
              <Link
                to={buildSearchHref()}
                className="font-bold text-primary hover:underline"
              >
                Xem toàn bộ địa điểm →
              </Link>
            </div>
          )}
        </section>
      </div>

      {/* Honest Dấu ấn Teaser Card (E2) */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-card border border-divider bg-surface p-4 shadow-card">
        <div className="flex items-center gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-icon-tile bg-selection-soft text-primary">
            <BookmarkSimpleIcon size={20} weight="fill" aria-hidden="true" />
          </span>
          <div className="grid gap-0.5">
            <span className="text-sm font-extrabold text-ink">Dấu ấn</span>
            <span className="text-supporting text-ink-secondary">
              Lưu giữ kỷ niệm &amp; điểm đến bản địa — tính năng đang chuẩn bị
              cho giai đoạn tiếp theo.
            </span>
          </div>
        </div>
        <span className="inline-flex items-center gap-1 rounded-pill bg-switch-track px-3 py-1 text-xs font-bold text-ink-secondary">
          <SparkleIcon size={13} aria-hidden="true" />
          <span>Sắp mở</span>
        </span>
      </div>
    </div>
  );
}
