import type { AdminCatalogItem } from '@goease/contracts';

export function suggestSlugFromTitle(title: string): string {
  return title
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'd')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 100);
}

export function isTestFixtureTitle(title: string): boolean {
  return title.toUpperCase().includes('TEST FIXTURE');
}

export function formatPublicationLabel(
  publication: AdminCatalogItem['publication'],
): string {
  return publication === 'published' ? 'Đã xuất bản' : 'Bản nháp';
}

export function formatVerificationLabel(
  verification: AdminCatalogItem['verification'],
): string {
  return verification === 'verified' ? 'Đã xác minh' : 'Chưa xác minh';
}

export function formatSourceOutcomeLabel(
  outcome: 'pending' | 'confirmed' | 'rejected',
): string {
  switch (outcome) {
    case 'confirmed':
      return 'Đã xác nhận';
    case 'pending':
      return 'Chờ kiểm tra';
    case 'rejected':
      return 'Đã từ chối';
  }
}

export function formatRightsLabel(
  rights: 'unknown' | 'permitted' | 'restricted',
): string {
  switch (rights) {
    case 'permitted':
      return 'Được phép sử dụng';
    case 'unknown':
      return 'Chưa rõ quyền';
    case 'restricted':
      return 'Bị giới hạn';
  }
}

export function formatScopeLabel(scope: string): string {
  switch (scope) {
    case 'content':
      return 'Nội dung';
    case 'location':
      return 'Vị trí';
    case 'price':
      return 'Giá';
    case 'schedule':
      return 'Lịch hoạt động';
    case 'media':
      return 'Hình ảnh';
    default:
      return scope;
  }
}

export function formatAuditActionLabel(action: string): string {
  switch (action) {
    case 'created':
      return 'Tạo bản nháp';
    case 'updated':
      return 'Cập nhật nội dung';
    case 'source_saved':
      return 'Lưu nguồn xác minh';
    case 'verified':
      return 'Xác minh nội dung';
    case 'published':
      return 'Xuất bản công khai';
    case 'unpublished':
      return 'Ngừng xuất bản (về nháp)';
    case 'seeded':
      return 'Khởi tạo từ dữ liệu nguồn mở';
    default:
      return action;
  }
}

export interface WorkflowReadiness {
  hasConfirmedContent: boolean;
  verifyBlockers: string[];
  publishBlockers: string[];
  canVerify: boolean;
  canPublish: boolean;
}

export function evaluateWorkflowReadiness(
  item: AdminCatalogItem,
): WorkflowReadiness {
  const activeConfirmed = item.sources.filter(
    (s) =>
      s.outcome === 'confirmed' &&
      s.rights === 'permitted' &&
      s.reviewedRevision === item.contentRevision,
  );

  const coveredScopes = new Set<string>();
  for (const s of activeConfirmed) {
    for (const sc of s.scopes) coveredScopes.add(sc);
  }

  const verifyBlockers: string[] = [];
  const hasConfirmedContent = coveredScopes.has('content');
  if (!hasConfirmedContent) {
    verifyBlockers.push(
      'Cần ít nhất 1 nguồn đã xác nhận (quyền được phép) cho phạm vi Nội dung ở lần chỉnh sửa hiện tại.',
    );
  }
  if (item.location !== null && !coveredScopes.has('location')) {
    verifyBlockers.push(
      'Mục này có tọa độ vị trí nhưng chưa có nguồn xác nhận cho phạm vi Vị trí.',
    );
  }
  if (item.price.status !== 'unknown' && !coveredScopes.has('price')) {
    verifyBlockers.push(
      'Mục này có thông tin giá nhưng chưa có nguồn xác nhận cho phạm vi Giá.',
    );
  }
  if (
    (item.schedule.status !== 'unknown' || item.kind === 'event') &&
    !coveredScopes.has('schedule')
  ) {
    verifyBlockers.push(
      'Mục này có lịch hoạt động nhưng chưa có nguồn xác nhận cho phạm vi Lịch hoạt động.',
    );
  }
  if (
    item.sources.some(
      (source) =>
        source.outcome !== 'rejected' && source.rights !== 'permitted',
    )
  ) {
    verifyBlockers.push(
      'Cần xử lý các nguồn chưa có quyền sử dụng trước khi xác minh.',
    );
  }
  if (item.images.length > 0) {
    const confirmedMediaIds = new Set(
      activeConfirmed
        .filter((s) => s.scopes.includes('media'))
        .map((s) => s.id),
    );
    const missingMedia = item.images.some(
      (img) => !confirmedMediaIds.has(img.sourceId),
    );
    if (missingMedia) {
      verifyBlockers.push(
        'Có hình ảnh chưa gắn với nguồn đã xác nhận cho phạm vi Hình ảnh.',
      );
    }
  }

  const publishBlockers: string[] = [];
  if (item.verification !== 'verified') {
    publishBlockers.push('Cần hoàn tất bước Xác minh trước khi xuất bản.');
  }
  publishBlockers.push(...verifyBlockers);

  return {
    hasConfirmedContent,
    verifyBlockers,
    publishBlockers,
    canVerify: verifyBlockers.length === 0,
    canPublish: publishBlockers.length === 0,
  };
}
