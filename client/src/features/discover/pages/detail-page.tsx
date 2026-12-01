import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useParams, useSearchParams } from 'react-router';
import {
  ArrowClockwiseIcon,
  ArrowLeftIcon,
  ArrowSquareOutIcon,
  CalendarBlankIcon,
  ClockIcon,
  CurrencyCircleDollarIcon,
  GlobeIcon,
  InfoIcon,
  LinkSimpleIcon,
  MapPinIcon,
  PhoneIcon,
  PlusCircleIcon,
  ShieldCheckIcon,
  SparkleIcon,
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
import { useAuthSession } from '../../identity/hooks/use-auth-session';
import { fetchOutingDetail } from '../../outings/api/outings-api';
import { useLocalOutingDraft } from '../../outings/hooks/use-local-outing-draft';
import {
  addChoiceToSavedEditorDraft,
  loadSavedEditorDraft,
} from '../../outings/utils/editor-draft-storage';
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
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const targetOutingId = searchParams.get('targetOuting');
  const rawBackTo = (location.state as { backTo?: string } | null)?.backTo;
  const backHref =
    typeof rawBackTo === 'string' &&
    rawBackTo.startsWith('/') &&
    !rawBackTo.startsWith('//')
      ? rawBackTo
      : targetOutingId
        ? `/tim-kiem?targetOuting=${encodeURIComponent(targetOutingId)}`
        : '/tim-kiem';
  const metadata = useDiscoveryMetadata();
  const { account } = useAuthSession();
  const { draft, addChoice } = useLocalOutingDraft();
  const [addingToTarget, setAddingToTarget] = useState(false);
  const [addedToTarget, setAddedToTarget] = useState(false);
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
          <Link to={backHref} className="return-link">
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
  const hasImages = item.images.length > 0;

  return (
    <div className="grid gap-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link
          to={backHref}
          className="inline-flex items-center gap-1.5 text-xs font-bold text-primary hover:underline"
        >
          <ArrowLeftIcon size={15} aria-hidden="true" />
          <span>Quay lại danh sách</span>
        </Link>
        <span className="text-xs font-semibold text-ink-secondary">
          {areaName}
        </span>
      </div>

      {/* Desktop 2-Column Editorial Layout + Sticky Action Panel */}
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.45fr)_380px] lg:items-start">
        {/* Left column: Media (only large when image exists) + Title + Editorial Description + Map + Sources */}
        <div className="grid gap-5">
          <div className="overflow-hidden rounded-featured border border-divider bg-surface shadow-card">
            {hasImages ? (
              <DiscoveryMedia
                images={item.images}
                title={item.title}
                aspectClass="h-64 sm:h-96"
                showLicense
              />
            ) : (
              <div className="flex items-center justify-between gap-2 border-b border-divider bg-gradient-to-r from-featured-media to-selection-soft px-5 py-3 text-xs font-medium text-ink-secondary">
                <span className="inline-flex items-center gap-1.5">
                  <MapPinIcon
                    size={15}
                    weight="duotone"
                    className="text-primary"
                    aria-hidden="true"
                  />
                  <span>{areaName} · Chưa có ảnh đối chiếu từ nguồn mở</span>
                </span>
              </div>
            )}

            <div className="grid gap-3 p-5 sm:p-6">
              <div className="flex flex-wrap items-center gap-2">
                <KindBadge kind={item.kind} />
                <VerificationBadge verification={item.verification} />
                <EventStateBadge eventState={item.eventState} />
              </div>

              <h1 className="text-hero text-ink sm:text-[28px]">{item.title}</h1>
              <p className="text-sm font-medium leading-relaxed text-ink-secondary sm:text-base">
                {item.summary}
              </p>

              {(item.categoryCodes.length > 0 ||
                item.audienceCodes.length > 0) && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {item.categoryCodes.map((code) => (
                    <Link
                      key={code}
                      to={`/tim-kiem?area=${encodeURIComponent(item.areaCode)}&category=${encodeURIComponent(code)}${targetOutingId ? `&targetOuting=${encodeURIComponent(targetOutingId)}` : ''}`}
                      className="rounded-pill bg-selection-soft px-3 py-1 text-[11px] font-bold text-primary hover:bg-primary hover:text-on-primary"
                    >
                      {categoryNames.get(code) ?? code}
                    </Link>
                  ))}
                  {item.audienceCodes.map((code) => (
                    <span
                      key={code}
                      className="rounded-pill border border-divider bg-canvas px-3 py-1 text-[11px] font-semibold text-ink-secondary"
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

        {/* Right column: Sticky Action Panel + Practical Info */}
        <aside className="grid gap-4 lg:sticky lg:top-24">
          {/* Primary Outing CTA Card */}
          <section
            aria-label="Hành động kèo đi chơi"
            className="grid gap-3 rounded-card border border-divider bg-surface p-5 shadow-card"
          >
            <div className="grid gap-0.5">
              <h2 className="text-sm font-extrabold text-ink">
                Lên kèo cùng GoEase
              </h2>
              <p className="text-xs text-ink-secondary">
                Thêm điểm này vào kèo ngắn (tối đa 5 lựa chọn) để sắp xếp và
                chia sẻ.
              </p>
            </div>

            {targetOutingId && account?.id ? (
              addedToTarget ? (
                <Link
                  to={`/di-choi/${encodeURIComponent(targetOutingId)}`}
                  className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-field bg-selection-soft px-4 text-xs font-bold text-primary hover:bg-primary hover:text-on-primary"
                >
                  <span>Đã thêm vào kèo · Quay lại kèo để lưu →</span>
                </Link>
              ) : (
                <button
                  type="button"
                  disabled={addingToTarget}
                  onClick={async () => {
                    setAddingToTarget(true);
                    try {
                      const existing = loadSavedEditorDraft(
                        account.id,
                        targetOutingId,
                      );
                      const base =
                        existing ??
                        (await fetchOutingDetail(
                          targetOutingId,
                          new AbortController().signal,
                        ));
                      const res = addChoiceToSavedEditorDraft(
                        account.id,
                        base,
                        item.id,
                      );
                      if (res.ok) {
                        setAddedToTarget(true);
                        setPendingNotice(
                          res.persistedToStorage
                            ? `Đã thêm "${item.title}" vào kèo đang chỉnh sửa.`
                            : `Đã thêm "${item.title}" vào kèo (lưu tạm trong phiên vì bộ nhớ trình duyệt đầy/bị chặn).`,
                        );
                      } else if (res.reason === 'limit') {
                        setPendingNotice(
                          'Kèo này đã đạt tối đa 5 lựa chọn. Hãy quay lại kèo để xóa bớt trước.',
                        );
                      } else {
                        setPendingNotice('Địa điểm này đã có trong kèo.');
                      }
                    } catch {
                      setPendingNotice(
                        'Không thể tải kèo đích. Hãy quay lại kèo và thử lại.',
                      );
                    } finally {
                      setAddingToTarget(false);
                    }
                  }}
                  className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-field bg-primary px-4 text-xs font-bold text-on-primary hover:opacity-95 disabled:opacity-60"
                >
                  <PlusCircleIcon size={18} aria-hidden="true" />
                  <span>
                    {addingToTarget
                      ? 'Đang thêm vào kèo…'
                      : 'Thêm vào kèo đang sửa'}
                  </span>
                </button>
              )
            ) : draft.items.some(
                (x) => x.catalogItemId === item.id.toLowerCase(),
              ) ? (
              <Link
                to="/di-choi"
                className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-field bg-selection-soft px-4 text-xs font-bold text-primary hover:bg-primary hover:text-on-primary"
              >
                <span>Đã có trong kèo Đi chơi · Xem ngay →</span>
              </Link>
            ) : (
              <button
                type="button"
                onClick={() => {
                  const res = addChoice(item);
                  if (res.ok) {
                    setPendingNotice(
                      `Đã thêm "${item.title}" vào nháp kèo Đi chơi (${draft.items.length + 1}/5).`,
                    );
                  } else if (res.reason === 'limit') {
                    setPendingNotice(
                      'Nháp kèo Đi chơi đã đạt tối đa 5 lựa chọn. Hãy mở tab Đi chơi để sắp xếp hoặc xóa bớt.',
                    );
                  } else {
                    setPendingNotice(
                      'Địa điểm này đã có trong nháp kèo Đi chơi của bạn.',
                    );
                  }
                }}
                className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-field bg-primary px-4 text-xs font-bold text-on-primary hover:opacity-95"
              >
                <PlusCircleIcon size={18} aria-hidden="true" />
                <span>Thêm vào kèo Đi chơi</span>
              </button>
            )}

            {pendingNotice && (
              <div
                role="status"
                className="grid gap-1.5 rounded-field bg-selection-soft p-3 text-xs leading-relaxed text-primary"
              >
                <span>{pendingNotice}</span>
                {targetOutingId ? (
                  <Link
                    to={`/di-choi/${encodeURIComponent(targetOutingId)}`}
                    className="font-bold underline underline-offset-2"
                  >
                    Quay lại kèo đang sửa →
                  </Link>
                ) : (
                  draft.items.length > 0 && (
                    <Link
                      to="/di-choi"
                      className="font-bold underline underline-offset-2"
                    >
                      Mở tab Đi chơi ({draft.items.length}/5) →
                    </Link>
                  )
                )}
              </div>
            )}
          </section>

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

          {/* Honest upcoming features note (non-interactive, no false affordances) */}
          <div className="flex items-start gap-2.5 rounded-card border border-divider bg-surface/70 p-4 text-xs text-ink-secondary">
            <SparkleIcon
              size={16}
              className="mt-0.5 shrink-0 text-primary"
              aria-hidden="true"
            />
            <p className="leading-relaxed">
              Tính năng <strong className="text-ink">Lưu Dấu ấn</strong> và{' '}
              <strong className="text-ink">Báo sai thông tin (DISC-07)</strong>{' '}
              đang được chuẩn bị cho giai đoạn tiếp theo.
            </p>
          </div>
        </aside>
      </div>
    </div>
  );
}
