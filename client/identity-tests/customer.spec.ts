import { test, expect } from '@playwright/test';
import { randomUUID } from 'node:crypto';

for (const width of [1280, 390])
  test(`Identity customer journey at ${width}px with PostgreSQL and SMTP`, async ({
    page,
    request,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    const email = `browser-${randomUUID()}@example.test`,
      password = randomUUID(),
      replacement = randomUUID();
    async function otp() {
      const list = await (
        await request.get('http://127.0.0.1:8025/api/v1/messages')
      ).json();
      const mail = list.messages.find((m: { To: { Address: string }[] }) =>
        m.To.some((to) => to.Address === email),
      );
      expect(mail).toBeTruthy();
      const detail = await (
        await request.get('http://127.0.0.1:8025/api/v1/message/' + mail.ID)
      ).json();
      return detail.Text.match(/\b\d{6}\b/)[0];
    }
    await page.goto('/dang-ky');
    await expect(page.getByText('Tiếp tục với Google')).toHaveCount(0);
    await page.getByLabel('Email', { exact: true }).fill(email);
    await page.getByLabel('Mật khẩu', { exact: true }).fill(password);
    await page.getByRole('button', { name: 'Đăng ký', exact: true }).click();
    await expect(page).toHaveURL(/xac-minh/);
    await page.getByLabel('Mã xác minh').fill(await otp());
    await page.getByRole('button', { name: 'Xác minh', exact: true }).click();
    await expect(
      page.getByText('Email đã xác minh. Bạn có thể đăng nhập.'),
    ).toBeVisible();
    await page.getByRole('link', { name: 'Đến đăng nhập' }).click();
    await page.getByLabel('Email', { exact: true }).fill(email);
    await page.getByLabel('Mật khẩu', { exact: true }).fill(password);
    await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
    await expect(page).toHaveURL(/toi/);
    await page.getByLabel('Tên hiển thị').fill('An Cần Thơ');
    await page.getByRole('button', { name: 'Lưu hồ sơ' }).click();
    await expect(page.getByText('Đã lưu thông tin của bạn.')).toBeVisible();
    await page.getByRole('tab', { name: 'Sở thích' }).click();
    await page
      .getByRole('textbox', { name: 'Sở thích khám phá (tùy chọn)' })
      .fill('Ẩm thực địa phương');
    await page.getByRole('button', { name: 'Lưu sở thích' }).click();
    await expect(page.getByText('Đã lưu thông tin của bạn.')).toBeVisible();
    await page.reload();
    await expect(page.getByLabel('Tên hiển thị')).toHaveValue('An Cần Thơ');
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await page.screenshot({
      path: `test-results/identity/account-${width}.png`,
      fullPage: true,
    });
    await page.getByRole('button', { name: 'Đăng xuất', exact: true }).click();
    await page.goto('/quen-mat-khau');
    await page.getByLabel('Email', { exact: true }).fill(email);
    await page
      .getByRole('button', { name: 'Gửi mã khôi phục', exact: true })
      .click();
    await expect(page.getByLabel('Mã khôi phục')).toBeVisible();
    await page.getByLabel('Mã khôi phục').fill('000000');
    await page.getByLabel('Mật khẩu mới').fill(replacement);
    await page.getByRole('button', { name: 'Đặt lại mật khẩu' }).click();
    await expect(
      page.getByText('Mã không hợp lệ hoặc đã hết hạn. Hãy gửi lại mã.'),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Gửi lại mã', exact: true }).click();
    await expect(page.getByLabel('Mã khôi phục')).toHaveValue('');
    await page.getByLabel('Mã khôi phục').fill(await otp());
    await page.getByRole('button', { name: 'Đặt lại mật khẩu' }).click();
    await expect(
      page.getByText(
        'Đã đặt lại mật khẩu và đăng xuất các phiên cũ. Bạn có thể đăng nhập.',
      ),
    ).toBeVisible();
    await page.getByRole('link', { name: 'Đến đăng nhập' }).click();
    await page.getByLabel('Email', { exact: true }).fill(email);
    await page.getByLabel('Mật khẩu', { exact: true }).fill(replacement);
    await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
    await expect(page).toHaveURL(/toi/);
    await page.getByRole('tab', { name: 'Bảo mật' }).click();
    await page.getByLabel('Mật khẩu hiện tại').fill(replacement);
    await page.getByLabel('Mật khẩu mới').fill(password);
    await page
      .getByRole('button', { name: 'Đổi mật khẩu', exact: true })
      .click();
    await expect(
      page.getByText('Đã đổi mật khẩu. Vui lòng đăng nhập lại.', {
        exact: true,
      }),
    ).toBeVisible();
    await page.reload();
    await expect(
      page.getByRole('link', { name: 'Đăng nhập', exact: true }),
    ).toBeVisible();
  });

test('empty API response shows a Vietnamese retry message', async ({
  page,
}) => {
  await page.route('**/api/v1/auth/register', (route) =>
    route.fulfill({ status: 502, body: '' }),
  );
  await page.goto('/dang-ky');
  await page.getByLabel('Email', { exact: true }).fill('empty@example.test');
  await page.getByLabel('Mật khẩu', { exact: true }).fill('Abc123');
  await page.getByRole('button', { name: 'Đăng ký', exact: true }).click();
  await expect(
    page.getByText('Máy chủ tạm thời gián đoạn. Vui lòng thử lại.'),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Đăng ký', exact: true }),
  ).toBeEnabled();
});
