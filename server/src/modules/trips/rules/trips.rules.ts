import {
  outingCatalogSchema,
  type CatalogItem,
  type TripWrite,
} from '@goease/contracts';

export class TripError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

export function tripNotFound(): never {
  throw new TripError(
    404,
    'NOT_FOUND',
    'Chuyến đi hoặc lời mời không còn khả dụng.',
  );
}

export function checkTripVersion(current: number, expected: number) {
  if (current !== expected)
    throw new TripError(
      409,
      'CONFLICT',
      'Lịch trình đã thay đổi. Hãy tải lại trước khi tiếp tục.',
    );
}

export function tripSelection(trip: TripWrite) {
  return [
    ...new Set(
      trip.days.flatMap((day) => day.map((stop) => stop.catalogItemId)),
    ),
  ];
}

export function tripCatalog(items: CatalogItem[]) {
  return new Map(
    items.map((item) => [
      item.id,
      outingCatalogSchema.parse({
        id: item.id,
        kind: item.kind,
        title: item.title,
        summary: item.summary,
        areaCode: item.areaCode,
        address: item.address,
        location: item.location,
        price: item.price,
        schedule: item.schedule,
        images: item.images,
        eventState: item.eventState,
        directionsUrl: item.directionsUrl,
      }),
    ]),
  );
}
