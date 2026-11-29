import type { CatalogItem, OutingCatalog } from '@goease/contracts';

export class OutingError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
  ) {
    super(message);
  }
}
export function outingNotFound(): never {
  throw new OutingError(
    404,
    'NOT_FOUND',
    'Không tìm thấy kèo hoặc liên kết còn hiệu lực.',
  );
}
export function checkOutingVersion(actual: number, expected: number) {
  if (actual !== expected)
    throw new OutingError(
      409,
      'CONFLICT',
      'Kèo vừa thay đổi. Hãy tải bản mới nhất và giữ lại chỉnh sửa của bạn trước khi lưu lại.',
    );
}
export function catalogCard(item: CatalogItem): OutingCatalog {
  return {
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
  };
}
