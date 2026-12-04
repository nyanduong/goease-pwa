import type { PublicOutingInvitation } from '@goease/contracts';
import { formatKindLabel } from '../../discover/utils/format-discovery';
import { formatOutingDateTimeVN } from './vn-datetime';

const CARD_WIDTH = 1080;
const PADDING_X = 64;
const INNER_WIDTH = CARD_WIDTH - PADDING_X * 2;

const COLORS = {
  primary: '#334EAC',
  onPrimary: '#FFFFFF',
  canvas: '#F7F8FC',
  surface: '#FFFFFF',
  ink: '#202A46',
  inkSecondary: '#43516C',
  heroSurface: '#19264D',
  heroMedia: '#131E3D',
  selectionSoft: '#E9EDFA',
  divider: '#E1E5F0',
  decorativeCoral: '#FF8A5B',
  warmInk: '#8F352B',
  mediaLabel: 'rgba(14, 22, 43, 0.85)',
};

function loadImage(
  src: string,
  options: { crossOrigin?: string; timeoutMs?: number } = {},
): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    if (options.crossOrigin) {
      img.crossOrigin = options.crossOrigin;
    }
    img.referrerPolicy = 'no-referrer';
    let settled = false;
    const timer = window.setTimeout(() => {
      if (!settled) {
        settled = true;
        resolve(null);
      }
    }, options.timeoutMs ?? 4000);

    img.onload = () => {
      if (!settled) {
        settled = true;
        window.clearTimeout(timer);
        resolve(img);
      }
    };
    img.onerror = () => {
      if (!settled) {
        settled = true;
        window.clearTimeout(timer);
        resolve(null);
      }
    };
    img.src = src;
  });
}

function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.closePath();
}

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines = 2,
): string[] {
  const words = text.trim().split(/\s+/);
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = word;
      if (lines.length === maxLines) break;
    }
  }
  if (current && lines.length < maxLines) {
    lines.push(current);
  }
  if (lines.length === maxLines && words.length > 0) {
    const last = lines[maxLines - 1] ?? '';
    if (ctx.measureText(last).width > maxWidth) {
      let clipped = last;
      while (clipped.length > 1 && ctx.measureText(`${clipped}…`).width > maxWidth) {
        clipped = clipped.slice(0, -1);
      }
      lines[maxLines - 1] = `${clipped}…`;
    }
  }
  return lines;
}

function drawE2HeroFallback(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  itemCount: number,
) {
  ctx.save();
  ctx.fillStyle = COLORS.heroMedia;
  ctx.fillRect(x, y, w, h);

  // Decorative River Night Weekend circles
  ctx.fillStyle = 'rgba(51, 78, 172, 0.35)';
  ctx.beginPath();
  ctx.arc(x + w - 80, y + 30, 140, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = 'rgba(255, 138, 91, 0.25)';
  ctx.beginPath();
  ctx.arc(x + w - 210, y + h - 10, 96, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = COLORS.decorativeCoral;
  ctx.font = '700 22px system-ui, -apple-system, sans-serif';
  ctx.fillText('RIVER NIGHT WEEKEND', x + PADDING_X, y + 96);

  ctx.fillStyle = COLORS.onPrimary;
  ctx.font = '700 34px system-ui, -apple-system, sans-serif';
  ctx.fillText(
    `${itemCount} điểm hẹn đang chờ bạn`,
    x + PADDING_X,
    y + 148,
  );
  ctx.restore();
}

async function renderCardToCanvas(
  invitation: PublicOutingInvitation,
  useExternalPhoto: boolean,
): Promise<HTMLCanvasElement> {
  const firstAvailableWithImage = invitation.items.find(
    (item) =>
      item.availability === 'available' &&
      item.catalog &&
      item.catalog.images.length > 0,
  );
  const heroImageMeta = firstAvailableWithImage?.catalog?.images[0] ?? null;

  const [logoImg, heroImg] = await Promise.all([
    loadImage('/brand/goease-g-32.svg', { timeoutMs: 3000 }),
    useExternalPhoto && heroImageMeta
      ? loadImage(heroImageMeta.url, { crossOrigin: 'anonymous', timeoutMs: 4000 })
      : Promise.resolve(null),
  ]);

  const itemRowHeight = 104;
  const itemGap = 16;
  const itemsHeight =
    invitation.items.length * itemRowHeight +
    Math.max(0, invitation.items.length - 1) * itemGap;
  const headerHeight = invitation.proposedTime ? 290 : 236;
  const mediaHeight = 250;
  const bodyPaddingTop = 44;
  const footerHeight = 96;
  const totalHeight =
    headerHeight + mediaHeight + bodyPaddingTop + itemsHeight + footerHeight;

  const canvas = document.createElement('canvas');
  canvas.width = CARD_WIDTH;
  canvas.height = totalHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Trình duyệt không hỗ trợ xuất ảnh PNG.');
  }

  // Background
  ctx.fillStyle = COLORS.surface;
  ctx.fillRect(0, 0, CARD_WIDTH, totalHeight);

  // Hero Header
  ctx.fillStyle = COLORS.heroSurface;
  ctx.fillRect(0, 0, CARD_WIDTH, headerHeight);

  // Brand row: G logo + GoEase text wordmark
  if (logoImg) {
    ctx.drawImage(logoImg, PADDING_X, 46, 52, 52);
  }
  ctx.fillStyle = COLORS.onPrimary;
  ctx.font = '800 36px system-ui, -apple-system, sans-serif';
  ctx.fillText('GoEase', PADDING_X + 68, 84);

  // Mode badge
  const badgeText =
    invitation.mode === 'live' ? 'Rủ bạn đi chơi' : 'Bản chụp kèo';
  ctx.font = '700 22px system-ui, -apple-system, sans-serif';
  const badgeWidth = ctx.measureText(badgeText).width + 44;
  const badgeX = CARD_WIDTH - PADDING_X - badgeWidth;
  ctx.fillStyle = COLORS.heroMedia;
  roundRectPath(ctx, badgeX, 50, badgeWidth, 44, 22);
  ctx.fill();
  ctx.fillStyle = COLORS.selectionSoft;
  ctx.fillText(badgeText, badgeX + 22, 79);

  // Invite tagline
  ctx.fillStyle = COLORS.selectionSoft;
  ctx.font = '500 24px system-ui, -apple-system, sans-serif';
  ctx.fillText('Đi chơi cùng mình nhé!', PADDING_X, 146);

  // Title
  ctx.fillStyle = COLORS.onPrimary;
  ctx.font = '800 44px system-ui, -apple-system, sans-serif';
  const titleLines = wrapText(ctx, invitation.title, INNER_WIDTH, 2);
  titleLines.forEach((line, index) => {
    ctx.fillText(line, PADDING_X, 198 + index * 50);
  });

  // Proposed time pill
  if (invitation.proposedTime) {
    const timeText = formatOutingDateTimeVN(invitation.proposedTime);
    ctx.font = '600 22px system-ui, -apple-system, sans-serif';
    const timeWidth = Math.min(INNER_WIDTH, ctx.measureText(timeText).width + 44);
    const pillY = headerHeight - 66;
    ctx.fillStyle = COLORS.heroMedia;
    roundRectPath(ctx, PADDING_X, pillY, timeWidth, 44, 22);
    ctx.fill();
    ctx.fillStyle = COLORS.selectionSoft;
    ctx.fillText(timeText, PADDING_X + 22, pillY + 29);
  }

  // Media section (photo or E2 fallback)
  const mediaY = headerHeight;
  if (heroImg && heroImageMeta) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, mediaY, CARD_WIDTH, mediaHeight);
    ctx.clip();

    const scale = Math.max(
      CARD_WIDTH / heroImg.width,
      mediaHeight / heroImg.height,
    );
    const drawW = heroImg.width * scale;
    const drawH = heroImg.height * scale;
    const drawX = (CARD_WIDTH - drawW) / 2;
    const drawY = mediaY + (mediaHeight - drawH) / 2;
    ctx.drawImage(heroImg, drawX, drawY, drawW, drawH);

    // Attribution bar
    ctx.fillStyle = COLORS.mediaLabel;
    ctx.fillRect(0, mediaY + mediaHeight - 36, CARD_WIDTH, 36);
    ctx.fillStyle = COLORS.selectionSoft;
    ctx.font = '500 18px system-ui, -apple-system, sans-serif';
    ctx.fillText(
      `Ảnh: ${heroImageMeta.attribution} (${heroImageMeta.license})`,
      PADDING_X,
      mediaY + mediaHeight - 12,
    );
    ctx.restore();
  } else {
    drawE2HeroFallback(
      ctx,
      0,
      mediaY,
      CARD_WIDTH,
      mediaHeight,
      invitation.items.length,
    );
  }

  // Ordered items
  let currentY = mediaY + mediaHeight + bodyPaddingTop;
  for (const choice of invitation.items) {
    ctx.fillStyle = COLORS.canvas;
    roundRectPath(ctx, PADDING_X, currentY, INNER_WIDTH, itemRowHeight, 18);
    ctx.fill();
    ctx.strokeStyle = COLORS.divider;
    ctx.lineWidth = 2;
    ctx.stroke();

    // Position badge
    ctx.fillStyle = COLORS.primary;
    ctx.beginPath();
    ctx.arc(PADDING_X + 42, currentY + itemRowHeight / 2, 22, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = COLORS.onPrimary;
    ctx.font = '800 24px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(
      String(choice.position),
      PADDING_X + 42,
      currentY + itemRowHeight / 2 + 8,
    );
    ctx.textAlign = 'left';

    if (choice.availability === 'unavailable' || !choice.catalog) {
      ctx.fillStyle = COLORS.warmInk;
      ctx.font = '700 25px system-ui, -apple-system, sans-serif';
      ctx.fillText(
        'Điểm hẹn không còn công khai',
        PADDING_X + 84,
        currentY + 46,
      );
      ctx.fillStyle = COLORS.inkSecondary;
      ctx.font = '500 20px system-ui, -apple-system, sans-serif';
      ctx.fillText(`Vị trí #${choice.position}`, PADDING_X + 84, currentY + 78);
    } else {
      ctx.fillStyle = COLORS.ink;
      ctx.font = '700 26px system-ui, -apple-system, sans-serif';
      const itemTitle =
        wrapText(ctx, choice.catalog.title, INNER_WIDTH - 110, 1)[0] ??
        choice.catalog.title;
      ctx.fillText(itemTitle, PADDING_X + 84, currentY + 46);

      const subtitle = `${formatKindLabel(choice.catalog.kind)}${
        choice.catalog.address ? ` · ${choice.catalog.address}` : ''
      }`;
      ctx.fillStyle = COLORS.inkSecondary;
      ctx.font = '500 20px system-ui, -apple-system, sans-serif';
      const subLine = wrapText(ctx, subtitle, INNER_WIDTH - 110, 1)[0] ?? subtitle;
      ctx.fillText(subLine, PADDING_X + 84, currentY + 78);
    }

    currentY += itemRowHeight + itemGap;
  }

  // Footer
  const footerY = totalHeight - 54;
  ctx.strokeStyle = COLORS.divider;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(PADDING_X, footerY - 34);
  ctx.lineTo(CARD_WIDTH - PADDING_X, footerY - 34);
  ctx.stroke();

  ctx.fillStyle = COLORS.inkSecondary;
  ctx.font = '500 20px system-ui, -apple-system, sans-serif';
  const timeLabel = invitation.mode === 'live' ? 'Cập nhật: ' : 'Chụp lúc: ';
  ctx.fillText(
    `${timeLabel}${formatOutingDateTimeVN(invitation.updatedAt)}`,
    PADDING_X,
    footerY,
  );

  return canvas;
}

function canvasToPngBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) {
        resolve(blob);
      } else {
        reject(new Error('Không thể xuất ảnh PNG.'));
      }
    }, 'image/png');
  });
}

/**
 * Renders the invitation card to a valid PNG Blob.
 * If an external photo is missing or blocked by CORS, falls back cleanly to the E2 visual.
 */
export async function exportInvitationCardPng(
  invitation: PublicOutingInvitation,
): Promise<Blob> {
  try {
    const canvas = await renderCardToCanvas(invitation, true);
    return await canvasToPngBlob(canvas);
  } catch {
    // CORS taint or security restriction on external image: re-render with E2 fallback
    const fallbackCanvas = await renderCardToCanvas(invitation, false);
    return canvasToPngBlob(fallbackCanvas);
  }
}
