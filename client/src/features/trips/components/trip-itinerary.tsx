import { ArrowSquareOutIcon, MapPinIcon } from '@phosphor-icons/react';
import { tripDayDate, type PublicTrip } from '@goease/contracts';
import { formatTripDate } from '../utils/trip-dates';

export function TripItinerary({
  trip,
  layout = 'stack',
}: {
  trip: Pick<PublicTrip, 'startDate' | 'days'>;
  layout?: 'stack' | 'day-columns';
}) {
  const dayColumns = layout === 'day-columns';
  const DayHeading = dayColumns ? 'h3' : 'h2';

  return (
    <ol
      className={
        dayColumns ? 'grid min-w-0 gap-4 lg:grid-cols-2 lg:gap-6' : 'grid gap-4'
      }
    >
      {trip.days.map((stops, index) => (
        <li
          key={index}
          id={`trip-day-${index + 1}`}
          className="min-w-0 scroll-mt-24 rounded-card border border-divider bg-surface p-4 sm:p-5"
        >
          <DayHeading
            className={
              dayColumns ? 'text-section sm:text-xl' : 'mb-3 text-section'
            }
          >
            Ngày {index + 1}{' '}
            {!dayColumns && (
              <span className="text-sm font-normal text-ink-secondary">
                · {formatTripDate(tripDayDate(trip.startDate, index), true)}
              </span>
            )}
          </DayHeading>
          {dayColumns && (
            <p className="mt-1 mb-4 text-sm text-ink-secondary">
              {formatTripDate(tripDayDate(trip.startDate, index), true)} ·{' '}
              {stops.length} điểm
            </p>
          )}
          {stops.length ? (
            <ol
              className={
                dayColumns && stops.length > 1
                  ? 'relative grid gap-2 before:pointer-events-none before:absolute before:top-8 before:bottom-8 before:left-[13px] before:w-px before:bg-divider'
                  : 'grid gap-2'
              }
            >
              {stops.map((stop, position) => {
                const photo = stop.catalog?.images[0];
                return (
                  <li
                    key={position}
                    className={
                      dayColumns
                        ? 'grid grid-cols-[1.75rem_minmax(0,1fr)] items-center gap-2 sm:gap-3'
                        : undefined
                    }
                  >
                    {dayColumns && (
                      <span
                        aria-hidden="true"
                        className="relative grid size-7 place-items-center rounded-full border border-divider bg-selection-soft text-xs font-bold text-primary"
                      >
                        {position + 1}
                      </span>
                    )}
                    <div className="flex flex-wrap items-center gap-3 rounded-field bg-canvas p-2.5">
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
                          <MapPinIcon size={19} aria-hidden="true" />
                        </span>
                      )}
                      <div
                        className={
                          dayColumns
                            ? 'min-w-0 flex-1 basis-32'
                            : 'min-w-36 flex-1'
                        }
                      >
                        <p className="break-words text-sm font-bold">
                          {stop.catalog?.title ??
                            'Điểm đến không còn công khai'}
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
                    </div>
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
