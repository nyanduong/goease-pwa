const vnFormatter = new Intl.DateTimeFormat('vi-VN', {
  timeZone: 'Asia/Ho_Chi_Minh',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});

const vnPartsFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Ho_Chi_Minh',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});

export function formatOutingDateTimeVN(iso: string | null): string {
  if (!iso) return 'Chưa chọn thời gian';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'Thời gian không hợp lệ';
  return `${vnFormatter.format(date)} (giờ Việt Nam)`;
}

/**
 * Converts an ISO instant to a `YYYY-MM-DDTHH:mm` string in Asia/Ho_Chi_Minh
 * regardless of the machine's local timezone.
 */
export function isoToVnDateTimeInput(iso: string | null): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const parts = vnPartsFormatter.formatToParts(date);
  const get = (type: string) =>
    parts.find((p) => p.type === type)?.value ?? '00';
  const hour = get('hour') === '24' ? '00' : get('hour');
  return `${get('year')}-${get('month')}-${get('day')}T${hour}:${get('minute')}`;
}

/**
 * Converts a `YYYY-MM-DDTHH:mm` input string (interpreted as Asia/Ho_Chi_Minh)
 * into an ISO-8601 string with `+07:00` offset, or null if empty/invalid.
 */
export function vnDateTimeInputToIso(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(trimmed)) return null;
  const iso = `${trimmed}:00+07:00`;
  const parsed = Date.parse(iso);
  if (Number.isNaN(parsed)) return null;
  const year = Number(trimmed.slice(0, 4));
  if (year < 1 || year > 9999) return null;
  return iso;
}
