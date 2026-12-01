import { expect, test } from '@playwright/test';

const CAT_1 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

test('UX recovery: Home preserves audience, Detail back preserves filters, no false affordances, and Admin mobile menu keyboard trap', async ({
  page,
}) => {
  await page.route('**/api/v1/discovery/metadata', (route) =>
    route.fulfill({
      json: {
        ok: true,
        data: {
          areas: [
            { code: 'can-tho', name: 'Cần Thơ', timeZone: 'Asia/Ho_Chi_Minh' },
          ],
          categories: [{ code: 'van-hoa', name: 'Văn hóa' }],
          audiences: [{ code: 'gia-dinh', name: 'Gia đình' }],
        },
      },
    }),
  );

  const sampleItem = {
    id: CAT_1,
    kind: 'place',
    slug: 'nha-co-binh-thuy',
    title: 'Nhà cổ Bình Thủy',
    summary: 'Kiến trúc cổ Cần Thơ',
    description: 'Mô tả chi tiết Nhà cổ Bình Thủy.',
    areaCode: 'can-tho',
    categoryCodes: ['van-hoa'],
    audienceCodes: ['gia-dinh'],
    address: '144 Bùi Hữu Nghĩa, Bình Thủy, Cần Thơ',
    location: null,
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
    publication: 'published',
    verification: 'verified',
    locationVerified: false,
    scheduleVerified: false,
    version: 1,
    updatedAt: '2026-11-30T00:00:00Z',
    verifiedAt: '2026-11-30T00:00:00Z',
    eventState: null,
    directionsUrl: null,
    distanceMeters: null,
    sources: [],
  };

  await page.route('**/api/v1/discovery/feed?*', (route) =>
    route.fulfill({
      json: {
        ok: true,
        data: {
          area: {
            code: 'can-tho',
            name: 'Cần Thơ',
            timeZone: 'Asia/Ho_Chi_Minh',
          },
          featuredExplanation: 'Nổi bật',
          featured: [sampleItem],
          today: [],
          weekend: [],
        },
      },
    }),
  );

  await page.route('**/api/v1/discovery/items?*', (route) =>
    route.fulfill({
      json: {
        ok: true,
        data: {
          items: [sampleItem],
          page: 1,
          pageSize: 12,
          total: 1,
          hasNextPage: false,
          timeZone: 'Asia/Ho_Chi_Minh',
        },
      },
    }),
  );

  await page.route(`**/api/v1/discovery/items/${CAT_1}`, (route) =>
    route.fulfill({ json: { ok: true, data: sampleItem } }),
  );

  // 1. Home quick filter preserves selected audience
  await page.goto('/');
  await page.getByRole('button', { name: 'Gia đình' }).click();
  await page.getByRole('link', { name: 'Cuối tuần', exact: true }).click();
  await expect(page).toHaveURL(/audience=gia-dinh/);
  await expect(page).toHaveURL(/when=weekend/);

  // 2. Detail back preserves search filters (area, category, view, sort)
  await page.goto(
    '/tim-kiem?area=can-tho&category=van-hoa&view=grid&sort=title',
  );
  await page.getByRole('link', { name: 'Nhà cổ Bình Thủy' }).first().click();
  await expect(page).toHaveURL(new RegExp(`/kham-pha/${CAT_1}$`));

  // 3. No misleading clickable Dấu ấn or Report buttons, no DISC-07 text, collapsible sources works via keyboard
  await expect(
    page.getByRole('button', { name: 'Lưu Dấu ấn' }),
  ).toHaveCount(0);
  await expect(
    page.getByRole('button', { name: 'Báo thông tin sai hoặc hết hạn' }),
  ).toHaveCount(0);
  await expect(page.getByText(/DISC-07/)).toHaveCount(0);
  await expect(
    page.getByText('Giờ mở cửa và giá vé hiện chưa được xác nhận.'),
  ).toBeVisible();
  await expect(
    page.getByText('Chưa có tọa độ được đối chiếu nguồn.'),
  ).toBeVisible();
  const sourcesBtn = page.getByRole('button', {
    name: 'Nguồn thông tin và ảnh',
  });
  await expect(sourcesBtn).toHaveAttribute('aria-expanded', 'false');
  await sourcesBtn.focus();
  await page.keyboard.press('Enter');
  await expect(sourcesBtn).toHaveAttribute('aria-expanded', 'true');

  await page.getByRole('link', { name: 'Quay lại danh sách' }).click();
  await expect(page).toHaveURL(
    /\/tim-kiem\?area=can-tho&category=van-hoa&view=grid&sort=title/,
  );

  // 4. Admin mobile menu keyboard trap + Escape close
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route('**/api/v1/auth/me', (route) =>
    route.fulfill({
      json: {
        ok: true,
        data: {
          id: '33333333-3333-4333-8333-333333333333',
          email: 'admin@example.test',
          role: 'local_admin',
        },
      },
    }),
  );
  await page.route('**/api/v1/admin/catalog?*', (route) =>
    route.fulfill({
      json: {
        ok: true,
        data: { items: [], page: 1, pageSize: 12, total: 0, hasNextPage: false },
      },
    }),
  );

  await page.goto('/admin');
  const menuBtn = page.getByRole('button', { name: 'Mở menu quản trị' });
  await menuBtn.click();
  const dialog = page.getByRole('dialog', { name: 'Menu quản trị' });
  await expect(dialog).toBeVisible();

  for (let i = 0; i < 8; i += 1) {
    await page.keyboard.press('Tab');
    const inDialog = await dialog.evaluate((el) =>
      el.contains(document.activeElement),
    );
    expect(inDialog).toBe(true);
  }

  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(menuBtn).toBeFocused();
});
