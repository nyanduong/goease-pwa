import { useEffect, useState, type FormEvent } from 'react';
import { useBeforeUnload, useBlocker } from 'react-router';
import { PlusIcon, TrashIcon } from '@phosphor-icons/react';
import type {
  AdminCatalogItem,
  CatalogWrite,
  DiscoveryMetadata,
} from '@goease/contracts';
import {
  formatSourceOutcomeLabel,
  suggestSlugFromTitle,
} from '../utils/admin-labels';

interface CatalogItemFormProps {
  mode: 'create' | 'edit';
  initialItem?: AdminCatalogItem;
  metadata: DiscoveryMetadata;
  busy: boolean;
  onSubmit: (payload: CatalogWrite) => Promise<void>;
  onCancel?: () => void;
}

function toLocalDateTimeInput(iso?: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  const vn = new Date(d.getTime() + 7 * 3600 * 1000);
  return `${vn.getUTCFullYear()}-${pad(vn.getUTCMonth() + 1)}-${pad(vn.getUTCDate())}T${pad(vn.getUTCHours())}:${pad(vn.getUTCMinutes())}`;
}

export function CatalogItemForm({
  mode,
  initialItem,
  metadata,
  busy,
  onSubmit,
  onCancel,
}: CatalogItemFormProps) {
  const [kind, setKind] = useState<CatalogWrite['kind']>(
    initialItem?.kind ?? 'place',
  );
  const [title, setTitle] = useState(initialItem?.title ?? '');
  const [slug, setSlug] = useState(initialItem?.slug ?? '');
  const [slugEditedManually, setSlugEditedManually] = useState(
    mode === 'edit',
  );
  const [summary, setSummary] = useState(initialItem?.summary ?? '');
  const [description, setDescription] = useState(
    initialItem?.description ?? '',
  );
  const [areaCode, setAreaCode] = useState(
    initialItem?.areaCode ?? metadata.areas[0]?.code ?? 'can-tho',
  );
  const [categoryCodes, setCategoryCodes] = useState<string[]>(
    initialItem?.categoryCodes ??
      (metadata.categories[0] ? [metadata.categories[0].code] : ['van-hoa']),
  );
  const [audienceCodes, setAudienceCodes] = useState<string[]>(
    initialItem?.audienceCodes ?? [],
  );
  const [address, setAddress] = useState(initialItem?.address ?? '');
  const [website, setWebsite] = useState(initialItem?.website ?? '');
  const [phone, setPhone] = useState(initialItem?.phone ?? '');

  const [hasLocation, setHasLocation] = useState(
    Boolean(initialItem?.location),
  );
  const [latitude, setLatitude] = useState(
    initialItem?.location ? String(initialItem.location.latitude) : '',
  );
  const [longitude, setLongitude] = useState(
    initialItem?.location ? String(initialItem.location.longitude) : '',
  );

  const [priceStatus, setPriceStatus] = useState<'unknown' | 'free' | 'known'>(
    initialItem?.price.status ?? 'unknown',
  );
  const [priceMin, setPriceMin] = useState(
    initialItem?.price.min !== null && initialItem?.price.min !== undefined
      ? String(initialItem.price.min)
      : '',
  );
  const [priceMax, setPriceMax] = useState(
    initialItem?.price.max !== null && initialItem?.price.max !== undefined
      ? String(initialItem.price.max)
      : '',
  );
  const [priceNote, setPriceNote] = useState(initialItem?.price.note ?? '');

  const [scheduleStatus, setScheduleStatus] = useState<
    'unknown' | 'weekly' | 'by_arrangement'
  >(initialItem?.schedule.status ?? 'unknown');
  const [scheduleSummary, setScheduleSummary] = useState(
    initialItem?.schedule.summary ?? '',
  );
  const [windows, setWindows] = useState(initialItem?.schedule.windows ?? []);

  const [accessInformation, setAccessInformation] = useState(
    initialItem?.place?.accessInformation ?? '',
  );
  const [expPlaceId, setExpPlaceId] = useState(
    initialItem?.experience?.placeId ?? '',
  );
  const [expOrganizer, setExpOrganizer] = useState(
    initialItem?.experience?.organizer ?? '',
  );
  const [expConditions, setExpConditions] = useState(
    initialItem?.experience?.conditions ?? '',
  );

  const [evPlaceId, setEvPlaceId] = useState(initialItem?.event?.placeId ?? '');
  const [evExperienceId, setEvExperienceId] = useState(
    initialItem?.event?.experienceId ?? '',
  );
  const [evStartsAt, setEvStartsAt] = useState(
    toLocalDateTimeInput(initialItem?.event?.startsAt),
  );
  const [evEndsAt, setEvEndsAt] = useState(
    toLocalDateTimeInput(initialItem?.event?.endsAt),
  );
  const [evStatus, setEvStatus] = useState<'scheduled' | 'cancelled'>(
    initialItem?.event?.status ?? 'scheduled',
  );
  const [evOrganizer, setEvOrganizer] = useState(
    initialItem?.event?.organizer ?? '',
  );
  const [evConditions, setEvConditions] = useState(
    initialItem?.event?.conditions ?? '',
  );

  const [images, setImages] = useState<CatalogWrite['images']>(
    initialItem?.images ?? [],
  );
  const [localError, setLocalError] = useState<string | null>(null);
  const [isDirty, setIsDirty] = useState(false);

  const blocker = useBlocker(isDirty && !busy);

  useBeforeUnload((e) => {
    if (isDirty && !busy) {
      e.preventDefault();
    }
  });

  useEffect(() => {
    if (!isDirty && blocker.state === 'blocked') {
      blocker.proceed();
    }
  }, [isDirty, blocker]);

  function markDirty() {
    if (!isDirty) setIsDirty(true);
  }

  function handleTitleChange(nextTitle: string) {
    setTitle(nextTitle);
    markDirty();
    if (mode === 'create' && !slugEditedManually) {
      setSlug(suggestSlugFromTitle(nextTitle));
    }
  }

  function toggleCode(
    list: string[],
    setter: (next: string[]) => void,
    code: string,
  ) {
    markDirty();
    setter(
      list.includes(code) ? list.filter((c) => c !== code) : [...list, code],
    );
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setLocalError(null);

    const normalizedSlug = slug.trim();
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(normalizedSlug)) {
      setLocalError(
        'Đường dẫn định danh chỉ dùng chữ thường không dấu, số và dấu gạch ngang (ví dụ: cho-noi-cai-rang).',
      );
      return;
    }

    if (categoryCodes.length === 0) {
      setLocalError('Vui lòng chọn ít nhất 1 danh mục.');
      return;
    }

    let location: CatalogWrite['location'] = null;
    if (hasLocation) {
      const lat = Number(latitude);
      const lng = Number(longitude);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
        setLocalError('Vui lòng nhập đúng định dạng tọa độ vĩ độ / kinh độ.');
        return;
      }
      location = { latitude: lat, longitude: lng };
    }

    const price: CatalogWrite['price'] =
      priceStatus === 'unknown'
        ? {
            status: 'unknown',
            min: null,
            max: null,
            currency: 'VND',
            note: priceNote.trim() || null,
          }
        : priceStatus === 'free'
          ? {
              status: 'free',
              min: 0,
              max: 0,
              currency: 'VND',
              note: priceNote.trim() || null,
            }
          : {
              status: 'known',
              min: Number(priceMin),
              max: Number(priceMax),
              currency: 'VND',
              note: priceNote.trim() || null,
            };

    const effectiveScheduleStatus =
      kind === 'event' ? 'unknown' : scheduleStatus;
    const schedule: CatalogWrite['schedule'] = {
      status: effectiveScheduleStatus,
      summary:
        effectiveScheduleStatus === 'unknown'
          ? null
          : scheduleSummary.trim() || null,
      windows: effectiveScheduleStatus === 'weekly' ? windows : [],
    };

    const payload: CatalogWrite = {
      kind,
      slug: normalizedSlug,
      title: title.trim(),
      summary: summary.trim(),
      description: description.trim(),
      areaCode,
      categoryCodes,
      audienceCodes,
      address: address.trim() || null,
      location,
      price,
      schedule,
      website: website.trim() || null,
      phone: phone.trim() || null,
      images: mode === 'create' ? [] : images,
      place:
        kind === 'place'
          ? { accessInformation: accessInformation.trim() || null }
          : null,
      experience:
        kind === 'experience'
          ? {
              placeId: expPlaceId.trim() || null,
              organizer: expOrganizer.trim() || null,
              conditions: expConditions.trim() || null,
            }
          : null,
      event:
        kind === 'event'
          ? {
              placeId: evPlaceId.trim() || null,
              experienceId: evExperienceId.trim() || null,
              startsAt: evStartsAt ? `${evStartsAt}:00+07:00` : '',
              endsAt: evEndsAt ? `${evEndsAt}:00+07:00` : '',
              timeZone: 'Asia/Ho_Chi_Minh',
              status: evStatus,
              organizer: evOrganizer.trim() || null,
              conditions: evConditions.trim() || null,
            }
          : null,
    };

    setIsDirty(false);
    try {
      await onSubmit(payload);
    } catch (err) {
      setIsDirty(true);
      throw err;
    }
  }

  const availableSources = initialItem?.sources ?? [];

  return (
    <form onSubmit={handleSubmit} className="grid gap-6">
      {blocker.state === 'blocked' && (
        <div
          role="alertdialog"
          aria-labelledby="unsaved-dialog-title"
          className="flex flex-wrap items-center justify-between gap-3 rounded-card border border-warm-ink/30 bg-warm-surface p-4 text-xs text-warm-ink"
        >
          <div>
            <p id="unsaved-dialog-title" className="font-bold">
              Bạn có thay đổi chưa lưu
            </p>
            <p className="mt-0.5">
              Nếu rời khỏi trang này, các chỉnh sửa hiện tại sẽ bị mất.
            </p>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => blocker.reset()}
              className="min-h-9 rounded-field bg-surface px-3 font-bold text-ink"
            >
              Ở lại trang
            </button>
            <button
              type="button"
              onClick={() => blocker.proceed()}
              className="min-h-9 rounded-field bg-warm-ink px-3 font-bold text-on-primary"
            >
              Rời khỏi
            </button>
          </div>
        </div>
      )}

      {localError && (
        <div
          role="alert"
          className="rounded-field bg-warm-surface px-4 py-3 text-xs font-semibold text-warm-ink"
        >
          {localError}
        </div>
      )}

      {/* Group 1: Thông tin cơ bản */}
      <section className="grid gap-4 rounded-card border border-divider bg-surface p-5 shadow-card">
        <div>
          <h2 className="text-sm font-bold text-ink">1. Thông tin cơ bản</h2>
          <p className="mt-0.5 text-xs text-ink-secondary">
            Tên hiển thị, loại hình và mô tả chính xác theo nguồn tham chiếu.
          </p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <label className="grid gap-1 text-xs font-semibold text-ink">
            <span>Loại hình {mode === 'edit' ? '(không thể đổi)' : '*'}</span>
            <select
              disabled={mode === 'edit'}
              value={kind}
              onChange={(e) => {
                markDirty();
                setKind(e.target.value as CatalogWrite['kind']);
              }}
              className="min-h-10 rounded-field border border-control-border bg-surface px-3 text-sm text-ink disabled:bg-canvas disabled:text-ink-secondary"
            >
              <option value="place">Địa điểm</option>
              <option value="experience">Trải nghiệm</option>
              <option value="event">Sự kiện</option>
            </select>
          </label>

          <label className="grid gap-1 text-xs font-semibold text-ink">
            <span>Tên nội dung *</span>
            <input
              required
              minLength={2}
              maxLength={160}
              value={title}
              onChange={(e) => handleTitleChange(e.target.value)}
              placeholder="Ví dụ: Chợ nổi Cái Răng"
              className="min-h-10 rounded-field border border-control-border bg-surface px-3 text-sm text-ink"
            />
          </label>
        </div>

        <label className="grid gap-1 text-xs font-semibold text-ink">
          <span>Đường dẫn định danh *</span>
          <input
            required
            value={slug}
            onChange={(e) => {
              markDirty();
              setSlugEditedManually(true);
              setSlug(e.target.value);
            }}
            placeholder="cho-noi-cai-rang"
            className="min-h-10 rounded-field border border-control-border bg-surface px-3 text-sm text-ink"
          />
          <span className="text-[11px] font-normal text-ink-secondary">
            Tự động gợi ý từ tên nội dung; chỉ gồm chữ thường không dấu, số và
            dấu gạch ngang.
          </span>
        </label>

        <label className="grid gap-1 text-xs font-semibold text-ink">
          <span>Tóm tắt ngắn *</span>
          <input
            required
            maxLength={300}
            value={summary}
            onChange={(e) => {
              markDirty();
              setSummary(e.target.value);
            }}
            placeholder="1–2 câu mô tả ngắn gọn hiển thị trên thẻ danh sách."
            className="min-h-10 rounded-field border border-control-border bg-surface px-3 text-sm text-ink"
          />
        </label>

        <label className="grid gap-1 text-xs font-semibold text-ink">
          <span>Mô tả chi tiết *</span>
          <textarea
            required
            rows={4}
            maxLength={6000}
            value={description}
            onChange={(e) => {
              markDirty();
              setDescription(e.target.value);
            }}
            placeholder="Thông tin đầy đủ đã đối chiếu, tránh suy diễn giờ mở cửa hoặc giá nếu chưa có căn cứ."
            className="rounded-field border border-control-border bg-surface p-3 text-sm leading-relaxed text-ink"
          />
        </label>
      </section>

      {/* Group 2: Danh mục và đối tượng phù hợp */}
      <section className="grid gap-4 rounded-card border border-divider bg-surface p-5 shadow-card">
        <div>
          <h2 className="text-sm font-bold text-ink">
            2. Danh mục và đối tượng phù hợp
          </h2>
          <p className="mt-0.5 text-xs text-ink-secondary">
            Chọn khu vực, chủ đề và nhóm đi cùng nếu có nguồn xác nhận.
          </p>
        </div>

        <label className="grid max-w-sm gap-1 text-xs font-semibold text-ink">
          <span>Khu vực *</span>
          <select
            value={areaCode}
            onChange={(e) => {
              markDirty();
              setAreaCode(e.target.value);
            }}
            className="min-h-10 rounded-field border border-control-border bg-surface px-3 text-sm text-ink"
          >
            {metadata.areas.map((a) => (
              <option key={a.code} value={a.code}>
                {a.name}
              </option>
            ))}
          </select>
        </label>

        <div className="grid gap-4 sm:grid-cols-2">
          <fieldset className="grid gap-2 rounded-field border border-divider p-3.5">
            <legend className="px-1 text-xs font-semibold text-ink">
              Danh mục (chọn ít nhất 1) *
            </legend>
            <div className="flex flex-wrap gap-3">
              {metadata.categories.map((cat) => (
                <label
                  key={cat.code}
                  className="inline-flex items-center gap-1.5 text-xs text-ink"
                >
                  <input
                    type="checkbox"
                    checked={categoryCodes.includes(cat.code)}
                    onChange={() =>
                      toggleCode(categoryCodes, setCategoryCodes, cat.code)
                    }
                  />
                  <span>{cat.name}</span>
                </label>
              ))}
            </div>
          </fieldset>

          <fieldset className="grid gap-2 rounded-field border border-divider p-3.5">
            <legend className="px-1 text-xs font-semibold text-ink">
              Nhóm đi cùng (tùy chọn)
            </legend>
            <div className="flex flex-wrap gap-3">
              {metadata.audiences.map((aud) => (
                <label
                  key={aud.code}
                  className="inline-flex items-center gap-1.5 text-xs text-ink"
                >
                  <input
                    type="checkbox"
                    checked={audienceCodes.includes(aud.code)}
                    onChange={() =>
                      toggleCode(audienceCodes, setAudienceCodes, aud.code)
                    }
                  />
                  <span>{aud.name}</span>
                </label>
              ))}
            </div>
          </fieldset>
        </div>
      </section>

      {/* Group 3: Vị trí và liên hệ */}
      <section className="grid gap-4 rounded-card border border-divider bg-surface p-5 shadow-card">
        <div>
          <h2 className="text-sm font-bold text-ink">3. Vị trí và liên hệ</h2>
          <p className="mt-0.5 text-xs text-ink-secondary">
            Chỉ điền tọa độ và thông tin liên hệ khi có nguồn đối chiếu rõ ràng.
          </p>
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <label className="grid gap-1 text-xs font-semibold text-ink">
            <span>Địa chỉ</span>
            <input
              value={address}
              onChange={(e) => {
                markDirty();
                setAddress(e.target.value);
              }}
              placeholder="Số nhà, đường, quận/huyện…"
              className="min-h-10 rounded-field border border-control-border bg-surface px-3 text-sm text-ink"
            />
          </label>
          <label className="grid gap-1 text-xs font-semibold text-ink">
            <span>Trang web</span>
            <input
              type="url"
              value={website}
              onChange={(e) => {
                markDirty();
                setWebsite(e.target.value);
              }}
              placeholder="https://..."
              className="min-h-10 rounded-field border border-control-border bg-surface px-3 text-sm text-ink"
            />
          </label>
          <label className="grid gap-1 text-xs font-semibold text-ink">
            <span>Số điện thoại</span>
            <input
              value={phone}
              onChange={(e) => {
                markDirty();
                setPhone(e.target.value);
              }}
              placeholder="+84..."
              className="min-h-10 rounded-field border border-control-border bg-surface px-3 text-sm text-ink"
            />
          </label>
        </div>

        <div className="grid gap-3 rounded-field border border-divider bg-canvas p-3.5">
          <label className="inline-flex items-center gap-2 text-xs font-semibold text-ink">
            <input
              type="checkbox"
              checked={hasLocation}
              onChange={(e) => {
                markDirty();
                setHasLocation(e.target.checked);
              }}
            />
            <span>Có tọa độ bản đồ đã xác minh</span>
          </label>
          {hasLocation && (
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="grid gap-1 text-xs text-ink-secondary">
                <span>Vĩ độ (Latitude)</span>
                <input
                  type="number"
                  step="any"
                  required
                  placeholder="10.0352"
                  value={latitude}
                  onChange={(e) => {
                    markDirty();
                    setLatitude(e.target.value);
                  }}
                  className="min-h-9 rounded-field border border-control-border bg-surface px-3 text-sm text-ink"
                />
              </label>
              <label className="grid gap-1 text-xs text-ink-secondary">
                <span>Kinh độ (Longitude)</span>
                <input
                  type="number"
                  step="any"
                  required
                  placeholder="105.7867"
                  value={longitude}
                  onChange={(e) => {
                    markDirty();
                    setLongitude(e.target.value);
                  }}
                  className="min-h-9 rounded-field border border-control-border bg-surface px-3 text-sm text-ink"
                />
              </label>
            </div>
          )}
        </div>
      </section>

      {/* Group 4: Giá và thời gian hoạt động */}
      <section className="grid gap-4 rounded-card border border-divider bg-surface p-5 shadow-card">
        <div>
          <h2 className="text-sm font-bold text-ink">
            4. Giá và thời gian hoạt động
          </h2>
          <p className="mt-0.5 text-xs text-ink-secondary">
            Nếu chưa có căn cứ xác thực, giữ trạng thái Chưa rõ.
          </p>
        </div>

        <div className="grid gap-3 rounded-field border border-divider bg-canvas p-3.5">
          <span className="text-xs font-semibold text-ink">Chi phí (VND)</span>
          <div className="grid gap-3 sm:grid-cols-4">
            <select
              value={priceStatus}
              onChange={(e) => {
                markDirty();
                setPriceStatus(
                  e.target.value as 'unknown' | 'free' | 'known',
                );
              }}
              className="min-h-9 rounded-field border border-control-border bg-surface px-2.5 text-xs text-ink"
            >
              <option value="unknown">Chưa rõ giá</option>
              <option value="free">Miễn phí</option>
              <option value="known">Có mức giá cụ thể</option>
            </select>
            {priceStatus === 'known' && (
              <>
                <input
                  type="number"
                  min={1}
                  required
                  placeholder="Từ (VND)"
                  value={priceMin}
                  onChange={(e) => {
                    markDirty();
                    setPriceMin(e.target.value);
                  }}
                  className="min-h-9 rounded-field border border-control-border bg-surface px-2.5 text-xs text-ink"
                />
                <input
                  type="number"
                  min={1}
                  required
                  placeholder="Đến (VND)"
                  value={priceMax}
                  onChange={(e) => {
                    markDirty();
                    setPriceMax(e.target.value);
                  }}
                  className="min-h-9 rounded-field border border-control-border bg-surface px-2.5 text-xs text-ink"
                />
              </>
            )}
            <input
              placeholder="Ghi chú về giá (tùy chọn)"
              value={priceNote}
              onChange={(e) => {
                markDirty();
                setPriceNote(e.target.value);
              }}
              className="min-h-9 rounded-field border border-control-border bg-surface px-2.5 text-xs text-ink"
            />
          </div>
        </div>

        {kind !== 'event' && (
          <div className="grid gap-3 rounded-field border border-divider bg-canvas p-3.5">
            <span className="text-xs font-semibold text-ink">
              Lịch hoạt động
            </span>
            <div className="grid gap-3 sm:grid-cols-2">
              <select
                value={scheduleStatus}
                onChange={(e) => {
                  markDirty();
                  setScheduleStatus(
                    e.target.value as 'unknown' | 'weekly' | 'by_arrangement',
                  );
                }}
                className="min-h-9 rounded-field border border-control-border bg-surface px-2.5 text-xs text-ink"
              >
                <option value="unknown">Chưa rõ giờ</option>
                <option value="weekly">Lịch cố định hàng tuần</option>
                <option value="by_arrangement">Theo lịch hẹn trước</option>
              </select>
              {scheduleStatus !== 'unknown' && (
                <input
                  placeholder="Tóm tắt lịch hoạt động"
                  value={scheduleSummary}
                  onChange={(e) => {
                    markDirty();
                    setScheduleSummary(e.target.value);
                  }}
                  className="min-h-9 rounded-field border border-control-border bg-surface px-2.5 text-xs text-ink"
                />
              )}
            </div>
            {scheduleStatus === 'weekly' && (
              <div className="grid gap-2">
                {windows.map((w, idx) => (
                  <div key={idx} className="flex flex-wrap items-center gap-2">
                    <select
                      value={w.weekday}
                      onChange={(e) => {
                        markDirty();
                        const next = [...windows];
                        next[idx] = { ...w, weekday: Number(e.target.value) };
                        setWindows(next);
                      }}
                      className="min-h-9 rounded-field border border-control-border bg-surface px-2 text-xs"
                    >
                      {[1, 2, 3, 4, 5, 6, 7].map((d) => (
                        <option key={d} value={d}>
                          {d === 7 ? 'Chủ nhật' : `Thứ ${d + 1}`}
                        </option>
                      ))}
                    </select>
                    <input
                      type="number"
                      min={0}
                      max={1439}
                      value={w.opensMinute}
                      onChange={(e) => {
                        markDirty();
                        const next = [...windows];
                        next[idx] = {
                          ...w,
                          opensMinute: Number(e.target.value),
                        };
                        setWindows(next);
                      }}
                      className="w-24 min-h-9 rounded-field border border-control-border bg-surface px-2 text-xs"
                      aria-label="Phút mở"
                    />
                    <span className="text-xs">→</span>
                    <input
                      type="number"
                      min={1}
                      max={1440}
                      value={w.closesMinute}
                      onChange={(e) => {
                        markDirty();
                        const next = [...windows];
                        next[idx] = {
                          ...w,
                          closesMinute: Number(e.target.value),
                        };
                        setWindows(next);
                      }}
                      className="w-24 min-h-9 rounded-field border border-control-border bg-surface px-2 text-xs"
                      aria-label="Phút đóng"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        markDirty();
                        setWindows(windows.filter((_, i) => i !== idx));
                      }}
                      className="text-warm-ink"
                      aria-label="Xóa khung giờ"
                    >
                      <TrashIcon size={16} />
                    </button>
                  </div>
                ))}
                <button
                  type="button"
                  onClick={() => {
                    markDirty();
                    setWindows([
                      ...windows,
                      { weekday: 6, opensMinute: 480, closesMinute: 1020 },
                    ]);
                  }}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
                >
                  <PlusIcon size={14} />
                  <span>Thêm khung giờ tuần</span>
                </button>
              </div>
            )}
          </div>
        )}

        {/* Subtype specifics */}
        {kind === 'place' && (
          <label className="grid gap-1 text-xs font-semibold text-ink">
            <span>Lưu ý tiếp cận địa điểm</span>
            <input
              value={accessInformation}
              onChange={(e) => {
                markDirty();
                setAccessInformation(e.target.value);
              }}
              placeholder="Ví dụ: Đường đi, gửi xe hoặc lưu ý cho khách…"
              className="min-h-10 rounded-field border border-control-border bg-surface px-3 text-sm text-ink"
            />
          </label>
        )}

        {kind === 'experience' && (
          <div className="grid gap-3 rounded-field border border-divider bg-canvas p-3.5 sm:grid-cols-3">
            <label className="grid gap-1 text-xs font-semibold text-ink">
              <span>Đơn vị tổ chức</span>
              <input
                value={expOrganizer}
                onChange={(e) => {
                  markDirty();
                  setExpOrganizer(e.target.value);
                }}
                className="min-h-9 rounded-field border border-control-border bg-surface px-2.5 text-xs text-ink"
              />
            </label>
            <label className="grid gap-1 text-xs font-semibold text-ink">
              <span>Điều kiện tham gia</span>
              <input
                value={expConditions}
                onChange={(e) => {
                  markDirty();
                  setExpConditions(e.target.value);
                }}
                className="min-h-9 rounded-field border border-control-border bg-surface px-2.5 text-xs text-ink"
              />
            </label>
            <label className="grid gap-1 text-xs font-semibold text-ink">
              <span>Mã địa điểm liên kết (tùy chọn)</span>
              <input
                value={expPlaceId}
                onChange={(e) => {
                  markDirty();
                  setExpPlaceId(e.target.value);
                }}
                className="min-h-9 rounded-field border border-control-border bg-surface px-2.5 text-xs text-ink"
              />
            </label>
          </div>
        )}

        {kind === 'event' && (
          <div className="grid gap-3 rounded-field border border-divider bg-canvas p-3.5 sm:grid-cols-2">
            <label className="grid gap-1 text-xs font-semibold text-ink">
              <span>Thời gian bắt đầu (giờ Việt Nam) *</span>
              <input
                type="datetime-local"
                required
                value={evStartsAt}
                onChange={(e) => {
                  markDirty();
                  setEvStartsAt(e.target.value);
                }}
                className="min-h-9 rounded-field border border-control-border bg-surface px-2.5 text-xs text-ink"
              />
            </label>
            <label className="grid gap-1 text-xs font-semibold text-ink">
              <span>Thời gian kết thúc (giờ Việt Nam) *</span>
              <input
                type="datetime-local"
                required
                value={evEndsAt}
                onChange={(e) => {
                  markDirty();
                  setEvEndsAt(e.target.value);
                }}
                className="min-h-9 rounded-field border border-control-border bg-surface px-2.5 text-xs text-ink"
              />
            </label>
            <label className="grid gap-1 text-xs font-semibold text-ink">
              <span>Tình trạng sự kiện</span>
              <select
                value={evStatus}
                onChange={(e) => {
                  markDirty();
                  setEvStatus(e.target.value as 'scheduled' | 'cancelled');
                }}
                className="min-h-9 rounded-field border border-control-border bg-surface px-2.5 text-xs text-ink"
              >
                <option value="scheduled">Theo lịch</option>
                <option value="cancelled">Đã hủy</option>
              </select>
            </label>
            <label className="grid gap-1 text-xs font-semibold text-ink">
              <span>Đơn vị tổ chức</span>
              <input
                value={evOrganizer}
                onChange={(e) => {
                  markDirty();
                  setEvOrganizer(e.target.value);
                }}
                className="min-h-9 rounded-field border border-control-border bg-surface px-2.5 text-xs text-ink"
              />
            </label>
            <label className="grid gap-1 text-xs font-semibold text-ink sm:col-span-2">
              <span>Điều kiện tham dự</span>
              <input
                value={evConditions}
                onChange={(e) => {
                  markDirty();
                  setEvConditions(e.target.value);
                }}
                className="min-h-9 rounded-field border border-control-border bg-surface px-2.5 text-xs text-ink"
              />
            </label>
            <label className="grid gap-1 text-xs font-semibold text-ink">
              <span>Mã địa điểm liên kết (tùy chọn)</span>
              <input
                value={evPlaceId}
                onChange={(e) => {
                  markDirty();
                  setEvPlaceId(e.target.value);
                }}
                className="min-h-9 rounded-field border border-control-border bg-surface px-2.5 text-xs text-ink"
              />
            </label>
            <label className="grid gap-1 text-xs font-semibold text-ink">
              <span>Mã trải nghiệm liên kết (tùy chọn)</span>
              <input
                value={evExperienceId}
                onChange={(e) => {
                  markDirty();
                  setEvExperienceId(e.target.value);
                }}
                className="min-h-9 rounded-field border border-control-border bg-surface px-2.5 text-xs text-ink"
              />
            </label>
          </div>
        )}
      </section>

      {/* Group 5: Hình ảnh (Edit only when sources exist) */}
      {mode === 'edit' && (
        <section className="grid gap-3 rounded-card border border-divider bg-surface p-5 shadow-card">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-ink">
                5. Hình ảnh gắn nguồn ({images.length})
              </h2>
              <p className="mt-0.5 text-xs text-ink-secondary">
                Mỗi hình ảnh phải gắn với một nguồn xác minh hợp lệ và ghi rõ
                tác giả, giấy phép.
              </p>
            </div>
            {availableSources.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  markDirty();
                  setImages([
                    ...images,
                    {
                      url: '',
                      alt: title || 'Hình ảnh minh họa',
                      attribution: '',
                      license: '',
                      licenseUrl: '',
                      sourceId: availableSources[0]!.id,
                    },
                  ]);
                }}
                className="inline-flex min-h-9 items-center gap-1 rounded-field border border-primary px-3 text-xs font-bold text-primary hover:bg-selection-soft"
              >
                <PlusIcon size={14} />
                <span>Thêm hình ảnh</span>
              </button>
            )}
          </div>

          {availableSources.length === 0 ? (
            <p className="rounded-field bg-canvas p-3 text-xs text-ink-secondary">
              Chưa có nguồn xác minh nào. Hãy thêm nguồn ở trang Chi tiết trước
              khi đính kèm hình ảnh.
            </p>
          ) : (
            images.map((img, idx) => (
              <div
                key={idx}
                className="grid gap-2.5 rounded-field border border-divider bg-canvas p-3 sm:grid-cols-2"
              >
                <input
                  required
                  type="url"
                  placeholder="Đường dẫn ảnh (URL)"
                  value={img.url}
                  onChange={(e) => {
                    markDirty();
                    const next = [...images];
                    next[idx] = { ...img, url: e.target.value };
                    setImages(next);
                  }}
                  className="min-h-9 rounded-field border border-control-border bg-surface px-2.5 text-xs"
                />
                <input
                  required
                  placeholder="Mô tả ảnh"
                  value={img.alt}
                  onChange={(e) => {
                    markDirty();
                    const next = [...images];
                    next[idx] = { ...img, alt: e.target.value };
                    setImages(next);
                  }}
                  className="min-h-9 rounded-field border border-control-border bg-surface px-2.5 text-xs"
                />
                <input
                  required
                  placeholder="Tác giả ảnh"
                  value={img.attribution}
                  onChange={(e) => {
                    markDirty();
                    const next = [...images];
                    next[idx] = { ...img, attribution: e.target.value };
                    setImages(next);
                  }}
                  className="min-h-9 rounded-field border border-control-border bg-surface px-2.5 text-xs"
                />
                <input
                  required
                  placeholder="Tên giấy phép (ví dụ: CC BY-SA 3.0)"
                  value={img.license}
                  onChange={(e) => {
                    markDirty();
                    const next = [...images];
                    next[idx] = { ...img, license: e.target.value };
                    setImages(next);
                  }}
                  className="min-h-9 rounded-field border border-control-border bg-surface px-2.5 text-xs"
                />
                <input
                  required
                  type="url"
                  placeholder="Liên kết giấy phép"
                  value={img.licenseUrl}
                  onChange={(e) => {
                    markDirty();
                    const next = [...images];
                    next[idx] = { ...img, licenseUrl: e.target.value };
                    setImages(next);
                  }}
                  className="min-h-9 rounded-field border border-control-border bg-surface px-2.5 text-xs"
                />
                <div className="flex items-center gap-2">
                  <select
                    value={img.sourceId}
                    onChange={(e) => {
                      markDirty();
                      const next = [...images];
                      next[idx] = { ...img, sourceId: e.target.value };
                      setImages(next);
                    }}
                    className="min-h-9 flex-1 rounded-field border border-control-border bg-surface px-2 text-xs"
                  >
                    {availableSources.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.label} ({formatSourceOutcomeLabel(s.outcome)})
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => {
                      markDirty();
                      setImages(images.filter((_, i) => i !== idx));
                    }}
                    className="text-warm-ink"
                    aria-label="Xóa hình ảnh"
                  >
                    <TrashIcon size={16} />
                  </button>
                </div>
              </div>
            ))
          )}
        </section>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={busy} className="action-button">
          {busy
            ? 'Đang lưu…'
            : mode === 'create'
              ? 'Lưu bản nháp'
              : 'Lưu thay đổi'}
        </button>
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="min-h-11 rounded-field border border-control-border bg-surface px-4 text-xs font-bold text-ink hover:bg-canvas"
          >
            Hủy bỏ
          </button>
        )}
      </div>
    </form>
  );
}
