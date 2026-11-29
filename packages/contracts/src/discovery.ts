import { z } from 'zod';

export const discoveryTimeZone = 'Asia/Ho_Chi_Minh' as const;
export const catalogKindSchema = z.enum(['place', 'experience', 'event']);
export const publicationSchema = z.enum(['draft', 'published']);
export const verificationStatusSchema = z.enum(['unverified', 'verified']);
const code = z
  .string()
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
  .max(100);
const shortText = z.string().trim().min(1).max(300);
const optionalText = z.string().trim().min(1).max(2000).nullable();
export const publicUrlSchema = z
  .url()
  .max(2000)
  .refine((value) => {
    const url = new URL(value);
    return (
      ['https:', 'http:'].includes(url.protocol) &&
      !url.username &&
      !url.password
    );
  }, 'Use an HTTP(S) URL without credentials.');
export const coordinateSchema = z.strictObject({
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
});
export const catalogPriceSchema = z
  .strictObject({
    status: z.enum(['unknown', 'free', 'known']),
    min: z.number().int().min(0).max(1000000000).nullable(),
    max: z.number().int().min(0).max(1000000000).nullable(),
    currency: z.literal('VND'),
    note: optionalText,
  })
  .refine(
    (p) =>
      p.status === 'unknown'
        ? p.min === null && p.max === null
        : p.status === 'free'
          ? p.min === 0 && p.max === 0
          : p.min !== null && p.max !== null && p.min > 0 && p.max >= p.min,
    'Unknown prices have no amount; free is zero; known is a positive range.',
  );
export const weeklyWindowSchema = z
  .strictObject({
    weekday: z.number().int().min(1).max(7),
    opensMinute: z.number().int().min(0).max(1439),
    closesMinute: z.number().int().min(1).max(1440),
  })
  .refine(
    (w) => w.closesMinute > w.opensMinute,
    'Split overnight hours at midnight.',
  );
export const catalogScheduleSchema = z
  .strictObject({
    status: z.enum(['unknown', 'weekly', 'by_arrangement']),
    summary: optionalText,
    windows: z.array(weeklyWindowSchema).max(28),
  })
  .refine((s) =>
    s.status === 'weekly' ? s.windows.length > 0 : s.windows.length === 0,
  );
const instant = z.iso.datetime({ offset: true });
const eventSchema = z
  .strictObject({
    placeId: z.uuid().nullable(),
    experienceId: z.uuid().nullable(),
    startsAt: instant,
    endsAt: instant,
    timeZone: z.literal(discoveryTimeZone),
    status: z.enum(['scheduled', 'cancelled']),
    conditions: optionalText,
    organizer: shortText.nullable(),
  })
  .refine(
    (e) => Date.parse(e.endsAt) > Date.parse(e.startsAt),
    'Event end must follow start.',
  );
export const catalogImageSchema = z.strictObject({
  url: publicUrlSchema,
  alt: shortText,
  attribution: shortText,
  license: shortText,
  licenseUrl: publicUrlSchema,
  sourceId: z.uuid(),
});
export const catalogWriteSchema = z
  .strictObject({
    kind: catalogKindSchema,
    slug: code,
    title: z.string().trim().min(2).max(160),
    summary: shortText,
    description: z.string().trim().min(1).max(6000),
    areaCode: code,
    categoryCodes: z.array(code).min(1).max(8),
    audienceCodes: z.array(code).max(8),
    address: shortText.nullable(),
    location: coordinateSchema.nullable(),
    price: catalogPriceSchema,
    schedule: catalogScheduleSchema,
    website: publicUrlSchema.nullable(),
    phone: z
      .string()
      .regex(/^\+?[0-9 ()-]{6,25}$/)
      .nullable(),
    images: z.array(catalogImageSchema).max(8),
    place: z.strictObject({ accessInformation: optionalText }).nullable(),
    experience: z
      .strictObject({
        placeId: z.uuid().nullable(),
        conditions: optionalText,
        organizer: shortText.nullable(),
      })
      .nullable(),
    event: eventSchema.nullable(),
  })
  .refine(
    (v) =>
      (v.kind === 'place' && !!v.place && !v.experience && !v.event) ||
      (v.kind === 'experience' && !v.place && !!v.experience && !v.event) ||
      (v.kind === 'event' &&
        !v.place &&
        !v.experience &&
        !!v.event &&
        v.schedule.status === 'unknown'),
    'Supply exactly the subtype matching kind; events use startsAt/endsAt.',
  );
export const catalogUpdateSchema = z.strictObject({
  version: z.number().int().positive(),
  item: catalogWriteSchema,
});
export const catalogActionSchema = z.strictObject({
  version: z.number().int().positive(),
  reason: z.string().trim().min(10).max(1000),
});
export const evidenceScopeSchema = z.enum([
  'content',
  'location',
  'price',
  'schedule',
  'media',
]);
export const sourceEvidenceWriteSchema = z
  .strictObject({
    version: z.number().int().positive(),
    label: shortText,
    url: publicUrlSchema,
    rights: z.enum(['unknown', 'permitted', 'restricted']),
    rightsBasis: optionalText,
    observedAt: instant,
    scopes: z.array(evidenceScopeSchema).min(1).max(5),
    outcome: z.enum(['pending', 'confirmed', 'rejected']),
    reviewNote: optionalText,
  })
  .refine(
    (e) =>
      e.outcome !== 'confirmed' ||
      (e.rights === 'permitted' &&
        !!e.rightsBasis &&
        !!e.reviewNote &&
        e.reviewNote.length >= 10),
    'Confirmation requires rights and documented evidence.',
  );
const queryNumber = (min: number, max: number, integer = false) =>
  z
    .string()
    .regex(/^-?\d+(?:\.\d+)?$/)
    .transform(Number)
    .pipe(
      integer
        ? z.number().int().min(min).max(max)
        : z.number().min(min).max(max),
    );
const queryShape = {
  q: z.string().trim().min(1).max(120).optional(),
  area: code.optional(),
  category: code.optional(),
  audience: code.optional(),
  kind: catalogKindSchema.optional(),
  page: queryNumber(1, 10000, true).default(1),
  pageSize: queryNumber(1, 50, true).default(12),
  sort: z
    .enum(['recent', 'title', 'price_asc', 'soonest', 'distance'])
    .default('recent'),
  cost: z.enum(['unknown', 'free', 'known']).optional(),
  minPrice: queryNumber(0, 1000000000, true).optional(),
  maxPrice: queryNumber(0, 1000000000, true).optional(),
  when: z.enum(['any', 'today', 'weekend', 'custom']).default('any'),
  from: instant.optional(),
  to: instant.optional(),
  eventState: z.enum(['upcoming', 'past', 'all']).default('upcoming'),
  latitude: queryNumber(-90, 90).optional(),
  longitude: queryNumber(-180, 180).optional(),
  radiusMeters: queryNumber(1, 100000).optional(),
  bbox: z
    .string()
    .max(100)
    .regex(/^-?\d+(?:\.\d+)?,-?\d+(?:\.\d+)?,-?\d+(?:\.\d+)?,-?\d+(?:\.\d+)?$/)
    .transform(
      (s) => s.split(',').map(Number) as [number, number, number, number],
    )
    .refine(
      ([w, s, e, n]) =>
        w >= -180 && e <= 180 && s >= -90 && n <= 90 && w < e && s < n,
    )
    .optional(),
};
const baseQuerySchema = z.strictObject(queryShape);
const queryRules = (q: z.infer<typeof baseQuerySchema>) =>
  (q.latitude === undefined) === (q.longitude === undefined) &&
  (q.radiusMeters === undefined || q.latitude !== undefined) &&
  (q.sort !== 'distance' || q.latitude !== undefined) &&
  (q.when === 'custom'
    ? !!q.from &&
      !!q.to &&
      Date.parse(q.to) > Date.parse(q.from) &&
      Date.parse(q.to) - Date.parse(q.from) <= 31 * 86400000
    : !q.from && !q.to) &&
  (q.minPrice === undefined ||
    q.maxPrice === undefined ||
    q.maxPrice >= q.minPrice) &&
  !(
    q.cost === 'unknown' &&
    (q.minPrice !== undefined || q.maxPrice !== undefined)
  );
export const discoveryQuerySchema = baseQuerySchema.refine(
  queryRules,
  'Invalid filter combination.',
);
export const adminCatalogQuerySchema = z
  .strictObject({
    ...queryShape,
    eventState: z.enum(['upcoming', 'past', 'all']).default('all'),
    publication: publicationSchema.optional(),
    verification: verificationStatusSchema.optional(),
  })
  .refine(queryRules);
export type CatalogWrite = z.infer<typeof catalogWriteSchema>;
export type DiscoveryQuery = z.infer<typeof discoveryQuerySchema>;
export type AdminCatalogQuery = z.infer<typeof adminCatalogQuerySchema>;
export type SourceEvidenceWrite = z.infer<typeof sourceEvidenceWriteSchema>;
export type CatalogAction = z.infer<typeof catalogActionSchema>;
export type CatalogUpdate = z.infer<typeof catalogUpdateSchema>;
export type DiscoveryQueryInput = z.input<typeof discoveryQuerySchema>;
export const discoveryFeedQuerySchema = z.strictObject({
  area: code.default('can-tho'),
  audience: code.optional(),
});
export const catalogAuditQuerySchema = z.strictObject({
  page: z
    .string()
    .regex(/^[1-9]\d{0,3}$/)
    .transform(Number)
    .default(1),
});

export const sourceEvidenceSchema = z
  .object(sourceEvidenceWriteSchema.shape)
  .omit({ version: true, reviewNote: true })
  .extend({ id: z.uuid() });
export const catalogItemSchema = catalogWriteSchema.safeExtend({
  id: z.uuid(),
  publication: publicationSchema,
  verification: verificationStatusSchema,
  locationVerified: z.boolean(),
  scheduleVerified: z.boolean(),
  version: z.number().int().positive(),
  updatedAt: instant,
  verifiedAt: instant.nullable(),
  eventState: z
    .enum(['upcoming', 'ongoing', 'expired', 'cancelled'])
    .nullable(),
  directionsUrl: publicUrlSchema.nullable(),
  distanceMeters: z.number().nonnegative().nullable(),
  sources: z.array(sourceEvidenceSchema),
});
export const catalogItemResponseSchema = z.object({
  ok: z.literal(true),
  data: catalogItemSchema,
});
export const catalogListResponseSchema = z.object({
  ok: z.literal(true),
  data: z.object({
    items: z.array(catalogItemSchema),
    page: z.number().int(),
    pageSize: z.number().int(),
    total: z.number().int(),
    hasNextPage: z.boolean(),
    timeZone: z.literal(discoveryTimeZone),
  }),
});
export const discoveryMetadataSchema = z.object({
  ok: z.literal(true),
  data: z.object({
    areas: z.array(
      z.object({
        code,
        name: shortText,
        timeZone: z.literal(discoveryTimeZone),
      }),
    ),
    categories: z.array(z.object({ code, name: shortText })),
    audiences: z.array(z.object({ code, name: shortText })),
  }),
});
export const discoveryFeedSchema = z.object({
  ok: z.literal(true),
  data: z.object({
    area: code,
    timeZone: z.literal(discoveryTimeZone),
    generatedAt: instant,
    featuredRule: z.literal('verified_recently_updated'),
    featuredExplanation: z.string(),
    featured: z.array(catalogItemSchema),
    today: z.array(catalogItemSchema),
    weekend: z.array(catalogItemSchema),
  }),
});
export const adminCatalogItemSchema = catalogItemSchema.safeExtend({
  sources: z.array(
    sourceEvidenceSchema.extend({
      reviewNote: optionalText,
      reviewedRevision: z.number().int().nullable(),
    }),
  ),
  contentRevision: z.number().int().positive(),
});
export type CatalogItem = z.infer<typeof catalogItemSchema>;
export type AdminCatalogItem = z.infer<typeof adminCatalogItemSchema>;
export const adminCatalogItemResponseSchema = z.object({
  ok: z.literal(true),
  data: adminCatalogItemSchema,
});
export const adminCatalogListResponseSchema = z.object({
  ok: z.literal(true),
  data: catalogListResponseSchema.shape.data.extend({
    items: z.array(adminCatalogItemSchema),
  }),
});
export const catalogAuditResponseSchema = z.object({
  ok: z.literal(true),
  data: z.object({
    entries: z.array(
      z.object({
        id: z.string(),
        catalogItemId: z.uuid(),
        actorId: z.uuid().nullable(),
        requestId: z.uuid(),
        action: z.enum([
          'created',
          'updated',
          'source_saved',
          'verified',
          'published',
          'unpublished',
          'seeded',
        ]),
        itemVersion: z.number().int().positive(),
        reason: z.string(),
        createdAt: instant,
      }),
    ),
    page: z.number().int(),
    pageSize: z.literal(50),
    hasNextPage: z.boolean(),
  }),
});
export type CatalogListResponse = z.infer<typeof catalogListResponseSchema>;
export type DiscoveryMetadata = z.infer<typeof discoveryMetadataSchema>['data'];
export type DiscoveryFeed = z.infer<typeof discoveryFeedSchema>['data'];
export const discoveryErrorCodes = [
  'INVALID_INPUT',
  'UNAUTHENTICATED',
  'FORBIDDEN',
  'INVALID_ORIGIN',
  'NOT_FOUND',
  'CONFLICT',
  'EVIDENCE_REQUIRED',
  'INVALID_REFERENCE',
  'DATABASE_UNAVAILABLE',
] as const;
