import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router';
import {
  ArrowClockwiseIcon,
  ArrowLeftIcon,
  ArrowSquareOutIcon,
  BookmarkSimpleIcon,
  CalendarBlankIcon,
  ClockIcon,
  CurrencyCircleDollarIcon,
  FlagIcon,
  GlobeIcon,
  InfoIcon,
  LinkSimpleIcon,
  MapPinIcon,
  PhoneIcon,
  PlusCircleIcon,
  ShieldCheckIcon,
  WarningCircleIcon,
} from '@phosphor-icons/react';
import type { CatalogItem } from '@goease/contracts';
import { ApiRequestError } from '../../../shared/api/client';
import { fetchDiscoveryItemDetail } from '../api/discovery-api';
import {
  EventStateBadge,
  KindBadge,
  VerificationBadge,
} from '../components/catalog-badges';
import { DiscoveryMedia } from '../components/discovery-media';
import { DiscoveryMap } from '../components/discovery-map';
import { useDiscoveryMetadata } from '../hooks/use-discovery-metadata';
import {
  formatDateTimeVN,
  formatPriceLabel,
  formatScheduleLabel,
  formatWeeklyWindows,
} from '../utils/format-discovery';

const scopeLabels: Record<string, string> = {
  content: 'Nội dung',
  location: 'Vị trí',
  price: 'Giá',
  schedule: 'Lịch',
  media: 'Hình ảnh',
};

export function DetailPage() {
  const { id } = useParams<{ id: string }>();
  const metadata = useDiscoveryMetadata();
  const [state, setState] = useState<
    | { status: 'loading'; item: null; error: null; notFound: false }
    | { status: 'ready'; item: CatalogItem; error: null; notFound: false }
    | { status: 'error'; item: null; error: string; notFound: boolean }
  >({ status: 'loading', item: null, error: null, notFound: false });
  const [attempt, setAttempt] = useState(0);
  const [pendingNotice, setPendingNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!id) {
      setState({
        status: 'error',
        item: null,
        error: 'Thiếu mã định danh nội dung.',
        notFound: true,
      });
      return;
    }
    const controller = new AbortController();
    setState({ status: 'loading', item: null, error: null, notFound: false });
    void fetchDiscoveryItemDetail(id, controller.signal)
      .then((item) => {
        if (!controller.signal.aborted) {
          document.title = `${item.title} · GoEase`;
          setState({ status: 'ready', item, error: null, notFound: false });
        }
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        const isNotFound =
          err instanceof ApiRequestError &&
          (err.status === 404 || err.status === 400);
        setState({
          status: 'error',
          item: null,
          error: isNotFound
            ? 'Không tìm thấy nội dung này hoặc nội dung chưa được xuất bản.'
            : 'Không thể tải thông tin chi tiết. Vui lòng thử lại.',
          notFound: isNotFound,
        });
      });
    return () => controller.abort();
  }, [id, attempt]);

  const categoryNames = useMemo(() => {
    const map = new Map<string, string>();
    if (metadata.data) {
      for (const c of metadata.data.categories) map.set(c.code, c.name);
    }
    return map;
  }, [metadata.data]);

  const audienceNames = useMemo(() => {
    const map = new Map<string, string>();
    if (metadata.data) {
      for (const a of metadata.data.audiences) map.set(a.code, a.name);
    }
    return map;
  }, [metadata.data]);

  const areaName =
    metadata.data?.areas.find((a) => a.code === state.item?.areaCode)?.name ??
    state.item?.areaCode ??
    '';

  if (state.status === 'loading') {
    return (
      <div className="grid gap-4">
        <div className="h-64 animate-pulse rounded-featured bg-surface motion-reduce:animate-none" />
        <div className="h-40 animate-pulse rounded-card bg-surface motion-reduce:animate-none" />
      </div>
    );
  }

  if (state.status === 'error' || !state.item) {
    return (
      <div className="mx-auto grid max-w-lg gap-4 rounded-card border border-divider bg-surface p-6 text-center shadow-card">
        <div className="mx-auto grid size-12 place-items-center rounded-icon-tile bg-warm-surface text-warm-ink">
          <WarningCircleIcon size={26} aria-hidden="true" />
        </div>
        <h1 className="text-section text-ink">
          {state.notFound ? 'Không tìm thấy nội dung' : 'Không thể tải dữ liệu'}
        </h1>
        <p className="text-sm leading-relaxed text-ink-secondary">
          {state.error}
        </p>
        <div className="flex flex-wrap justify-center gap-3 pt-2">
          {!state.notFound && (
            <button
              type="button"
              onClick={() => setAttempt((n) => n + 1)}
              className="action-button"
            >
              <ArrowClockwiseIcon size={16} aria-hidden="true" />
              <span>Thử lại</span>
            </button>
          )}
          <Link to="/tim-kiem" className="return-link">
            Về danh sách tìm kiếm
          </Link>
        </div>
      </div>
    );
  }

  const item = state.item;
  const weeklyWindows =
    item.schedule.status === 'weekly'
      ? formatWeeklyWindows(item.schedule.windows)
      : [];

  return (
    <div className="grid gap-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link
          to="/tim-kiem"
          className="inline-flex items-center gap-1.5 text-xs font-bold text-primary hover:underline"
        >
          <ArrowLeftIcon size={15} aria-hidden="true" />
          <span>Quay lại danh sách</span>
        </Link>
        <span className="text-xs font-semibold text-ink-secondary">
          {areaName}
        </span>
      </div>

      {/* Hero + Summary Grid on Desktop */}
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.25fr)_minmax(320px,0.9fr)] lg:items-start">
        {/* Left column: Media + Editorial Description + Sources */}
        <div className="grid gap-5">
          <div className="overflow-hidden rounded-featured border border-divider bg-surface shadow-card">
            <DiscoveryMedia
              images={item.images}
              title={item.title}
              aspectClass="h-60 sm:h-80"
              showLicense
            />
            <div className="grid gap-3 p-5">
              <div className="flex flex-wrap items-center gap-2">
                <KindBadge kind={item.kind} />
                <VerificationBadge verification={item.verification} />
                <EventStateBadge eventState={item.eventState} />
              </div>

              <h1 className="text-hero text-ink">{item.title}</h1>
              <p className="text-sm font-medium leading-relaxed text-ink-secondary">
                {item.summary}
              </p>

              {(item.categoryCodes.length > 0 ||
                item.audienceCodes.length > 0) && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {item.categoryCodes.map((code) => (
                    <Link
                      key={code}
                      to={`/tim-kiem?area=${encodeURIComponent(item.areaCode)}&category=${encodeURIComponent(code)}`}
                      className="rounded-pill bg-selection-soft px-2.5 py-1 text-[11px] font-bold text-primary hover:bg-primary hover:text-on-primary"
                    >
                      {categoryNames.get(code) ?? code}
                    </Link>
                  ))}
                  {item.audienceCodes.map((code) => (
                    <span
                      key={code}
                      className="rounded-pill border border-divider bg-canvas px-2.5 py-1 text-[11px] font-semibold text-ink-secondary"
                    >
                      {audienceNames.get(code) ?? code}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Description */}
          <section
            aria-labelledby="detail-desc-heading"
            className="grid gap-2.5 rounded-card border border-divider bg-surface p-5 shadow-card"
          >
            <h2 id="detail-desc-heading" className="section-title">
              Giới thiệu chi tiết
            </h2>
            <p className="whitespace-pre-line text-sm leading-relaxed text-ink-secondary">
              {item.description}
            </p>
          </section>

          {/* Map Preview if locationVerified */}
          {item.locationVerified && item.location && (
            <section
              aria-labelledby="detail-map-heading"
              className="grid gap-3 rounded-card border border-divider bg-surface p-5 shadow-card"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 id="detail-map-heading" className="section-title">
                  Vị trí trên bản đồ
                </h2>
                {item.directionsUrl && (
                  <a
                    href={item.directionsUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-field bg-primary px-3.5 py-2 text-xs font-bold text-on-primary"
                  >
                    <span>Mở Google Maps chỉ đường</span>
                    <ArrowSquareOutIcon size={14} aria-hidden="true" />
                  </a>
                )}
              </div>
              <DiscoveryMap
                items={[item]}
                total={1}
                hasNextPage={false}
              />
            </section>
          )}

          {/* Sources & Verification Provenance */}
          <section
            aria-labelledby="detail-sources-heading"
            className="grid gap-3 rounded-card border border-divider bg-surface p-5 shadow-card"
          >
            <div className="flex items-start gap-2.5">
              <span className="icon-tile" aria-hidden="true">
                <ShieldCheckIcon size={22} />
              </span>
              <div>
                <h2 id="detail-sources-heading" className="section-title">
                  Nguồn thông tin &amp; đối chiếu
                </h2>
                <p className="text-xs leading-relaxed text-ink-secondary">
                  {item.verification === 'verified'
                    ? 'Trạng thái “Đã đối chiếu nguồn” xác nhận thông tin khớp với nguồn mở/tài liệu tham chiếu, chưa phải khảo sát trực tiếp tại chỗ.'
                    : 'Nội dung đang chờ đối chiếu nguồn đầy đủ.'}
                </p>
              </div>
            </div>

            {item.sources.length > 0 ? (
              <ul className="grid gap-2.5">
                {item.sources.map((src) => (
                  <li
                    key={src.id}
                    className="grid gap-1 rounded-field border border-divider bg-canvas p-3 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-bold text-ink">{src.label}</span>
                      <a
                        href={src.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-bold text-primary hover:underline"
                      >
                        <span>Xem nguồn</span>
                        <ArrowSquareOutIcon size={13} aria-hidden="true" />
                      </a>
                    </div>
                    {src.rightsBasis && (
                      <p className="text-ink-secondary">{src.rightsBasis}</p>
                    )}
                    <div className="flex flex-wrap items-center gap-2 text-[11px] text-ink-secondary">
                      <span>
                        Phạm vi:{' '}
                        {src.scopes
                          .map((s) => scopeLabels[s] ?? s)
                          .join(', ')}
                      </span>
                      <span>·</span>
                      <span>
                        Đối chiếu lúc: {formatDateTimeVN(src.observedAt)}
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-xs text-ink-secondary">
                Chưa có nguồn tham chiếu công khai.
              </p>
            )}
          </section>
        </div>

        {/* Right column: Practical Info + Honest CTAs */}
        <aside className="grid gap-4">
          <section
            aria-labelledby="detail-facts-heading"
            className="grid gap-4 rounded-card border border-divider bg-surface p-5 shadow-card"
          >
            <h2 id="detail-facts-heading" className="section-title">
              Thông tin thực tế
            </h2>

            <dl className="grid gap-3.5 text-sm">
              {/* Price */}
              <div className="flex items-start gap-2.5">
                <CurrencyCircleDollarIcon
                  size={20}
                  aria-hidden="true"
                  className="mt-0.5 shrink-0 text-primary"
                />
                <div className="grid gap-0.5">
                  <dt className="text-xs font-bold text-ink-secondary">
                    Chi phí tham khảo
                  </dt>
                  <dd className="font-bold text-ink">
                    {formatPriceLabel(item.price)}
                  </dd>
                  {item.price.note && (
                    <dd className="text-xs text-ink-secondary">
                      {item.price.note}
                    </dd>
                  )}
                </div>
              </div>

              {/* Schedule or Event Time */}
              {item.kind === 'event' && item.event ? (
                <div className="flex items-start gap-2.5">
                  <CalendarBlankIcon
                    size={20}
                    aria-hidden="true"
                    className="mt-0.5 shrink-0 text-primary"
                  />
                  <div className="grid gap-0.5">
                    <dt className="text-xs font-bold text-ink-secondary">
                      Thời gian sự kiện (giờ Việt Nam)
                    </dt>
                    <dd className="font-semibold text-ink">
                      {formatDateTimeVN(item.event.startsAt)} –{' '}
                      {formatDateTimeVN(item.event.endsAt)}
                    </dd>
                    {item.event.organizer && (
                      <dd className="text-xs text-ink-secondary">
                        Đơn vị tổ chức: {item.event.organizer}
                      </dd>
                    )}
                    {item.event.conditions && (
                      <dd className="text-xs text-ink-secondary">
                        Điều kiện: {item.event.conditions}
                      </dd>
                    )}
                  </div>
                </div>
              ) : (
                <div className="flex items-start gap-2.5">
                  <ClockIcon
                    size={20}
                    aria-hidden="true"
                    className="mt-0.5 shrink-0 text-primary"
                  />
                  <div className="grid gap-1">
                    <dt className="text-xs font-bold text-ink-secondary">
                      Lịch hoạt động
                    </dt>
                    <dd className="font-semibold text-ink">
                      {formatScheduleLabel(item.schedule)}
                    </dd>
                    {weeklyWindows.length > 0 && (
                      <dd>
                        <ul className="grid gap-0.5 text-xs text-ink-secondary">
                          {weeklyWindows.map((line) => (
                            <li key={line}>{line}</li>
                          ))}
                        </ul>
                      </dd>
                    )}
                  </div>
                </div>
              )}

              {/* Subtype extra info */}
              {item.place?.accessInformation && (
                <div className="flex items-start gap-2.5">
                  <InfoIcon
                    size={20}
                    aria-hidden="true"
                    className="mt-0.5 shrink-0 text-primary"
                  />
                  <div className="grid gap-0.5">
                    <dt className="text-xs font-bold text-ink-secondary">
                      Lưu ý tiếp cận
                    </dt>
                    <dd className="text-xs leading-relaxed text-ink">
                      {item.place.accessInformation}
                    </dd>
                  </div>
                </div>
              )}

              {item.experience && (
                <>
                  {item.experience.organizer && (
                    <div className="flex items-start gap-2.5">
                      <InfoIcon
                        size={20}
                        aria-hidden="true"
                        className="mt-0.5 shrink-0 text-primary"
                      />
                      <div className="grid gap-0.5">
                        <dt className="text-xs font-bold text-ink-secondary">
                          Đơn vị tổ chức
                        </dt>
                        <dd className="text-xs text-ink">
                          {item.experience.organizer}
                        </dd>
                      </div>
                    </div>
                  )}
                  {item.experience.conditions && (
                    <div className="flex items-start gap-2.5">
                      <InfoIcon
                        size={20}
                        aria-hidden="true"
                        className="mt-0.5 shrink-0 text-primary"
                      />
                      <div className="grid gap-0.5">
                        <dt className="text-xs font-bold text-ink-secondary">
                          Điều kiện tham gia
                        </dt>
                        <dd className="text-xs text-ink">
                          {item.experience.conditions}
                        </dd>
                      </div>
                    </div>
                  )}
                </>
              )}

              {/* Address / Location */}
              <div className="flex items-start gap-2.5">
                <MapPinIcon
                  size={20}
                  aria-hidden="true"
                  className="mt-0.5 shrink-0 text-primary"
                />
                <div className="grid gap-0.5">
                  <dt className="text-xs font-bold text-ink-secondary">
                    Địa chỉ &amp; tọa độ
                  </dt>
                  <dd className="text-xs text-ink">
                    {item.address ?? 'Chưa có địa chỉ cụ thể từ nguồn.'}
                  </dd>
                  {!item.locationVerified && (
                    <dd className="text-[11px] text-ink-secondary">
                      Chưa có tọa độ được đối chiếu nguồn.
                    </dd>
                  )}
                </div>
              </div>

              {/* Website / Phone */}
              {item.website && (
                <div className="flex items-start gap-2.5">
                  <GlobeIcon
                    size={20}
                    aria-hidden="true"
                    className="mt-0.5 shrink-0 text-primary"
                  />
                  <div className="grid gap-0.5">
                    <dt className="text-xs font-bold text-ink-secondary">
                      Trang web
                    </dt>
                    <dd>
                      <a
                        href={item.website}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 break-all text-xs font-bold text-primary hover:underline"
                      >
                        <span>{item.website}</span>
                        <ArrowSquareOutIcon size={12} aria-hidden="true" />
                      </a>
                    </dd>
                  </div>
                </div>
              )}

              {item.phone && (
                <div className="flex items-start gap-2.5">
                  <PhoneIcon
                    size={20}
                    aria-hidden="true"
                    className="mt-0.5 shrink-0 text-primary"
                  />
                  <div className="grid gap-0.5">
                    <dt className="text-xs font-bold text-ink-secondary">
                      Điện thoại
                    </dt>
                    <dd>
                      <a
                        href={`tel:${item.phone}`}
                        className="text-xs font-bold text-primary hover:underline"
                      >
                        {item.phone}
                      </a>
                    </dd>
                  </div>
                </div>
              )}

              {/* Linked Place/Experience if event/experience */}
              {(item.experience?.placeId ||
                item.event?.placeId ||
                item.event?.experienceId) && (
                <div className="flex items-start gap-2.5">
                  <LinkSimpleIcon
                    size={20}
                    aria-hidden="true"
                    className="mt-0.5 shrink-0 text-primary"
                  />
                  <div className="grid gap-1">
                    <dt className="text-xs font-bold text-ink-secondary">
                      Liên kết liên quan
                    </dt>
                    {(item.experience?.placeId || item.event?.placeId) && (
                      <dd>
                        <Link
                          to={`/kham-pha/${item.experience?.placeId ?? item.event?.placeId}`}
                          className="text-xs font-bold text-primary hover:underline"
                        >
                          Xem địa điểm tổ chức →
                        </Link>
                      </dd>
                    )}
                    {item.event?.experienceId && (
                      <dd>
                        <Link
                          to={`/kham-pha/${item.event.experienceId}`}
                          className="text-xs font-bold text-primary hover:underline"
                        >
                          Xem trải nghiệm liên quan →
                        </Link>
                      </dd>
                    )}
                  </div>
                </div>
              )}
            </dl>
          </section>

          {/* Honest Future-Milestone Actions */}
          <section
            aria-label="Hành động tiếp theo"
            className="grid gap-2.5 rounded-card border border-divider bg-surface p-4 shadow-card"
          >
            <button
              type="button"
              onClick={() =>
                setPendingNotice(
                  'Tính năng lập kèo Đi chơi (Planner) đang được phát triển ở giai đoạn tiếp theo, chưa khả dụng trong bản M1.',
                )
              }
              className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-field border border-control-border bg-surface px-4 text-xs font-bold text-ink hover:bg-canvas"
            >
              <PlusCircleIcon size={18} aria-hidden="true" />
              <span>Thêm vào kèo Đi chơi</span>
            </button>

            <button
              type="button"
              onClick={() =>
                setPendingNotice(
                  'Tính năng lưu Dấu ấn sẽ được mở ở giai đoạn tiếp theo.',
                )
              }
              className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-field border border-control-border bg-surface px-4 text-xs font-bold text-ink hover:bg-canvas"
            >
              <BookmarkSimpleIcon size={18} aria-hidden="true" />
              <span>Lưu Dấu ấn</span>
            </button>

            <button
              type="button"
              onClick={() =>
                setPendingNotice(
                  'Tính năng báo sai thông tin / hết hạn (DISC-07) sẽ mở khi kết nối quy trình xử lý phản ánh.',
                )
              }
              className="inline-flex min-h-10 w-full items-center justify-center gap-1.5 rounded-field px-3 text-xs font-semibold text-ink-secondary hover:bg-canvas hover:text-ink"
            >
              <FlagIcon size={15} aria-hidden="true" />
              <span>Báo thông tin sai hoặc hết hạn</span>
            </button>

            {pendingNotice && (
              <div
                role="status"
                className="rounded-field bg-selection-soft p-3 text-xs leading-relaxed text-primary"
              >
                {pendingNotice}
              </div>
            )}
          </section>
        </aside>
      </div>
    </div>
  );
}
