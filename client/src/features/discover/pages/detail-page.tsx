import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useParams, useSearchParams } from 'react-router';
import {
  ArrowClockwiseIcon,
  ArrowLeftIcon,
  ArrowSquareOutIcon,
  ArrowUpRightIcon,
  CalendarBlankIcon,
  CaretDownIcon,
  ClockIcon,
  CurrencyCircleDollarIcon,
  GlobeIcon,
  InfoIcon,
  LinkSimpleIcon,
  MapPinIcon,
  PhoneIcon,
  PlusIcon,
  ShieldCheckIcon,
  WarningCircleIcon,
} from '@phosphor-icons/react';
import type { CatalogItem } from '@goease/contracts';
import { ApiRequestError } from '../../../shared/api/client';
import { fetchDiscoveryItemDetail } from '../api/discovery-api';
import { useDiscoveryMetadata } from '../hooks/use-discovery-metadata';
import { useAuthSession } from '../../identity/hooks/use-auth-session';
import { withReturnTo } from '../../identity/utils/return-to';
import { fetchOutingDetail } from '../../outings/api/outings-api';
import { useLocalOutingDraft } from '../../outings/hooks/use-local-outing-draft';
import {
  addChoiceToSavedEditorDraft,
  loadSavedEditorDraft,
} from '../../outings/utils/editor-draft-storage';
import {
  formatDateTimeVN,
  formatKindLabel,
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

function buildGoogleMapsPlaceUrl(item: CatalogItem, areaName: string): string {
  const query = areaName ? `${item.title}, ${areaName}` : item.title;
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
}

function buildGoogleMapsEmbedUrl(
  item: CatalogItem,
  areaName: string,
): string | null {
  if (!item.locationVerified || !item.location) return null;
  const query = areaName ? `${item.title}, ${areaName}` : item.title;
  return `https://maps.google.com/maps?q=${encodeURIComponent(query)}&ll=${item.location.latitude},${item.location.longitude}&z=16&hl=vi&output=embed`;
}

function detailBackLabel(path: string, editing: boolean) {
  if (path === '/di-choi') return 'Quay lại nháp kèo';
  if (path.startsWith('/di-choi/')) {
    return editing ? 'Quay lại kèo đang sửa' : 'Quay lại kèo';
  }
  if (path.startsWith('/chia-se/loi-moi') || path.startsWith('/chia-se/keo/')) {
    return 'Quay lại lời mời';
  }
  return 'Quay lại danh sách';
}

export function DetailPage() {
  const { id } = useParams<{ id: string }>();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const fromOutingId = searchParams.get('fromOuting');
  const targetOutingId = fromOutingId ? null : searchParams.get('targetOuting');
  const targetOutingHref = targetOutingId
    ? `/di-choi/${encodeURIComponent(targetOutingId)}`
    : null;
  const rawBackTo = (location.state as { backTo?: string } | null)?.backTo;
  const listHref =
    typeof rawBackTo === 'string' &&
    rawBackTo.startsWith('/') &&
    !rawBackTo.startsWith('//')
      ? rawBackTo
      : targetOutingId
        ? `/tim-kiem?targetOuting=${encodeURIComponent(targetOutingId)}`
        : '/tim-kiem';
  const backHref = fromOutingId
    ? `/di-choi/${encodeURIComponent(fromOutingId)}`
    : listHref;
  const backToEditor = location.state?.editOuting === true;
  const backState = backToEditor ? { editOuting: true } : undefined;
  const backLabel = detailBackLabel(backHref, backToEditor);
  const relatedTarget = fromOutingId || targetOutingId;
  const relatedSearch = relatedTarget
    ? `?targetOuting=${encodeURIComponent(relatedTarget)}`
    : '';

  const metadata = useDiscoveryMetadata();
  const { account } = useAuthSession();
  const { draft, addChoice } = useLocalOutingDraft();

  const [addingToTarget, setAddingToTarget] = useState(false);
  const [addedToTarget, setAddedToTarget] = useState(false);
  const [heroImageFailed, setHeroImageFailed] = useState(false);
  const [sourcesOpen, setSourcesOpen] = useState(false);
  const [state, setState] = useState<
    | { status: 'loading'; item: null; error: null; notFound: false }
    | { status: 'ready'; item: CatalogItem; error: null; notFound: false }
    | { status: 'error'; item: null; error: string; notFound: boolean }
  >({ status: 'loading', item: null, error: null, notFound: false });
  const [attempt, setAttempt] = useState(0);
  const [pendingNotice, setPendingNotice] = useState<string | null>(null);

  useEffect(() => {
    setHeroImageFailed(false);
    setSourcesOpen(false);
    setPendingNotice(null);
    setAddedToTarget(false);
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

  const areaName =
    metadata.data?.areas.find((a) => a.code === state.item?.areaCode)?.name ??
    state.item?.areaCode ??
    '';

  if (state.status === 'loading') {
    return (
      <div className="grid gap-5">
        <div className="h-72 animate-pulse rounded-hero bg-surface motion-reduce:animate-none" />
        <div className="grid gap-5 lg:grid-cols-2">
          <div className="h-56 animate-pulse rounded-card bg-surface motion-reduce:animate-none" />
          <div className="h-56 animate-pulse rounded-card bg-surface motion-reduce:animate-none" />
        </div>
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
          <Link to={backHref} state={backState} className="return-link">
            {backLabel}
          </Link>
        </div>
      </div>
    );
  }

  const item = state.item;
  const primaryImage = item.images[0];
  const hasWorkingHeroImage = Boolean(primaryImage) && !heroImageFailed;
  const primaryCategoryCode = item.categoryCodes[0];
  const primaryCategoryName = primaryCategoryCode
    ? categoryNames.get(primaryCategoryCode) ?? primaryCategoryCode
    : formatKindLabel(item.kind);

  const googleMapsPlaceUrl =
    item.locationVerified && item.location
      ? buildGoogleMapsPlaceUrl(item, areaName)
      : null;
  const googleMapsEmbedUrl = buildGoogleMapsEmbedUrl(item, areaName);

  const weeklyWindows =
    item.schedule.status === 'weekly'
      ? formatWeeklyWindows(item.schedule.windows)
      : [];
  const bothScheduleAndPriceUnknown =
    item.kind !== 'event' &&
    item.schedule.status === 'unknown' &&
    item.price.status === 'unknown';

  const alreadyInDraft = draft.items.some(
    (x) => x.catalogItemId === item.id.toLowerCase(),
  );

  const secondaryBtnClass = googleMapsPlaceUrl
    ? 'inline-flex min-h-11 items-center justify-center gap-1.5 rounded-field border border-white/35 bg-white/5 px-4 py-2.5 font-control text-xs font-bold text-on-primary transition-colors hover:bg-white/15'
    : 'inline-flex min-h-11 items-center justify-center gap-1.5 rounded-field bg-surface px-4 py-2.5 font-control text-xs font-bold text-ink shadow-sm transition-opacity hover:opacity-95';

  async function handleAddToTargetOuting() {
    if (!targetOutingId || !account?.id) return;
    setAddingToTarget(true);
    try {
      const existing = loadSavedEditorDraft(account.id, targetOutingId);
      const base =
        existing ??
        (await fetchOutingDetail(
          targetOutingId,
          new AbortController().signal,
        ));
      const res = addChoiceToSavedEditorDraft(account.id, base, item.id);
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
  }

  function handleAddToDraft() {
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
      setPendingNotice('Địa điểm này đã có trong nháp kèo Đi chơi của bạn.');
    }
  }

  return (
    <div className="grid gap-6">
      {/* Top Back Navigation */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link
          to={backHref}
          state={backState}
          className="inline-flex items-center gap-1.5 text-xs font-bold text-primary hover:underline"
        >
          <ArrowLeftIcon size={15} aria-hidden="true" />
          <span>{backLabel}</span>
        </Link>
        {targetOutingHref && backHref !== targetOutingHref && (
          <Link
            to={targetOutingHref}
            className="text-xs font-bold text-primary hover:underline"
          >
            Quay lại kèo đang sửa →
          </Link>
        )}
      </div>

      {/* Unified Editorial Hero (55% image left / 45% navy right when image exists; compact navy when missing) */}
      <section
        aria-labelledby="detail-hero-title"
        className={`overflow-hidden rounded-hero border border-hero-surface bg-hero-surface text-on-primary shadow-card ${
          hasWorkingHeroImage
            ? 'lg:grid lg:grid-cols-[55fr_45fr] lg:items-stretch'
            : ''
        }`}
      >
        {hasWorkingHeroImage && primaryImage && (
          <div className="relative h-56 overflow-hidden bg-hero-media sm:h-72 lg:h-auto lg:min-h-[300px]">
            <img
              src={primaryImage.url}
              alt={primaryImage.alt || item.title}
              onError={() => setHeroImageFailed(true)}
              className="h-full w-full object-cover"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-black/75 via-black/30 to-transparent"
            />
            <p className="absolute bottom-2.5 left-3.5 right-3.5 truncate text-[11px] font-medium text-white/95">
              Ảnh: {primaryImage.attribution} ·{' '}
              <a
                href={primaryImage.licenseUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="underline underline-offset-2 hover:text-selection-soft"
              >
                {primaryImage.license}
              </a>
            </p>
          </div>
        )}

        <div className="flex flex-col justify-center gap-3 p-5 sm:p-7 lg:p-8">
          <p className="text-xs font-semibold text-selection-soft">
            {areaName} · {primaryCategoryName}
          </p>

          <h1
            id="detail-hero-title"
            className="text-2xl font-extrabold tracking-tight text-on-primary sm:text-[32px] sm:leading-[1.18]"
          >
            {item.title}
          </h1>

          <p className="max-w-xl text-sm leading-relaxed text-selection-soft/95">
            {item.summary}
          </p>

          <div className="mt-2 flex flex-wrap items-center gap-3">
            {googleMapsPlaceUrl && (
              <a
                href={googleMapsPlaceUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-field bg-surface px-4 py-2.5 font-control text-xs font-bold text-ink shadow-sm transition-opacity hover:opacity-95"
              >
                <span>Xem trên Google Maps</span>
                <ArrowUpRightIcon size={15} weight="bold" aria-hidden="true" />
              </a>
            )}

            {targetOutingHref && !account && (
              <Link
                to={withReturnTo(
                  '/dang-nhap',
                  location.pathname + location.search,
                )}
                className={secondaryBtnClass}
              >
                Đăng nhập để thêm vào kèo đang sửa
              </Link>
            )}
            {targetOutingHref && account &&
              (addedToTarget ? (
                <Link to={targetOutingHref} className={secondaryBtnClass}>
                  <span>Đã thêm vào kèo · Quay lại kèo để lưu →</span>
                </Link>
              ) : (
                <button
                  type="button"
                  disabled={addingToTarget}
                  onClick={() => void handleAddToTargetOuting()}
                  className={secondaryBtnClass}
                >
                  <PlusIcon size={15} weight="bold" aria-hidden="true" />
                  <span>
                    {addingToTarget
                      ? 'Đang thêm vào kèo…'
                      : 'Thêm vào kèo đang sửa'}
                  </span>
                </button>
              ))}
            {!fromOutingId && !targetOutingHref &&
              (alreadyInDraft ? (
                <Link to="/di-choi" className={secondaryBtnClass}>
                  <span>Đã có trong kèo · Xem ngay →</span>
                </Link>
              ) : (
                <button
                  type="button"
                  onClick={handleAddToDraft}
                  className={secondaryBtnClass}
                >
                  <PlusIcon size={15} weight="bold" aria-hidden="true" />
                  <span>
                    {backHref.startsWith('/chia-se/loi-moi') ||
                    backHref.startsWith('/chia-se/keo/')
                      ? 'Thêm vào kèo của tôi'
                      : 'Thêm vào kèo'}
                  </span>
                </button>
              ))}
          </div>

          {pendingNotice && (
            <div
              role="status"
              className="mt-1 flex flex-wrap items-center justify-between gap-2 rounded-field bg-hero-media px-3.5 py-2.5 text-xs text-selection-soft"
            >
              <span>{pendingNotice}</span>
              {targetOutingHref ? (
                <Link
                  to={targetOutingHref}
                  className="font-bold text-on-primary underline underline-offset-2"
                >
                  Quay lại kèo đang sửa →
                </Link>
              ) : (
                draft.items.length > 0 && (
                  <Link
                    to="/di-choi"
                    className="font-bold text-on-primary underline underline-offset-2"
                  >
                    Mở Đi chơi ({draft.items.length}/5) →
                  </Link>
                )
              )}
            </div>
          )}
        </div>
      </section>

      {/* Location (Real Google Maps Embed) + Before You Go */}
      <div className="grid gap-6 lg:grid-cols-[1.15fr_1fr] lg:items-start">
        <section aria-labelledby="detail-location-heading" className="grid gap-3">
          <h2 id="detail-location-heading" className="section-title text-ink">
            Vị trí
          </h2>

          {googleMapsEmbedUrl ? (
            <>
              <div className="overflow-hidden rounded-card border border-divider bg-featured-media shadow-card">
                <iframe
                  title={`Bản đồ Google Maps của ${item.title}`}
                  src={googleMapsEmbedUrl}
                  loading="lazy"
                  referrerPolicy="no-referrer-when-downgrade"
                  className="h-56 w-full border-0 sm:h-64"
                />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-secondary">
                <p>
                  Vị trí tham khảo; chưa xác nhận lối vào.
                  {item.address ? ` Địa chỉ: ${item.address}.` : ''}
                </p>
                {googleMapsPlaceUrl && (
                  <a
                    href={googleMapsPlaceUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex shrink-0 items-center gap-1 font-bold text-primary hover:underline"
                  >
                    <span>Mở trên Google Maps</span>
                    <ArrowSquareOutIcon size={13} aria-hidden="true" />
                  </a>
                )}
              </div>
            </>
          ) : (
            <div className="flex items-start gap-2.5 rounded-card border border-divider bg-surface p-4 text-xs leading-relaxed text-ink-secondary shadow-card">
              <MapPinIcon
                size={18}
                className="mt-0.5 shrink-0 text-primary"
                aria-hidden="true"
              />
              <div className="grid gap-1">
                <p className="font-semibold text-ink">
                  Chưa có tọa độ được đối chiếu nguồn.
                </p>
                <p>
                  {item.address
                    ? `Địa chỉ tham khảo: ${item.address}.`
                    : 'Bản đồ nhúng sẽ hiển thị sau khi vị trí được xác minh.'}
                </p>
              </div>
            </div>
          )}
        </section>

        <section
          aria-labelledby="detail-facts-heading"
          className="grid gap-3 lg:border-l lg:border-divider lg:pl-6"
        >
          <h2 id="detail-facts-heading" className="section-title text-ink">
            Trước khi đi
          </h2>

          {bothScheduleAndPriceUnknown &&
          !item.place?.accessInformation &&
          !item.experience &&
          !item.website &&
          !item.phone &&
          !item.address ? (
            <p className="flex items-center gap-2 text-sm text-ink-secondary">
              <ClockIcon
                size={18}
                className="shrink-0 text-primary"
                aria-hidden="true"
              />
              <span>Giờ mở cửa và giá vé hiện chưa được xác nhận.</span>
            </p>
          ) : (
            <dl className="grid gap-3 text-sm">
              {bothScheduleAndPriceUnknown ? (
                <div className="flex items-start gap-2.5">
                  <ClockIcon
                    size={18}
                    aria-hidden="true"
                    className="mt-0.5 shrink-0 text-primary"
                  />
                  <dd className="text-ink-secondary">
                    Giờ mở cửa và giá vé hiện chưa được xác nhận.
                  </dd>
                </div>
              ) : (
                <>
                  <div className="flex items-start gap-2.5">
                    <CurrencyCircleDollarIcon
                      size={18}
                      aria-hidden="true"
                      className="mt-0.5 shrink-0 text-primary"
                    />
                    <div className="grid gap-0.5">
                      <dt className="text-xs font-bold text-ink-secondary">
                        Chi phí tham khảo
                      </dt>
                      <dd className="font-semibold text-ink">
                        {formatPriceLabel(item.price)}
                      </dd>
                      {item.price.note && (
                        <dd className="text-xs text-ink-secondary">
                          {item.price.note}
                        </dd>
                      )}
                    </div>
                  </div>

                  {item.kind === 'event' && item.event ? (
                    <div className="flex items-start gap-2.5">
                      <CalendarBlankIcon
                        size={18}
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
                        size={18}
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
                </>
              )}

              {item.place?.accessInformation && (
                <div className="flex items-start gap-2.5">
                  <InfoIcon
                    size={18}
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

              {item.experience?.organizer && (
                <div className="flex items-start gap-2.5">
                  <InfoIcon
                    size={18}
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

              {item.experience?.conditions && (
                <div className="flex items-start gap-2.5">
                  <InfoIcon
                    size={18}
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

              {item.website && (
                <div className="flex items-start gap-2.5">
                  <GlobeIcon
                    size={18}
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
                    size={18}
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

              {(item.experience?.placeId ||
                item.event?.placeId ||
                item.event?.experienceId) && (
                <div className="flex items-start gap-2.5">
                  <LinkSimpleIcon
                    size={18}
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
                          to={`/kham-pha/${item.experience?.placeId ?? item.event?.placeId}${relatedSearch}`}
                          state={{ backTo: backHref, editOuting: backToEditor }}
                          className="text-xs font-bold text-primary hover:underline"
                        >
                          Xem địa điểm tổ chức →
                        </Link>
                      </dd>
                    )}
                    {item.event?.experienceId && (
                      <dd>
                        <Link
                          to={`/kham-pha/${item.event.experienceId}${relatedSearch}`}
                          state={{ backTo: backHref, editOuting: backToEditor }}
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
          )}
        </section>
      </div>

      {/* Collapsible Sources & Media Attribution */}
      <section
        aria-labelledby="detail-sources-heading"
        className="border-t border-divider pt-2"
      >
        <button
          type="button"
          id="detail-sources-heading"
          aria-expanded={sourcesOpen}
          aria-controls="detail-sources-panel"
          onClick={() => setSourcesOpen((prev) => !prev)}
          className="flex min-h-11 w-full items-center justify-between gap-3 py-2 text-left text-sm font-extrabold text-ink hover:text-primary"
        >
          <span>Nguồn thông tin và ảnh</span>
          <CaretDownIcon
            size={18}
            aria-hidden="true"
            className={`shrink-0 text-ink-secondary transition-transform duration-150 motion-reduce:transition-none ${
              sourcesOpen ? 'rotate-180' : ''
            }`}
          />
        </button>

        {sourcesOpen && (
          <div
            id="detail-sources-panel"
            className="mt-2 grid gap-3 rounded-card border border-divider bg-surface p-4 shadow-card"
          >
            <div className="flex items-start gap-2 text-xs leading-relaxed text-ink-secondary">
              <ShieldCheckIcon
                size={18}
                className="mt-0.5 shrink-0 text-primary"
                aria-hidden="true"
              />
              <p>
                {item.verification === 'verified'
                  ? 'Trạng thái “Đã đối chiếu nguồn” xác nhận thông tin khớp với nguồn mở/tài liệu tham chiếu, chưa phải khảo sát trực tiếp tại chỗ.'
                  : 'Nội dung đang chờ đối chiếu nguồn đầy đủ.'}
              </p>
            </div>

            {item.sources.length > 0 ? (
              <ul className="grid gap-2">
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

            {item.images.length > 0 && (
              <div className="grid gap-1.5 border-t border-divider pt-3 text-xs text-ink-secondary">
                <p className="font-bold text-ink">Thông tin ảnh</p>
                {item.images.map((img, idx) => (
                  <p key={`${img.url}-${idx}`}>
                    Ảnh {idx + 1}: {img.attribution} ·{' '}
                    <a
                      href={img.licenseUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-semibold text-primary hover:underline"
                    >
                      {img.license}
                    </a>
                  </p>
                ))}
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
