import { useState } from 'react';
import { ImageBrokenIcon, MapPinIcon } from '@phosphor-icons/react';
import type { CatalogItem } from '@goease/contracts';

interface DiscoveryMediaProps {
  images: CatalogItem['images'];
  title: string;
  aspectClass?: string;
  showLicense?: boolean;
  compact?: boolean;
}

export function DiscoveryMedia({
  images,
  title,
  aspectClass = 'h-40',
  showLicense = false,
  compact = false,
}: DiscoveryMediaProps) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const primary = images[0];
  const hasWorkingImage = primary && primary.url !== failedUrl;

  if (!hasWorkingImage) {
    return (
      <div
        className={`relative flex flex-col items-center justify-center gap-1.5 overflow-hidden bg-gradient-to-br from-featured-media via-selection-soft to-switch-track text-ink-secondary ${aspectClass}`}
      >
        <div className="grid size-10 place-items-center rounded-icon-tile bg-surface/80 text-primary shadow-xs">
          {primary ? (
            <ImageBrokenIcon
              size={compact ? 18 : 22}
              weight="duotone"
              aria-hidden="true"
            />
          ) : (
            <MapPinIcon
              size={compact ? 18 : 22}
              weight="duotone"
              aria-hidden="true"
            />
          )}
        </div>
        {!compact && (
          <span className="px-3 text-center text-[11px] font-medium text-ink-secondary/90">
            {primary
              ? 'Không tải được ảnh từ nguồn ngoài'
              : 'Chưa có ảnh đối chiếu'}
          </span>
        )}
      </div>
    );
  }

  return (
    <div className={`relative overflow-hidden bg-featured-media ${aspectClass}`}>
      <img
        src={primary.url}
        alt={primary.alt || title}
        loading="lazy"
        onError={() => setFailedUrl(primary.url)}
        className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.02] motion-reduce:transition-none motion-reduce:group-hover:scale-100"
      />
      {showLicense && (
        <div className="absolute inset-x-0 bottom-0 flex flex-wrap items-center justify-between gap-1 bg-media-label px-2.5 py-1 text-[11px] text-selection-soft">
          <span className="truncate">Ảnh: {primary.attribution}</span>
          <a
            href={primary.licenseUrl}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => e.stopPropagation()}
            className="shrink-0 font-semibold text-on-primary underline underline-offset-2 hover:text-selection-soft"
          >
            {primary.license}
          </a>
        </div>
      )}
    </div>
  );
}
