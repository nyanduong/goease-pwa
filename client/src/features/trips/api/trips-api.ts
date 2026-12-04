import {
  outingExpectedAccountHeader,
  publicTripResponseSchema,
  tripDeletedResponseSchema,
  tripInvitationChangedResponseSchema,
  tripInvitationResponseSchema,
  tripListResponseSchema,
  tripResponseSchema,
  type TripWrite,
} from '@goease/contracts';
import { getApi, mutateApi } from '../../../shared/api/client';

export async function listTrips(page: number, signal: AbortSignal) {
  return (
    await getApi(`/trips?page=${page}`, tripListResponseSchema.parse, signal)
  ).data;
}
export async function readTrip(id: string, signal: AbortSignal) {
  return (
    await getApi(
      `/trips/${encodeURIComponent(id)}`,
      tripResponseSchema.parse,
      signal,
    )
  ).data;
}
export async function saveTrip(
  trip: TripWrite,
  context:
    { id: string; version: number } | { accountId: string; requestId: string },
  signal: AbortSignal,
) {
  const result =
    'id' in context
      ? await mutateApi(
          `/trips/${encodeURIComponent(context.id)}`,
          'PUT',
          { trip, version: context.version },
          tripResponseSchema.parse,
          undefined,
          signal,
        )
      : await mutateApi(
          '/trips',
          'POST',
          { trip, requestId: context.requestId },
          tripResponseSchema.parse,
          { [outingExpectedAccountHeader]: context.accountId },
          signal,
        );
  return result.data;
}
export async function deleteTrip(
  id: string,
  version: number,
  signal: AbortSignal,
) {
  await mutateApi(
    `/trips/${encodeURIComponent(id)}`,
    'DELETE',
    { version },
    tripDeletedResponseSchema.parse,
    undefined,
    signal,
  );
}
export async function inviteToTrip(
  id: string,
  version: number,
  expectedShareId: string | null,
  signal: AbortSignal,
) {
  return (
    await mutateApi(
      `/trips/${encodeURIComponent(id)}/invitation`,
      'PUT',
      { version, expectedShareId },
      tripInvitationResponseSchema.parse,
      undefined,
      signal,
    )
  ).data;
}
export async function changeTripInvitation(
  id: string,
  shareId: string,
  expiresAt: string | null,
  signal: AbortSignal,
) {
  return (
    await mutateApi(
      `/trips/${encodeURIComponent(id)}/invitation/${encodeURIComponent(shareId)}`,
      expiresAt === null ? 'DELETE' : 'PATCH',
      expiresAt === null ? {} : { expiresAt },
      tripInvitationChangedResponseSchema.parse,
      undefined,
      signal,
    )
  ).data;
}
export async function readSharedTrip(token: string, signal: AbortSignal) {
  return (
    await getApi(
      '/shared/trips/invitation',
      publicTripResponseSchema.parse,
      signal,
      {
        credentials: 'omit',
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: 'application/json',
        },
      },
    )
  ).data;
}
