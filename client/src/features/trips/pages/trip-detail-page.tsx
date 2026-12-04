import {
  CalendarDotsIcon,
  MapPinIcon,
  PencilSimpleIcon,
  ShareNetworkIcon,
} from '@phosphor-icons/react';
import { tripDayDate, type Trip } from '@goease/contracts';
import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { SavedTripScreen } from '../components/saved-trip-screen';
import { TripInvitationDialog } from '../components/trip-invitation-dialog';
import { TripItinerary } from '../components/trip-itinerary';
import { formatTripDateRange } from '../utils/trip-dates';
import { tripDetailPath, tripEditPath } from '../utils/trip-paths';

export function TripDetailPage() {
  const { id } = useParams();
  if (!id) return null;
  return (
    <SavedTripScreen id={id} returnTo={tripDetailPath(id)}>
      {(trip) => <TripDetail trip={trip} />}
    </SavedTripScreen>
  );
}

function TripDetail({ trip }: { trip: Trip }) {
  const [invitation, setInvitation] = useState(trip.invitation);
  const [showInvitation, setShowInvitation] = useState(false);
  const stopCount = trip.days.reduce((count, day) => count + day.length, 0);
  const hasPublicStop = trip.days.some((day) =>
    day.some((stop) => stop.catalog),
  );

  return (
    <div className="grid min-w-0 gap-5 lg:gap-6">
      <nav
        aria-label="Vị trí trong GoEase"
        className="flex flex-wrap items-center gap-2 text-sm text-ink-secondary"
      >
        <Link
          to="/di-choi"
          aria-label="Quay lại Đi chơi"
          className="inline-flex min-h-8 items-center font-bold text-primary hover:underline"
        >
          Đi chơi
        </Link>
        <span aria-hidden="true">/</span>
        <span aria-current="page">Chuyến nhiều ngày</span>
      </nav>
      <header className="grid gap-5 rounded-hero bg-hero-surface px-5 py-6 text-on-primary sm:px-8 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center lg:gap-8 lg:py-8">
        <div className="min-w-0">
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm font-semibold text-selection-soft">
            <span className="inline-flex items-center gap-1.5">
              <MapPinIcon size={17} aria-hidden="true" /> Cần Thơ
            </span>
            <span aria-hidden="true">·</span>
            <span>
              {trip.dayCount} ngày · {stopCount} điểm
            </span>
          </p>
          <h1 className="mt-2 break-words text-hero sm:text-4xl">
            {trip.title}
          </h1>
          <p className="mt-3 inline-flex flex-wrap items-center gap-2 text-sm text-selection-soft">
            <CalendarDotsIcon size={17} aria-hidden="true" />
            {formatTripDateRange(
              trip.startDate,
              tripDayDate(trip.startDate, trip.dayCount - 1),
            )}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={!invitation && !hasPublicStop}
            className="action-button gap-2 disabled:opacity-55"
            onClick={() => setShowInvitation(true)}
          >
            <ShareNetworkIcon size={18} aria-hidden="true" /> Rủ bạn cùng đi
          </button>
          <Link
            to={tripEditPath(trip.id)}
            className="inline-flex min-h-11 items-center gap-2 rounded-field border border-white/40 bg-hero-media px-4 text-sm font-bold text-on-primary hover:bg-white/10"
          >
            <PencilSimpleIcon size={17} aria-hidden="true" /> Chỉnh sửa lịch
            trình
          </Link>
        </div>
      </header>

      {!invitation && !hasPublicStop && (
        <p className="text-sm text-ink-secondary">
          Thêm ít nhất một điểm công khai để gửi lời mời.
        </p>
      )}

      <section
        aria-labelledby="trip-itinerary-heading"
        className="grid min-w-0 gap-4"
      >
        <h2 id="trip-itinerary-heading" className="text-section sm:text-2xl">
          Lịch trình theo ngày
        </h2>
        <TripItinerary trip={trip} layout="day-columns" />
      </section>
      {showInvitation && (
        <TripInvitationDialog
          trip={trip}
          invitation={invitation}
          onChange={setInvitation}
          onClose={() => setShowInvitation(false)}
        />
      )}
    </div>
  );
}
