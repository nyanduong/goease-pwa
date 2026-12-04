import { z } from 'zod';
import { discoveryTimeZone } from './discovery.js';
import {
  outingCatalogSchema,
  outingInvitationExpirySchema,
  outingShareTokenSchema,
} from './outings.js';

export const tripMinDays = 2;
export const tripMaxDays = 14;
export const tripMaxStopsPerDay = 10;
export const tripIdSchema = z.uuid().transform((id) => id.toLowerCase());
const version = z.number().int().min(1).max(2147483647);
const calendarDate = z.iso.date().refine((date) => !date.startsWith('0000-'));
const localTime = z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/);
const stop = z.strictObject({
  catalogItemId: tripIdSchema,
  time: localTime.nullable(),
});
const day = z
  .array(stop)
  .max(tripMaxStopsPerDay)
  .refine(
    (items) =>
      new Set(items.map((item) => item.catalogItemId)).size === items.length,
  );
const days = z.array(day).min(tripMinDays).max(tripMaxDays);
export function tripDayDate(startDate: string, index: number) {
  const date = new Date(startDate + 'T00:00:00Z');
  date.setUTCDate(date.getUTCDate() + index);
  return date.toISOString().slice(0, 10);
}

export const tripWriteSchema = z
  .strictObject({
    title: z.string().trim().min(1).max(120),
    startDate: calendarDate,
    days,
  })
  .refine(
    (trip) =>
      calendarDate.safeParse(trip.startDate).success &&
      calendarDate.safeParse(tripDayDate(trip.startDate, trip.days.length - 1))
        .success,
  );
export const tripCreateSchema = z.strictObject({
  requestId: tripIdSchema,
  trip: tripWriteSchema,
});
export const tripUpdateSchema = z.strictObject({
  version,
  trip: tripWriteSchema,
});
export const tripDeleteSchema = z.strictObject({ version });
export const tripListQuerySchema = z.strictObject({
  page: z
    .string()
    .regex(/^[1-9]\d{0,3}$/)
    .transform(Number)
    .default(1),
});
export const tripInvitationRequestSchema = z.strictObject({
  version,
  // null is an explicit opt-in. A grant ID requests recovery only.
  expectedShareId: tripIdSchema.nullable(),
});
export const tripInvitationExpirySchema = outingInvitationExpirySchema;
export const tripInvitationSchema = z.strictObject({
  id: tripIdSchema,
  expiresAt: z.iso.datetime({ offset: true }),
});
const publicStop = z.strictObject({
  time: localTime.nullable(),
  catalog: outingCatalogSchema.nullable(),
});
const tripSummary = z.strictObject({
  id: tripIdSchema,
  title: z.string(),
  startDate: calendarDate,
  dayCount: z.number().int().min(tripMinDays).max(tripMaxDays),
  updatedAt: z.iso.datetime({ offset: true }),
});
export const tripResultSchema = z.strictObject({
  ...tripSummary.shape,
  version,
  days: z.array(z.array(publicStop.extend({ catalogItemId: tripIdSchema }))),
  invitation: tripInvitationSchema.nullable(),
});
export const tripResponseSchema = z.strictObject({
  ok: z.literal(true),
  data: tripResultSchema,
});
export const tripListResponseSchema = z.strictObject({
  ok: z.literal(true),
  data: z.strictObject({
    items: z.array(tripSummary),
    hasNextPage: z.boolean(),
  }),
});
export const tripDeletedResponseSchema = z.strictObject({
  ok: z.literal(true),
  data: z.strictObject({ deleted: z.literal(true) }),
});
export const tripInvitationResponseSchema = z.strictObject({
  ok: z.literal(true),
  data: tripInvitationSchema.extend({
    sharePath: z.string().regex(/^\/chia-se\/chuyen-di#[A-Za-z0-9_-]{43}$/),
  }),
});
export const tripInvitationChangedResponseSchema = z.strictObject({
  ok: z.literal(true),
  data: tripInvitationSchema.nullable(),
});
export const tripShareTokenSchema = outingShareTokenSchema;
export const publicTripResponseSchema = z.strictObject({
  ok: z.literal(true),
  data: z.strictObject({
    title: z.string(),
    startDate: calendarDate,
    timeZone: z.literal(discoveryTimeZone),
    updatedAt: z.iso.datetime({ offset: true }),
    expiresAt: z.iso.datetime({ offset: true }),
    days: z.array(z.array(publicStop)),
  }),
});
export type TripWrite = z.infer<typeof tripWriteSchema>;
export type Trip = z.infer<typeof tripResultSchema>;
export type TripInvitation = z.infer<typeof tripInvitationSchema>;
export type TripInvitationLink = z.infer<
  typeof tripInvitationResponseSchema
>['data'];
export type PublicTrip = z.infer<typeof publicTripResponseSchema>['data'];
