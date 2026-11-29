import type { CatalogItem } from '@goease/contracts';

const vndFormatter = new Intl.NumberFormat('vi-VN');
const dateTimeFormatter = new Intl.DateTimeFormat('vi-VN', {
  timeZone: 'Asia/Ho_Chi_Minh',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});

const weekdayLabels: Record<number, string> = {
  1: 'Thứ 2',
  2: 'Thứ 3',
  3: 'Thứ 4',
  4: 'Thứ 5',
  5: 'Thứ 6',
  6: 'Thứ 7',
  7: 'Chủ nhật',
};

export function formatKindLabel(kind: CatalogItem['kind']): string {
  switch (kind) {
    case 'place':
      return 'Địa điểm';
    case 'experience':
      return 'Trải nghiệm';
    case 'event':
      return 'Sự kiện';
  }
}

export function formatPriceLabel(price: CatalogItem['price']): string {
  if (price.status === 'unknown') return 'Chưa rõ giá';
  if (price.status === 'free') return 'Miễn phí';
  if (price.min !== null && price.max !== null) {
    if (price.min === price.max) {
      return `${vndFormatter.format(price.min)} ₫`;
    }
    return `${vndFormatter.format(price.min)} – ${vndFormatter.format(price.max)} ₫`;
  }
  return 'Có mức giá';
}

export function formatMinutes(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function formatScheduleLabel(schedule: CatalogItem['schedule']): string {
  if (schedule.status === 'unknown') return 'Chưa rõ giờ';
  if (schedule.status === 'by_arrangement') {
    return schedule.summary ?? 'Theo lịch hẹn';
  }
  if (schedule.summary) return schedule.summary;
  if (schedule.windows.length === 0) return 'Có lịch theo tuần';
  const first = schedule.windows[0];
  if (!first) return 'Có lịch theo tuần';
  const day = weekdayLabels[first.weekday] ?? `Ngày ${first.weekday}`;
  const range = `${formatMinutes(first.opensMinute)}–${formatMinutes(first.closesMinute)}`;
  return schedule.windows.length > 1
    ? `${day} ${range} (+${schedule.windows.length - 1} khung giờ)`
    : `${day} ${range}`;
}

export function formatWeeklyWindows(
  windows: CatalogItem['schedule']['windows'],
): string[] {
  return windows.map((w) => {
    const day = weekdayLabels[w.weekday] ?? `Ngày ${w.weekday}`;
    return `${day}: ${formatMinutes(w.opensMinute)} – ${formatMinutes(w.closesMinute)}`;
  });
}

export function formatDistanceLabel(meters: number | null): string | null {
  if (meters === null) return null;
  if (meters < 1000) {
    return `~${Math.round(meters)} m (đường chim bay)`;
  }
  return `~${(meters / 1000).toFixed(1)} km (đường chim bay)`;
}

export function formatEventStateLabel(
  state: CatalogItem['eventState'],
): string | null {
  switch (state) {
    case 'upcoming':
      return 'Sắp diễn ra';
    case 'ongoing':
      return 'Đang diễn ra';
    case 'expired':
      return 'Đã hết hạn';
    case 'cancelled':
      return 'Đã hủy';
    default:
      return null;
  }
}

export function formatDateTimeVN(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return dateTimeFormatter.format(date);
}

export function getCategoryTone(categoryCode: string): 'warm' | 'cobalt' {
  return categoryCode === 'am-thuc' ? 'warm' : 'cobalt';
}
