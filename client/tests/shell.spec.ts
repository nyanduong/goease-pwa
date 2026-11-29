import { expect, test } from '@playwright/test';

test('desktop shell connects to real Express health and supports keyboard navigation', async ({
  page,
  request,
}, testInfo) => {
  await page.setViewportSize({ width: 1440, height: 800 });
  const health = await request.get('/api/v1/health');
  expect(health.status()).toBe(200);
  expect(await health.json()).toEqual({
    ok: true,
    data: { status: 'up', service: 'goease-api' },
  });
  const database = await request.get('/api/v1/health/db');
  expect(database.status()).toBe(503);
  expect(await database.json()).toMatchObject({
    ok: false,
    error: { code: 'DATABASE_NOT_CONFIGURED' },
  });

  await page.goto('/');
  const hero = page.getByRole('heading', {
    name: 'Khám phá Cần Thơ đáng tin cậy',
  });
  await expect(hero).toHaveCSS('color', 'rgb(255, 255, 255)');
  await expect(hero).toHaveCSS('font-size', '24px');
  await expect(hero).toHaveCSS('font-weight', '800');
  await expect(
    page.getByRole('region', { name: 'Khám phá Cần Thơ đáng tin cậy' }),
  ).toHaveCSS('background-color', 'rgb(25, 38, 77)');
  const nav = page.getByRole('navigation', { name: 'Điều hướng chính' });
  await expect(nav.getByRole('link')).toHaveText([
    'Khám phá',
    'Đi chơi',
    'Dấu ấn',
    'Tôi',
  ]);
  await expect(nav.getByRole('link', { name: 'Khám phá' })).toHaveAttribute(
    'aria-current',
    'page',
  );
  expect(
    await nav.evaluate((element) => getComputedStyle(element).position),
  ).toBe('static');
  await page.screenshot({ path: testInfo.outputPath('desktop.png') });

  await page.keyboard.press('Tab');
  await expect(
    page.getByRole('link', { name: 'Đến nội dung chính' }),
  ).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('main')).toBeFocused();
  await nav.getByRole('link', { name: 'Đi chơi' }).click();
  await expect(page).toHaveURL(/\/di-choi$/);
  await expect(page.getByRole('heading', { name: 'Đi chơi' })).toBeVisible();
  await expect(page.getByRole('main')).toBeFocused();
  await expect(page).toHaveTitle('Đi chơi · GoEase');
  await page.goBack();
  await expect(
    page.getByRole('heading', { name: 'Khám phá Cần Thơ đáng tin cậy' }),
  ).toBeVisible();
});

test.describe('mobile', () => {
  test.use({
    isMobile: true,
    hasTouch: true,
    viewport: { width: 390, height: 844 },
  });

  test('bottom navigation fits narrow viewports and deep links reload', async ({
    page,
  }, testInfo) => {
    const nav = page.getByRole('navigation', { name: 'Điều hướng chính' });
    const main = page.getByRole('main');
    await page.goto('/');
    await expect(
      main.getByRole('heading', { name: 'Khám phá Cần Thơ đáng tin cậy' }),
    ).toBeVisible();

    for (const width of [320, 375, 390]) {
      await page.setViewportSize({ width, height: 844 });
      expect(
        await main.evaluate(() => document.documentElement.scrollWidth),
      ).toBe(width);
      expect(
        await nav.evaluate((element) => getComputedStyle(element).position),
      ).toBe('fixed');
      expect((await nav.boundingBox())?.y).toBeGreaterThan(750);
    }
    await page.screenshot({ path: testInfo.outputPath('mobile.png') });

    await nav.getByRole('link', { name: 'Dấu ấn' }).click();
    await expect(page).toHaveURL(/\/dau-an$/);
    await nav.getByRole('link', { name: 'Tôi' }).click();
    await expect(page).toHaveURL(/\/toi$/);
    await page.reload();
    await expect(main.getByRole('heading', { name: 'Tôi' })).toBeVisible();
    await expect(nav.getByRole('link', { name: 'Tôi' })).toHaveAttribute(
      'aria-current',
      'page',
    );

    await page.goto('/trang-khong-ton-tai');
    await expect(
      main.getByRole('heading', { name: 'Không tìm thấy trang' }),
    ).toBeVisible();
    await expect(nav.locator('[aria-current]')).toHaveCount(0);
    await main.getByRole('link', { name: 'Về Khám phá' }).click();
    await expect(
      main.getByRole('heading', { name: 'Khám phá Cần Thơ đáng tin cậy' }),
    ).toBeVisible();
  });
});

test('Discovery feed loading, network failure, malformed success and recovery', async ({
  page,
}) => {
  const feedUrl = '**/api/v1/discovery/feed*';
  let releaseFailure!: () => void;
  const pendingFailure = new Promise<void>((resolve) => {
    releaseFailure = resolve;
  });
  await page.route(feedUrl, async (route) => {
    await pendingFailure;
    await route.abort('failed');
  });
  await page.goto('/');
  releaseFailure();

  await expect(
    page.getByRole('alert').filter({ hasText: 'Không thể tải bảng tin' }),
  ).toBeVisible();
  await page.unroute(feedUrl);
  await page.route(feedUrl, (route) =>
    route.fulfill({
      json: {
        ok: true,
        data: {
          area: 'can-tho',
          timeZone: 'Asia/Ho_Chi_Minh',
          generatedAt: '2026-11-30T02:00:00+07:00',
          featuredRule: 'verified_recently_updated',
          featuredExplanation: 'Test explanation',
          featured: [],
          today: [],
          weekend: [],
        },
      },
    }),
  );
  await page
    .getByRole('alert')
    .filter({ hasText: 'Không thể tải bảng tin' })
    .getByRole('button', { name: 'Thử lại' })
    .click();
  await expect(
    page.getByText('Test explanation'),
  ).toBeVisible();
});
