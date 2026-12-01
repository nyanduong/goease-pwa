import { z } from 'zod';
import { catalogItemSchema, discoveryTimeZone } from './discovery.js';

const instant = z.iso
  .datetime({ offset: true })
  .transform((value) => new Date(value).toISOString())
  .pipe(
    z.iso
      .datetime({ offset: true })
      .refine((value) => !value.startsWith('0000-')),
  );
const uuid = z.uuid().transform((value) => value.toLowerCase());
export const outingExpectedAccountHeader = 'X-GoEase-Expected-Account-Id';
export const outingExpectedAccountIdSchema = uuid;
const version = z.number().int().min(1).max(2147483647);
export const outingStatusSchema = z.enum(['draft', 'ready']);
export const outingChoiceSchema = z.strictObject({
  catalogItemId: uuid,
  note: z.string().trim().max(500).nullable(),
});
export const outingWriteSchema = z
  .strictObject({
    title: z.string().trim().min(1).max(120),
    proposedTime: instant.nullable(),
    status: outingStatusSchema,
    items: z.array(outingChoiceSchema).max(5),
  })
  .refine(
    (value) => value.status !== 'ready' || value.items.length >= 1,
    'A ready outing needs 1–5 choices.',
  )
  .refine(
    (value) =>
      new Set(value.items.map((item) => item.catalogItemId)).size ===
      value.items.length,
    'Duplicate choices are not allowed.',
  );
export const outingCreateSchema = z.strictObject({
  clientRequestId: uuid,
  outing: outingWriteSchema,
});
export const outingUpdateSchema = z.strictObject({
  version,
  outing: outingWriteSchema,
});
export const outingDeleteSchema = z.strictObject({ version });
export const outingShareCreateSchema = z.strictObject({
  version,
  expiresAt: instant,
});
export const outingShareRevokeSchema = z.strictObject({});
export const outingInvitationEnsureSchema = z.strictObject({
  version,
  expiresAt: instant.optional(),
});
export const outingInvitationExpirySchema = z.strictObject({
  expiresAt: instant,
});
const pageNumber = z
  .string()
  .regex(/^[1-9]\d{0,3}$/)
  .transform(Number);
export const outingListQuerySchema = z.strictObject({
  page: pageNumber.default(1),
  pageSize: z
    .string()
    .regex(/^[1-9]\d?$/)
    .transform(Number)
    .pipe(z.number().max(50))
    .default(12),
  status: outingStatusSchema.optional(),
});
export const outingShareListQuerySchema = outingListQuerySchema.omit({
  status: true,
});

// Explicit public card allowlist. Account, source-review and private note fields
// can never become shared by adding fields to the owner DTO.
export const outingCatalogSchema = z.strictObject({
  id: catalogItemSchema.shape.id,
  kind: catalogItemSchema.shape.kind,
  title: catalogItemSchema.shape.title,
  summary: catalogItemSchema.shape.summary,
  areaCode: catalogItemSchema.shape.areaCode,
  address: catalogItemSchema.shape.address,
  location: catalogItemSchema.shape.location,
  price: catalogItemSchema.shape.price,
  schedule: catalogItemSchema.shape.schedule,
  images: catalogItemSchema.shape.images,
  eventState: catalogItemSchema.shape.eventState,
  directionsUrl: catalogItemSchema.shape.directionsUrl,
});
const publicChoice = z.strictObject({
  position: z.number().int().min(1).max(5),
  availability: z.enum(['available', 'unavailable']),
  catalog: outingCatalogSchema.nullable(),
});
export const outingSchema = z.strictObject({
  id: z.uuid(),
  title: z.string(),
  proposedTime: instant.nullable(),
  timeZone: z.literal(discoveryTimeZone),
  status: outingStatusSchema,
  version,
  items: z.array(publicChoice.extend(outingChoiceSchema.shape)).max(5),
  createdAt: instant,
  updatedAt: instant,
});
const pagination = {
  page: z.number().int().positive(),
  pageSize: z.number().int().positive(),
  total: z.number().int().nonnegative(),
  hasNextPage: z.boolean(),
};
export const outingResponseSchema = z.strictObject({
  ok: z.literal(true),
  data: outingSchema,
});
export const outingCreateResponseSchema = z.strictObject({
  ok: z.literal(true),
  data: z.strictObject({ outing: outingSchema, replayed: z.boolean() }),
});
export const outingListResponseSchema = z.strictObject({
  ok: z.literal(true),
  data: z.strictObject({ items: z.array(outingSchema), ...pagination }),
});
export const outingDeleteResponseSchema = z.strictObject({
  ok: z.literal(true),
  data: z.strictObject({ deleted: z.literal(true) }),
});
export const outingShareSchema = z.strictObject({
  id: z.uuid(),
  outingVersion: version,
  createdAt: instant,
  expiresAt: instant,
  revokedAt: instant.nullable(),
  status: z.enum(['active', 'expired', 'revoked']),
});
export const outingShareTokenSchema = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
export const outingShareCreateResponseSchema = z.strictObject({
  ok: z.literal(true),
  data: z.strictObject({
    share: outingShareSchema,
    token: outingShareTokenSchema,
    sharePath: z.string(),
  }),
});
export const outingShareListResponseSchema = z.strictObject({
  ok: z.literal(true),
  data: z.strictObject({ items: z.array(outingShareSchema), ...pagination }),
});
export const outingShareRevokeResponseSchema = z.strictObject({
  ok: z.literal(true),
  data: z.strictObject({ revoked: z.literal(true) }),
});
export const outingInvitationStatusResponseSchema = z.strictObject({
  ok: z.literal(true),
  data: z.strictObject({ activeShare: outingShareSchema.nullable() }),
});
export const outingInvitationResponseSchema =
  outingShareCreateResponseSchema.refine(
    ({ data }) => data.sharePath === `/chia-se/loi-moi#${data.token}`,
  );
export type OutingInvitationEnsure = z.input<
  typeof outingInvitationEnsureSchema
>;
export type OutingInvitationResult = z.infer<
  typeof outingInvitationResponseSchema
>['data'];
export const outingInvitationExpiryResponseSchema = z.strictObject({
  ok: z.literal(true),
  data: outingShareSchema,
});
export const publicOutingResponseSchema = z.strictObject({
  ok: z.literal(true),
  data: z.strictObject({
    title: z.string(),
    proposedTime: instant.nullable(),
    timeZone: z.literal(discoveryTimeZone),
    sharedAt: instant,
    expiresAt: instant,
    items: z.array(publicChoice).min(1).max(5),
  }),
});
export const outingErrorCodes = [
  'INVITATION_KEY_UNAVAILABLE',
  'UNAUTHENTICATED',
  'DATABASE_NOT_CONFIGURED',
  'INVALID_REQUEST',
  'PAYLOAD_TOO_LARGE',
  'UNSUPPORTED_MEDIA_TYPE',
  'INTERNAL_ERROR',
  'INVALID_INPUT',
  'NOT_FOUND',
  'FORBIDDEN',
  'INVALID_ORIGIN',
  'ACCOUNT_CONTEXT_CHANGED',
  'CONFLICT',
  'CATALOG_UNAVAILABLE',
  'OUTING_INCOMPLETE',
  'IDEMPOTENCY_CONFLICT',
  'OUTING_REMOVED',
  'DATABASE_UNAVAILABLE',
] as const;
export const publicOutingInvitationResponseSchema = z.strictObject({
  ok: z.literal(true),
  data: publicOutingResponseSchema.shape.data.extend({
    mode: z.enum(['snapshot', 'live']),
    updatedAt: instant,
  }),
});
export type PublicOutingInvitation = z.infer<
  typeof publicOutingInvitationResponseSchema
>['data'];
export type OutingWrite = z.infer<typeof outingWriteSchema>;
export type OutingChoice = z.infer<typeof outingChoiceSchema>;
export type OutingCreate = z.infer<typeof outingCreateSchema>;
export type OutingUpdate = z.infer<typeof outingUpdateSchema>;
export type Outing = z.infer<typeof outingSchema>;
export type OutingCatalog = z.infer<typeof outingCatalogSchema>;
export type OutingShare = z.infer<typeof outingShareSchema>;
export type OutingListQuery = z.infer<typeof outingListQuerySchema>;
export type PublicOuting = z.infer<typeof publicOutingResponseSchema>['data'];
export type OutingShareCreate = z.infer<typeof outingShareCreateSchema>;
export type OutingCreateResult = z.infer<
  typeof outingCreateResponseSchema
>['data'];
export type OutingShareCreateResult = z.infer<
  typeof outingShareCreateResponseSchema
>['data'];
export type OutingDelete = z.infer<typeof outingDeleteSchema>;
export type OutingShareRevoke = z.infer<typeof outingShareRevokeSchema>;
export type OutingListQueryInput = z.input<typeof outingListQuerySchema>;
export type OutingShareListQueryInput = z.input<
  typeof outingShareListQuerySchema
>;
export type OutingResponse = z.infer<typeof outingResponseSchema>;
export type OutingCreateResponse = z.infer<typeof outingCreateResponseSchema>;
export type OutingListResponse = z.infer<typeof outingListResponseSchema>;
export type OutingDeleteResponse = z.infer<typeof outingDeleteResponseSchema>;
export type OutingShareCreateResponse = z.infer<
  typeof outingShareCreateResponseSchema
>;
export type OutingShareListResponse = z.infer<
  typeof outingShareListResponseSchema
>;
export type OutingShareRevokeResponse = z.infer<
  typeof outingShareRevokeResponseSchema
>;
export type PublicOutingResponse = z.infer<typeof publicOutingResponseSchema>;
