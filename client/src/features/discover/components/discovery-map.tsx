import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {
  ArrowSquareOutIcon,
  MapPinIcon,
  WarningCircleIcon,
} from '@phosphor-icons/react';
import type { CatalogItem } from '@goease/contracts';
import {
  formatDistanceLabel,
  formatKindLabel,
  formatPriceLabel,
} from '../utils/format-discovery';

const CAN_THO_CENTER: [number, number] = [10.0352, 105.7867];

function createPinIcon(isSelected: boolean) {
  const fill = isSelected ? '#FF8A5B' : '#334EAC';
  return L.divIcon({
    className: 'goease-map-pin',
    html: `<svg width="28" height="36" viewBox="0 0 28 36" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <path d="M14 0C6.268 0 0 6.268 0 14C0 24.5 14 36 14 36C14 36 28 24.5 28 14C28 6.268 21.732 0 14 0Z" fill="${fill}"/>
      <circle cx="14" cy="14" r="5.5" fill="#FFFFFF"/>
    </svg>`,
    iconSize: [28, 36],
    iconAnchor: [14, 36],
    popupAnchor: [0, -32],
  });
}

interface DiscoveryMapProps {
  items: CatalogItem[];
  total: number;
  hasNextPage: boolean;
  loadingMore?: boolean;
  targetOutingId?: string | undefined;
  backTo?: string | undefined;
  onLoadMore?: () => void;
  onSearchBbox?: (bbox: string) => void;
}

export function DiscoveryMap({
  items,
  total,
  hasNextPage,
  loadingMore = false,
  targetOutingId,
  backTo,
  onLoadMore,
  onSearchBbox,
}: DiscoveryMapProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);
  const [tileError, setTileError] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [bboxDirty, setBboxDirty] = useState(false);

  const mappableItems = useMemo(
    () =>
      items.filter((item) => item.locationVerified && item.location !== null),
    [items],
  );
  const selectedItem =
    mappableItems.find((item) => item.id === selectedId) ?? mappableItems[0];

  useEffect(() => {
    const container = containerRef.current;
    if (!container || mapRef.current) return;

    const map = L.map(container, {
      center: CAN_THO_CENTER,
      zoom: 12,
      zoomControl: true,
    });

    const tileLayer = L.tileLayer(
      'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
      {
        attribution:
          '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> contributors',
        maxZoom: 19,
      },
    );

    let tileErrors = 0;
    tileLayer.on('tileerror', () => {
      tileErrors += 1;
      if (tileErrors >= 3) {
        setTileError(true);
      }
    });
    tileLayer.on('tileload', () => {
      setTileError(false);
    });

    tileLayer.addTo(map);
    const group = L.layerGroup().addTo(map);

    map.on('moveend', () => {
      setBboxDirty(true);
    });

    mapRef.current = map;
    layerGroupRef.current = group;

    return () => {
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const group = layerGroupRef.current;
    if (!map || !group) return;

    group.clearLayers();

    if (mappableItems.length === 0) return;

    for (const item of mappableItems) {
      if (!item.location) continue;
      const latLng: [number, number] = [
        item.location.latitude,
        item.location.longitude,
      ];
      const marker = L.marker(latLng, {
        icon: createPinIcon(item.id === selectedItem?.id),
        title: item.title,
      });
      marker.on('click', () => {
        setSelectedId(item.id);
      });
      marker.on('keydown', ({ originalEvent }) => {
        if (originalEvent.key === 'Enter' || originalEvent.key === ' ') {
          L.DomEvent.stop(originalEvent);
          setSelectedId(item.id);
        }
      });
      marker.addTo(group);
    }
  }, [mappableItems, selectedItem?.id]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const bounds = L.latLngBounds(
      mappableItems.flatMap((item): [number, number][] =>
        item.location
          ? [[item.location.latitude, item.location.longitude]]
          : [],
      ),
    );
    if (bounds.isValid()) {
      map.fitBounds(bounds, { padding: [40, 40], maxZoom: 14, animate: false });
      setBboxDirty(false);
    }
  }, [mappableItems]);

  function handleSearchCurrentArea() {
    const map = mapRef.current;
    if (!map || !onSearchBbox) return;
    const b = map.getBounds();
    const west = Math.max(-180, b.getWest()).toFixed(5);
    const south = Math.max(-90, b.getSouth()).toFixed(5);
    const east = Math.min(180, b.getEast()).toFixed(5);
    const north = Math.min(90, b.getNorth()).toFixed(5);
    setBboxDirty(false);
    onSearchBbox(`${west},${south},${east},${north}`);
  }

  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-secondary">
        <p>
          Đang hiển thị{' '}
          <strong className="text-ink">{mappableItems.length}</strong> /{' '}
          <strong className="text-ink">{total}</strong> điểm có tọa độ đã đối
          chiếu nguồn.
        </p>
        <div className="flex flex-wrap items-center gap-2">
          {bboxDirty && onSearchBbox && (
            <button
              type="button"
              onClick={handleSearchCurrentArea}
              className="rounded-pill border border-primary bg-surface px-3 py-1.5 text-xs font-bold text-primary hover:bg-selection-soft"
            >
              Tìm trong vùng bản đồ này
            </button>
          )}
          {hasNextPage && onLoadMore && (
            <button
              type="button"
              disabled={loadingMore}
              onClick={onLoadMore}
              className="rounded-pill bg-primary px-3 py-1.5 text-xs font-bold text-on-primary disabled:opacity-60"
            >
              {loadingMore ? 'Đang tải thêm…' : 'Tải thêm điểm trên bản đồ'}
            </button>
          )}
        </div>
      </div>

      {tileError && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-field bg-warm-surface px-3.5 py-2.5 text-xs font-medium text-warm-ink"
        >
          <WarningCircleIcon
            size={18}
            className="shrink-0"
            aria-hidden="true"
          />
          <span>
            Không tải được lớp nền bản đồ từ OpenStreetMap. Bạn vẫn có thể xem
            danh sách điểm và mở chỉ đường bên dưới.
          </span>
        </div>
      )}

      <div className="relative overflow-hidden rounded-card border border-divider bg-featured-media">
        <div
          ref={containerRef}
          className="h-[340px] w-full md:h-[460px]"
          aria-label="Bản đồ các điểm đã đối chiếu tọa độ"
        />
        {mappableItems.length === 0 && (
          <div className="border-t border-divider bg-surface p-4 text-center text-xs text-ink-secondary">
            Không có điểm nào trong bộ lọc hiện tại có tọa độ đã đối chiếu.
          </div>
        )}
      </div>

      {selectedItem && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-card border border-divider bg-surface p-3.5 shadow-card">
          <div className="grid min-w-0 gap-1">
            <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-semibold text-primary">
              <MapPinIcon size={14} weight="fill" aria-hidden="true" />
              <span>{formatKindLabel(selectedItem.kind)}</span>
              <span>·</span>
              <span>Đã đối chiếu nguồn</span>
            </div>
            <h3 className="truncate text-sm font-extrabold text-ink">
              {selectedItem.title}
            </h3>
            <p className="text-xs text-ink-secondary">
              {formatPriceLabel(selectedItem.price)}
              {selectedItem.distanceMeters !== null
                ? ` · ${formatDistanceLabel(selectedItem.distanceMeters)}`
                : ''}
            </p>
            <p className="text-[11px] text-ink-secondary">
              Tọa độ là vị trí địa danh tham chiếu từ nguồn mở, chưa đảm bảo là
              cổng vào cụ thể.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link
              to={
                targetOutingId
                  ? `/kham-pha/${selectedItem.id}?targetOuting=${encodeURIComponent(targetOutingId)}`
                  : `/kham-pha/${selectedItem.id}`
              }
              state={backTo ? { backTo } : undefined}
              className="rounded-field bg-primary px-3.5 py-2 text-xs font-bold text-on-primary"
            >
              Xem chi tiết
            </Link>
            {selectedItem.directionsUrl && (
              <a
                href={selectedItem.directionsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 rounded-field border border-control-border bg-surface px-3.5 py-2 text-xs font-bold text-ink hover:bg-canvas"
              >
                <span>Chỉ đường</span>
                <ArrowSquareOutIcon size={14} aria-hidden="true" />
              </a>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
