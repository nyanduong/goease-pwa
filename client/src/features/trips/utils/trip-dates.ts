import { discoveryTimeZone } from '@goease/contracts';

export function todayInCanTho() {
  return new Intl.DateTimeFormat('sv-SE', {
    timeZone: discoveryTimeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format();
}
export function formatTripDate(day: string, wide = false) {
  return new Intl.DateTimeFormat('vi-VN', {
    timeZone: 'UTC',
    day: 'numeric',
    month: wide ? 'long' : 'numeric',
    ...(wide ? { weekday: 'long' } : {}),
  }).format(new Date(day + 'T00:00:00Z'));
}
