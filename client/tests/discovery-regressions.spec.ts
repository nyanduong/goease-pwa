import { expect, test, type Page } from '@playwright/test';
import type { CatalogItem } from '@goease/contracts';

// HTTP-only fixtures for failure/race tests; never written to a database.
const item: CatalogItem = {
  id: '18818ab5-8a14-49da-875b-df8fd96e1861',
  kind: 'place',
  slug: 'test-fixture-map',
  title: 'TEST FIXTURE map',
  summary: 'Dữ liệu kiểm thử cục bộ.',
  description: 'Dữ liệu kiểm thử không được lưu hoặc công bố.',
  areaCode: 'can-tho',
  categoryCodes: ['van-hoa'],
  audienceCodes: [],
  address: null,
  location: { latitude: 10.0352, longitude: 105.7867 },
  price: {
    status: 'unknown',
    min: null,
    max: null,
    currency: 'VND',
    note: null,
  },
  schedule: { status: 'unknown', summary: null, windows: [] },
  website: null,
  phone: null,
  images: [],
  place: { accessInformation: null },
  experience: null,
  event: null,
  publication: 'draft',
  verification: 'unverified',
  locationVerified: true,
  scheduleVerified: false,
  version: 1,
  updatedAt: '2026-11-30T00:00:00Z',
  verifiedAt: null,
  eventState: null,
  directionsUrl: null,
  distanceMeters: null,
  sources: [],
};

async function metadata(page: Page) {
  await page.route('**/api/v1/discovery/metadata', (route) =>
    route.fulfill({
      json: {
        ok: true,
        data: {
          areas: [
            { code: 'can-tho', name: 'Cần Thơ', timeZone: 'Asia/Ho_Chi_Minh' },
          ],
          categories: [{ code: 'van-hoa', name: 'Văn hóa' }],
          audiences: [],
        },
      },
    }),
  );
}

test('map load-more response cannot replace or append to a newer filter', async ({
  page,
}) => {
  await metadata(page);
  await page.route('https://tile.openstreetmap.org/**', (route) =>
    route.abort(),
  );
  const filtered = { ...item, title: 'TEST FIXTURE filtered' };
  const stale = {
    ...item,
    id: '3770d3f8-99f8-4ec3-9ae8-147b642a45ee',
    title: 'TEST FIXTURE stale',
  };
  let release!: () => void;
  let finish!: () => void;
  const pending = new Promise<void>((resolve) => {
    release = resolve;
  });
  const finished = new Promise<void>((resolve) => {
    finish = resolve;
  });
  function response(
    items: CatalogItem[],
    pageNumber: number,
    hasNextPage: boolean,
  ) {
    return {
      ok: true,
      data: {
        items,
        page: pageNumber,
        pageSize: 50,
        total: hasNextPage ? 51 : 1,
        hasNextPage,
        timeZone: 'Asia/Ho_Chi_Minh',
      },
    };
  }
  await page.route('**/api/v1/discovery/map?**', async (route) => {
    const params = new URL(route.request().url()).searchParams;
    if (params.get('page') === '2') {
      await pending;
      // The fixed client aborts this obsolete request; fulfillment is then moot.
      await route
        .fulfill({ json: response([stale], 2, false) })
        .catch(() => undefined);
      finish();
    } else {
      await route.fulfill({
        json: params.has('category')
          ? response([filtered], 1, false)
          : response([item], 1, true),
      });
    }
  });
  await page.goto('/tim-kiem?view=map');
  await expect(
    page.getByRole('heading', { name: item.title, exact: true }),
  ).toBeVisible();
  const loadMoreRequest = page.waitForRequest(
    (request) =>
      request.url().includes('/discovery/map?') &&
      new URL(request.url()).searchParams.get('page') === '2',
  );
  await page.getByRole('button', { name: 'Tải thêm điểm trên bản đồ' }).click();
  await loadMoreRequest;
  await page
    .getByRole('combobox', { name: /^Danh mục/ })
    .selectOption('van-hoa');
  await expect(
    page.getByRole('heading', { name: filtered.title }),
  ).toBeVisible();
  release();
  await finished;
  await expect(page.locator('.leaflet-marker-icon')).toHaveCount(1);
  await expect(page.locator('.leaflet-marker-icon')).toHaveAttribute(
    'title',
    filtered.title,
  );
  await expect(page.getByText('Đang hiển thị', { exact: false })).toContainText(
    '1 / 1',
  );
});

test('evidence editor retains entered data after conflict and network failure', async ({
  page,
}) => {
  await metadata(page);
  await page.route('**/api/v1/auth/me', (route) =>
    route.fulfill({
      json: {
        ok: true,
        data: { id: item.id, email: 'admin@example.test', role: 'local_admin' },
      },
    }),
  );
  await page.route(`**/api/v1/admin/catalog/items/${item.id}`, (route) =>
    route.fulfill({
      json: { ok: true, data: { ...item, contentRevision: 1 } },
    }),
  );
  await page.route(
    `**/api/v1/admin/catalog/items/${item.id}/audit?**`,
    (route) =>
      route.fulfill({
        json: {
          ok: true,
          data: { entries: [], page: 1, pageSize: 50, hasNextPage: false },
        },
      }),
  );
  let attempts = 0;
  await page.route(
    `**/api/v1/admin/catalog/items/${item.id}/sources`,
    (route) => {
      attempts += 1;
      return attempts === 1
        ? route.fulfill({
            status: 409,
            json: {
              ok: false,
              error: { code: 'CONFLICT', message: 'Conflict' },
            },
          })
        : route.abort();
    },
  );
  await page.goto(`/admin/noi-dung/${item.id}`);
  await page.getByRole('button', { name: 'Thêm nguồn', exact: true }).click();
  await page
    .getByLabel('Tên nguồn *', { exact: true })
    .fill('TEST FIXTURE evidence');
  await page
    .getByLabel('Đường dẫn nguồn *', { exact: true })
    .fill('https://example.test/evidence');
  await page
    .getByLabel('Căn cứ quyền', { exact: true })
    .fill('Local HTTP fixture');
  await page
    .getByLabel('Ghi chú đối chiếu', { exact: false })
    .fill('Thông tin chỉ dùng trong kiểm thử.');
  await page.getByRole('button', { name: 'Lưu nguồn', exact: true }).click();
  await expect(
    page.getByText('Nội dung vừa được cập nhật ở nơi khác.', { exact: false }),
  ).toBeVisible();
  await expect(page.getByLabel('Tên nguồn *', { exact: true })).toHaveValue(
    'TEST FIXTURE evidence',
  );
  await expect(
    page.getByLabel('Đường dẫn nguồn *', { exact: true }),
  ).toHaveValue('https://example.test/evidence');
  await page.getByRole('button', { name: 'Lưu nguồn', exact: true }).click();
  await expect(
    page.getByText('Không thể kết nối máy chủ. Vui lòng thử lại.', {
      exact: true,
    }),
  ).toBeVisible();
  await expect(
    page.getByLabel('Ghi chú đối chiếu', { exact: false }),
  ).toHaveValue('Thông tin chỉ dùng trong kiểm thử.');
  await expect(
    page.getByRole('button', { name: 'Lưu nguồn', exact: true }),
  ).toBeEnabled();
});
