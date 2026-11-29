import { test, expect, type Page } from '@playwright/test';
import {
  discoveryBrowserAccounts as accounts,
  startDiscoveryBrowserServer,
} from '../../server/test/helpers/discovery-browser-server.js';

let closeServer: () => Promise<void>;
test.beforeAll(async () => {
  closeServer = await startDiscoveryBrowserServer();
});
test.afterAll(async () => {
  await closeServer?.();
});

async function login(page: Page, email: string) {
  await page.goto('/dang-nhap');
  await page.getByLabel('Email', { exact: true }).fill(email);
  await page.getByLabel('Mật khẩu', { exact: true }).fill(accounts.password);
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
}

test('Guest and Traveler cannot enter Admin or call Catalog administration', async ({
  page,
  request,
}) => {
  await page.goto('/admin');
  await expect(page).toHaveURL(/dang-nhap/);
  expect((await request.get('/api/v1/admin/catalog/items')).status()).toBe(401);
  await login(page, accounts.traveler);
  await expect(page).toHaveURL(/toi/);
  await page.goto('/admin');
  await expect(
    page.getByRole('heading', {
      name: 'Không có quyền truy cập khu vực quản trị',
    }),
  ).toBeVisible();
  expect((await page.request.get('/api/v1/admin/catalog/items')).status()).toBe(
    403,
  );
  expect(
    (
      await page.request.post('/api/v1/admin/catalog/items', {
        headers: { Origin: 'http://localhost:5193' },
        data: {},
      })
    ).status(),
  ).toBe(403);
});

for (const width of [1280, 390]) {
  test(`Admin catalog create/edit/source/verify/publish/unpublish at ${width}px`, async ({
    page,
    browser,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await login(page, accounts.admin);
    await expect(page).toHaveURL(/\/admin$/);
    await expect(page.locator('#admin-main')).toBeVisible();
    await expect(
      page.getByRole('navigation', { name: 'Điều hướng chính' }),
    ).toHaveCount(0);
    await page.goto('/');
    await expect(page).toHaveURL(/\/admin$/);
    await page.goto('/admin/tao-moi');
    const title = `TEST FIXTURE UI ${width}`;
    await page.getByLabel('Tên nội dung *', { exact: true }).fill(title);
    await page
      .getByLabel(/^Đường dẫn định danh/)
      .fill(`test-fixture-ui-${width}`);
    await page
      .getByLabel('Tóm tắt ngắn *', { exact: true })
      .fill('Synthetic UI fixture in isolated test schema.');
    await page
      .getByLabel('Mô tả chi tiết *', { exact: true })
      .fill(
        'This is only test data and does not describe a real travel listing.',
      );
    await page.getByLabel('Sông nước', { exact: true }).check();
    await page
      .getByRole('button', { name: 'Lưu bản nháp', exact: true })
      .click();
    await expect(page).toHaveURL(/\/admin\/noi-dung\/[a-f0-9-]+$/);
    const id = page.url().split('/').at(-1)!;
    const guest = await browser.newContext({
      baseURL: 'http://localhost:5193',
    });
    try {
      expect(
        (await guest.request.get(`/api/v1/discovery/items/${id}`)).status(),
      ).toBe(404);
      await page
        .getByRole('link', { name: 'Chỉnh sửa nội dung', exact: true })
        .click();
      await page
        .getByLabel('Tóm tắt ngắn *', { exact: true })
        .fill('Edited synthetic summary preserved by the API.');
      await expect(
        page.getByLabel('Tóm tắt ngắn *', { exact: true }),
      ).toHaveValue('Edited synthetic summary preserved by the API.');
      const updateResponse = page.waitForResponse(
        (response) =>
          response.url().endsWith(`/api/v1/admin/catalog/items/${id}`) &&
          response.request().method() === 'PUT',
      );
      await page
        .getByRole('button', { name: 'Lưu thay đổi', exact: true })
        .click();
      const saved = await updateResponse;
      expect(saved.request().postDataJSON().item.summary).toBe(
        'Edited synthetic summary preserved by the API.',
      );
      expect(saved.status()).toBe(200);
      expect((await saved.json()).data.summary).toBe(
        'Edited synthetic summary preserved by the API.',
      );
      await expect(
        page.getByText('Edited synthetic summary preserved by the API.', {
          exact: true,
        }),
      ).toBeVisible();
      await page
        .getByRole('button', { name: 'Thêm nguồn', exact: true })
        .click();
      await page
        .getByLabel('Tên nguồn *', { exact: true })
        .fill('Synthetic UI source');
      await page
        .getByLabel('Đường dẫn nguồn *', { exact: true })
        .fill(`https://example.test/ui/${width}`);
      await page
        .getByLabel('Căn cứ quyền', { exact: true })
        .fill('Synthetic fixture created solely for browser tests.');
      await page
        .getByLabel('Ghi chú đối chiếu (tối thiểu 10 ký tự khi xác nhận)', {
          exact: true,
        })
        .fill('No actual place; synthetic verification inside test schema.');
      await page
        .getByRole('button', { name: 'Lưu nguồn', exact: true })
        .click();
      await expect(
        page.getByText('Đã lưu nguồn xác minh mới.', { exact: true }),
      ).toBeVisible();
      async function workflow(action: string, message: string) {
        await page.getByRole('button', { name: action, exact: true }).click();
        const dialog = page.getByRole('dialog', { name: 'Xác nhận thao tác' });
        await dialog
          .getByPlaceholder('Nhập lý do thực hiện (tối thiểu 10 ký tự)…')
          .fill('Automated browser verification in isolated test database.');
        await dialog
          .getByRole('button', { name: 'Xác nhận thực hiện' })
          .click();
        await expect(page.getByText(message, { exact: true })).toBeVisible();
      }
      await workflow('Xác minh nội dung', 'Đã xác minh nội dung thành công.');
      await workflow('Xuất bản', 'Đã xuất bản nội dung ra trang Khám phá.');
      const publicPage = await guest.newPage();
      await publicPage.goto(`/kham-pha/${id}`);
      await expect(
        publicPage.getByRole('heading', { name: title, exact: true }),
      ).toBeVisible();
      const publicResponse = await guest.request.get(
        `/api/v1/discovery/items/${id}`,
      );
      expect(publicResponse.status()).toBe(200);
      expect(JSON.stringify(await publicResponse.json())).not.toContain(
        'reviewNote',
      );
      await page.screenshot({
        path: `test-results/discovery/admin-${width}.png`,
        fullPage: true,
      });
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
      await workflow(
        'Ngừng xuất bản',
        'Đã ngừng xuất bản và đưa nội dung về Bản nháp.',
      );
      expect(
        (await guest.request.get(`/api/v1/discovery/items/${id}`)).status(),
      ).toBe(404);
    } finally {
      await guest.close();
    }
  });

  test(`Discovery search/filter/pagination and map interaction at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/tim-kiem?q=TEST+FIXTURE+BROWSER&sort=title');
    await expect(
      page.getByRole('heading', {
        name: 'TEST FIXTURE BROWSER 00',
        exact: true,
      }),
    ).toBeVisible();
    await expect(
      page.getByRole('heading', {
        name: 'TEST FIXTURE BROWSER 11',
        exact: true,
      }),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Trang sau', exact: true }).click();
    await expect(
      page.getByRole('heading', {
        name: 'TEST FIXTURE BROWSER 12',
        exact: true,
      }),
    ).toBeVisible();
    await expect(page).toHaveURL(/page=2/);
    if (width < 1024)
      await page.getByRole('button', { name: /^Bộ lọc/ }).click();
    await page
      .getByRole('combobox', { name: /^Danh mục/ })
      .filter({ visible: true })
      .selectOption('song-nuoc');
    await expect(page).not.toHaveURL(/page=2/);
    await expect(
      page.getByRole('heading', {
        name: 'TEST FIXTURE BROWSER 00',
        exact: true,
      }),
    ).toBeVisible();
    await expect(
      page.getByRole('heading', {
        name: 'TEST FIXTURE BROWSER 01',
        exact: true,
      }),
    ).toHaveCount(0);
    await page.goto('/tim-kiem?q=TEST+FIXTURE+BROWSER&sort=title&view=map');
    await expect(page.locator('.goease-map-pin')).toHaveCount(50);
    await page
      .getByRole('button', { name: 'Tải thêm điểm trên bản đồ' })
      .click();
    await expect(page.locator('.goease-map-pin')).toHaveCount(55);
    const map = page.getByLabel('Bản đồ các điểm đã đối chiếu tọa độ');
    await map.scrollIntoViewIfNeeded();
    await map.press('ArrowRight');
    await expect(
      page.getByRole('button', { name: 'Tìm trong vùng bản đồ này' }),
    ).toBeVisible();
    const marker = page.locator(
      '.goease-map-pin[title="TEST FIXTURE BROWSER 10"]',
    );
    // Dense synthetic markers overlap visually; use Leaflet's keyboard action.
    await marker.press('Enter');
    await expect(
      page.getByRole('heading', {
        name: 'TEST FIXTURE BROWSER 10',
        exact: true,
      }),
    ).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Tìm trong vùng bản đồ này' }),
    ).toBeVisible();
    await page
      .locator('.goease-map-pin[title="TEST FIXTURE BROWSER 20"]')
      .press('Space');
    await expect(
      page.getByRole('heading', {
        name: 'TEST FIXTURE BROWSER 20',
        exact: true,
      }),
    ).toBeVisible();
    const bboxResponse = page.waitForResponse(
      (response) =>
        response.url().includes('/api/v1/discovery/map?') &&
        response.url().includes('bbox='),
    );
    await page
      .getByRole('button', { name: 'Tìm trong vùng bản đồ này' })
      .click();
    expect((await bboxResponse).status()).toBe(200);
    await page.screenshot({
      path: `test-results/discovery/map-${width}.png`,
      fullPage: true,
    });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
  });
}
