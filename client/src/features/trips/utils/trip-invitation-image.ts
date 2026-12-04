import { tripDayDate, type PublicTrip } from '@goease/contracts';
import { formatTripDate } from './trip-dates';

export async function tripInvitationImage(trip: PublicTrip): Promise<Blob> {
  const canvas = document.createElement('canvas');
  canvas.width = 1080;
  canvas.height = 360 + trip.days.length * 112;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable');
  const theme = getComputedStyle(document.documentElement);
  const color = (name: string) =>
    theme.getPropertyValue('--color-' + name).trim();
  ctx.fillStyle = color('canvas');
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = color('hero-surface');
  ctx.fillRect(0, 0, canvas.width, 280);
  const logo = new Image();
  logo.src = '/brand/goease-g-32.svg';
  try {
    await logo.decode();
    ctx.drawImage(logo, 60, 44, 56, 56);
  } catch {
    /* Wordmark is still visible. */
  }
  ctx.fillStyle = color('on-primary');
  ctx.font = '800 36px system-ui';
  ctx.fillText('GoEase', 130, 83);
  ctx.font = '800 48px system-ui';
  ctx.fillText(trip.title, 60, 160, 960);
  ctx.fillStyle = color('selection-soft');
  ctx.font = '500 28px system-ui';
  ctx.fillText(
    `Cần Thơ · ${trip.days.length} ngày · Từ ${formatTripDate(trip.startDate)}`,
    60,
    217,
    960,
  );

  for (const [index, day] of trip.days.entries()) {
    const top = 312 + 112 * index;
    const names = day.map((stop) => stop.catalog?.title).filter(Boolean);
    const summary = names.slice(0, 2).join(' · ');
    ctx.fillStyle = color('primary');
    ctx.font = '800 29px system-ui';
    ctx.fillText(
      `Ngày ${index + 1} · ${formatTripDate(tripDayDate(trip.startDate, index))}`,
      60,
      top + 29,
    );
    ctx.fillStyle = color('ink');
    ctx.font = '500 26px system-ui';
    ctx.fillText(
      summary
        ? summary + (names.length > 2 ? ` · +${names.length - 2} điểm` : '')
        : 'Chưa có điểm công khai',
      60,
      top + 71,
      960,
    );
  }
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('PNG unavailable'))),
      'image/png',
    ),
  );
}
