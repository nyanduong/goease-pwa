import { expect, test, type BrowserContext } from '@playwright/test';
import { once } from 'node:events';
import type { Server } from 'node:http';
import { testDatabase } from '../../server/test/helpers/test-database';
import {
  seedRewardFixture,
  fixtureEmail,
  fixturePassword,
} from '../../server/test/helpers/rewards-fixture';
import { migrate } from '../../server/src/infrastructure/migrate';
import { createApp } from '../../server/src/app';
const origin = 'http://localhost:5294';
let db: Awaited<ReturnType<typeof testDatabase>>, api: Server;
test.beforeAll(async () => {
  process.env.GOEASE_WEB_ORIGIN = origin;
  db = await testDatabase();
  await migrate(db.pool);
  await seedRewardFixture(db.pool);
  api = createApp(() => {}, undefined, db.pool, false, undefined, true).listen(
    3094,
    'localhost',
  );
  await once(api, 'listening');
});
test.afterAll(async () => {
  if (api) await new Promise<void>((r) => api.close(() => r()));
  await db?.close();
});
async function signIn(context: BrowserContext, role: string) {
  const response = await context.request.post(origin + '/api/v1/auth/login', {
    headers: { Origin: origin },
    data: { email: fixtureEmail(role), password: fixturePassword },
  });
  expect(response.status()).toBe(200);
}
test('Admin and manager complete email-bound onboarding in the browser', async ({
  browser,
}) => {
  const admin = await browser.newContext(),
    manager = await browser.newContext(),
    staff = await browser.newContext();
  try {
    const a = await admin.newPage();
    await a.goto(origin + '/doi-tac');
    await a.getByRole('link', { name: 'Đăng nhập để tiếp tục' }).click();
    await a.locator('input[type=email]').fill(fixtureEmail('admin'));
    await a.locator('input[type=password]').fill(fixturePassword);
    await a
      .locator('form')
      .getByRole('button', { name: 'Đăng nhập', exact: true })
      .click();
    await a.getByLabel('Tên đối tác').fill('Đối tác kiểm thử');
    await a.getByLabel('Điểm sử dụng').fill('Điểm thử mới');
    await a.getByLabel('Email người phụ trách').fill(fixtureEmail('other'));
    await a.getByLabel('Hạn mức voucher').fill('5');
    await a.getByRole('button', { name: 'Xác minh và gửi lời mời' }).click();
    await expect(
      a.getByText('Đối tác kiểm thử · Điểm thử mới', { exact: true }),
    ).toBeVisible();
    await signIn(manager, 'other');
    const m = await manager.newPage();
    await m.goto(origin + '/doi-tac');
    await m.getByRole('button', { name: 'Chấp nhận lời mời' }).click();
    await m.getByLabel('Email nhân viên').fill(fixtureEmail('staff2'));
    await m.getByRole('button', { name: 'Gửi lời mời tại điểm này' }).click();
    await signIn(staff, 'staff2');
    const s = await staff.newPage();
    await s.goto(origin + '/doi-tac');
    await s.getByRole('button', { name: 'Chấp nhận lời mời' }).click();
    await expect(
      s.getByRole('option').filter({ hasText: 'Điểm thử mới' }),
    ).toHaveCount(1);
    await m.reload();
    await expect(
      m.getByText(fixtureEmail('staff2') + ' · Đang làm việc'),
    ).toBeVisible();
    await m.getByRole('button', { name: 'Dừng quyền' }).click();
    await expect(m.getByText('Chưa có nhân viên tại điểm.')).toBeVisible();
    await s.reload();
    await expect(s.getByRole('heading', { name: 'Xác minh mã' })).toBeVisible();
    await expect(
      s.getByRole('option').filter({ hasText: 'Điểm thử mới' }),
    ).toHaveCount(0);
  } finally {
    await Promise.all([admin, manager, staff].map((c) => c.close()));
  }
});
test('Manager proposes, admin publishes, traveler receives a QR, staff recovers from a lost confirmation', async ({
  browser,
}, info) => {
  const manager = await browser.newContext(),
    admin = await browser.newContext(),
    traveler = await browser.newContext({
      viewport: { width: 1440, height: 900 },
    }),
    staff = await browser.newContext({ viewport: { width: 390, height: 844 } });
  try {
    await Promise.all([
      signIn(manager, 'manager'),
      signIn(admin, 'admin'),
      signIn(staff, 'staff'),
    ]);
    const m = await manager.newPage();
    await m.goto(origin + '/doi-tac');
    const title = 'Buổi nặn gốm thử nghiệm';
    await m.getByLabel('Tên ưu đãi').fill(title);
    await m.getByLabel('Quyền lợi').fill('Giảm 10.000 đồng');
    await m.getByLabel('Điều kiện sử dụng').fill('Một lần tại quầy');
    await m.getByLabel('Bên tài trợ').fill('Xưởng mẫu');
    await m.getByLabel('Tổng số voucher').fill('3');
    const dates = [
      new Date(Date.now() - 86400000),
      new Date(Date.now() + 7 * 86400000),
    ];
    await m.getByLabel('Từ lúc').fill(dates[0]!.toISOString().slice(0, 16));
    await m.getByLabel('Đến lúc').fill(dates[1]!.toISOString().slice(0, 16));
    await m.getByRole('button', { name: 'Gửi duyệt', exact: true }).click();
    await expect(m.getByRole('heading', { name: title })).toBeVisible();
    const a = await admin.newPage();
    await a.goto(origin + '/doi-tac');
    const review = a.getByRole('article').filter({ hasText: title });
    await review
      .getByLabel('Lý do quyết định')
      .fill('Đã kiểm tra điều khoản mẫu');
    await review.getByRole('button', { name: 'Duyệt và phát hành' }).click();
    await expect(review).toContainText('Đã phát hành');
    const t = await traveler.newPage();
    await t.goto(origin + '/uu-dai');
    await expect(t.getByRole('heading', { name: title })).toBeVisible();
    await t
      .getByRole('article')
      .filter({ hasText: title })
      .getByRole('link', { name: 'Đăng nhập để nhận' })
      .click();
    await t.locator('input[type=email]').fill(fixtureEmail('traveler'));
    await t.locator('input[type=password]').fill(fixturePassword);
    await t
      .locator('form')
      .getByRole('button', { name: 'Đăng nhập', exact: true })
      .click();
    await t
      .getByRole('article')
      .filter({ hasText: title })
      .getByRole('button', { name: 'Nhận voucher' })
      .click();
    await t.getByRole('link', { name: 'Mở Quà của tôi' }).click();
    await expect(t.getByRole('heading', { name: title })).toBeVisible();
    const qr = t.getByAltText('Mã QR voucher để nhân viên quét');
    const image = await qr.screenshot();
    await t.screenshot({ path: info.outputPath('wallet-1440.png') });
    const s = await staff.newPage();
    await s.goto(origin + '/doi-tac');
    await s.getByLabel('Chụp hoặc chọn ảnh QR').setInputFiles({
      name: 'voucher.png',
      mimeType: 'image/png',
      buffer: image,
    });
    await expect(s.getByLabel('Mã voucher', { exact: true })).toHaveValue(
      /^[A-F0-9]{16}$/,
    );
    await s.getByRole('button', { name: 'Kiểm tra mã' }).click();
    await expect(s.getByText(title)).toBeVisible();
    await s.screenshot({ path: info.outputPath('counter-390.png') });
    expect(
      await s.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(390);
    await s.route(
      '**/api/v1/rewards/redemptions',
      async (route) => {
        const committed = await route.fetch();
        expect(committed.status()).toBe(200);
        await route.abort('failed');
      },
      { times: 1 },
    );
    await s.getByRole('button', { name: 'Xác nhận sử dụng' }).click();
    await expect(s.getByText(/Chưa xác nhận — kiểm tra lại/)).toBeVisible();
    await s.reload();
    await s
      .getByRole('button', { name: 'Tra kết quả lần vừa xác nhận' })
      .click();
    await expect(
      s.getByRole('status').filter({ hasText: 'Đã xác nhận sử dụng' }),
    ).toBeVisible();
    await t.reload();
    await expect(t.getByText('Đã sử dụng')).toBeVisible();
    await expect(qr).toHaveCount(0);
    expect(
      (
        await db.pool.query(
          "SELECT count(*)::int n FROM reward_attempt WHERE outcome='redeemed'",
        )
      ).rows[0].n,
    ).toBe(1);
  } finally {
    await Promise.all([manager, admin, traveler, staff].map((c) => c.close()));
  }
});
