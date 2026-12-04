import { expect, test } from '@playwright/test';
import type { Trip, TripWrite } from '@goease/contracts';

test('Trip save opens the saved details and a failed save keeps the editor', async ({
  page,
}) => {
  const id = '22222222-2222-4222-8222-222222222222';
  const detail = `/di-choi/chuyen-di/${id}`;
  let saved: Trip | undefined;
  let firstSave = true;
  function store(trip: TripWrite) {
    saved = {
      ...trip,
      id,
      days: trip.days.map((day) =>
        day.map((stop) => ({ ...stop, catalog: null })),
      ),
      dayCount: trip.days.length,
      version: (saved?.version ?? 0) + 1,
      updatedAt: '2026-12-04T08:00:00Z',
      invitation: null,
    };
    return { ok: true, data: saved };
  }

  await page.route('**/api/v1/auth/me', (route) =>
    route.fulfill({
      json: {
        ok: true,
        data: {
          id: '11111111-1111-4111-8111-111111111111',
          email: 'owner@example.test',
          role: 'traveler',
        },
      },
    }),
  );
  await page.route('**/api/v1/trips', (route) => {
    if (firstSave) {
      firstSave = false;
      return route.fulfill({
        status: 503,
        json: {
          ok: false,
          error: {
            code: 'DATABASE_UNAVAILABLE',
            message: 'Tạm thời chưa lưu được lịch trình.',
          },
        },
      });
    }
    return route.fulfill({
      status: 201,
      json: store(route.request().postDataJSON().trip),
    });
  });
  await page.route(`**/api/v1/trips/${id}`, (route) => {
    if (route.request().method() === 'PUT') {
      const { trip, version } = route.request().postDataJSON();
      expect(version).toBe(saved?.version);
      return route.fulfill({ json: store(trip) });
    }
    return route.fulfill({ json: { ok: true, data: saved } });
  });

  await page.goto('/di-choi/chuyen-di/moi');
  await page.getByLabel('Tên chuyến đi').fill('Hai ngày ở Cần Thơ');
  await page.getByRole('button', { name: 'Lưu lịch trình' }).click();
  await expect(
    page.getByText('Tạm thời chưa lưu được lịch trình.', { exact: true }),
  ).toBeVisible();
  await expect(page.getByLabel('Tên chuyến đi')).toHaveValue(
    'Hai ngày ở Cần Thơ',
  );
  await expect(page).toHaveURL(/\/chuyen-di\/moi$/);

  await page.getByRole('button', { name: 'Lưu lịch trình' }).click();
  await expect(page).toHaveURL(detail);
  await expect(
    page.getByRole('heading', { name: 'Hai ngày ở Cần Thơ' }),
  ).toBeVisible();
  await expect(page.getByRole('heading', { name: /^Ngày 2/ })).toBeVisible();
  await expect(page.getByLabel('Tên chuyến đi')).toHaveCount(0);
  await expect(
    page.getByRole('button', { name: 'Rủ bạn cùng đi' }),
  ).toBeDisabled();

  await page.getByRole('link', { name: 'Chỉnh sửa lịch trình' }).click();
  await expect(page).toHaveURL(`${detail}/chinh-sua`);
  await page.getByLabel('Tên chuyến đi').fill('Cuối tuần ở Cần Thơ');
  await page.getByRole('button', { name: 'Lưu lịch trình' }).click();
  await expect(page).toHaveURL(detail);
  await expect(
    page.getByRole('heading', { name: 'Cuối tuần ở Cần Thơ' }),
  ).toBeVisible();
  await page.reload();
  await expect(
    page.getByRole('heading', { name: 'Cuối tuần ở Cần Thơ' }),
  ).toBeVisible();

  const firstDay = page.locator('#trip-day-1');
  const secondDay = page.locator('#trip-day-2');
  for (const width of [1440, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    const first = (await firstDay.boundingBox())!;
    const second = (await secondDay.boundingBox())!;
    const overview = (await page.locator('main header').boundingBox())!;
    expect(overview.width).toBeGreaterThan(1100);
    expect(first.x).toBe(overview.x);
    expect(second.x + second.width).toBeCloseTo(overview.x + overview.width, 0);
    expect(second.y).toBe(first.y);
  }
  await page.setViewportSize({ width: 390, height: 844 });
  const first = (await firstDay.boundingBox())!;
  const second = (await secondDay.boundingBox())!;
  expect(second.x).toBe(first.x);
  expect(second.y).toBeGreaterThan(first.y + first.height);
  expect(second.x + second.width).toBeLessThanOrEqual(390);
});
