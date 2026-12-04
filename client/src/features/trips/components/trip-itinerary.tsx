import { ArrowSquareOutIcon, MapPinIcon } from '@phosphor-icons/react';
import { tripDayDate, type PublicTrip } from '@goease/contracts';
import { formatTripDate } from '../utils/trip-dates';

export function TripItinerary({ trip }: { trip: PublicTrip }) {
  return (
    <ol className="grid gap-4">
      {trip.days.map((stops, index) => (
        <li
          key={index}
          className="min-w-0 rounded-card border border-divider bg-surface p-4 sm:p-5"
        >
          <h2 className="mb-3 text-section">
            Ngày {index + 1}{' '}
            <span className="text-sm font-normal text-ink-secondary">
              · {formatTripDate(tripDayDate(trip.startDate, index), true)}
            </span>
          </h2>
          {stops.length ? (
            <ol className="grid gap-2">
              {stops.map((stop, position) => {
                const photo = stop.catalog?.images[0];
                return (
                  <li
                    key={position}
                    className="flex flex-wrap items-center gap-3 rounded-field bg-canvas p-2.5"
                  >
                    {photo ? (
                      <img
                        src={photo.url}
                        alt=""
                        title={`Ảnh: ${photo.attribution} · ${photo.license}`}
                        width={68}
                        height={52}
                        loading="lazy"
                        referrerPolicy="no-referrer"
                        className="h-13 w-17 shrink-0 rounded-field object-cover"
                      />
                    ) : (
                      <span className="grid size-11 shrink-0 place-items-center rounded-field bg-selection-soft text-primary">
                        <MapPinIcon size={19} />
                      </span>
                    )}
                    <div className="min-w-36 flex-1">
                      <p className="break-words text-sm font-bold">
                        {stop.catalog?.title ?? 'Điểm đến không còn công khai'}
                      </p>
                      {(stop.time || stop.catalog?.address) && (
                        <p className="text-xs text-ink-secondary">
                          {[stop.time, stop.catalog?.address]
                            .filter(Boolean)
                            .join(' · ')}
                        </p>
                      )}
                      {photo && (
                        <p className="text-xs text-ink-secondary">
                          Ảnh: {photo.attribution} · {photo.license}
                        </p>
                      )}
                    </div>
                    {stop.catalog?.directionsUrl && (
                      <a
                        className="return-link shrink-0 text-sm"
                        href={stop.catalog.directionsUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        Chỉ đường <ArrowSquareOutIcon size={14} />
                      </a>
                    )}
                  </li>
                );
              })}
            </ol>
          ) : (
            <p className="text-sm text-ink-secondary">Chưa có điểm đến.</p>
          )}
        </li>
      ))}
    </ol>
  );
}
