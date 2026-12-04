import { expect, test } from '@playwright/test';
import jsQR from 'jsqr';

const ACC_A = '11111111-1111-4111-8111-111111111111';
const OUTING_1 = '22222222-2222-4222-8222-222222222222';
const SHARE_1 = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const CAT_1 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const TOKEN_1 = 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';

function makeServerOuting(title = 'Kèo cuối tuần Cần Thơ') {
  return {
    id: OUTING_1,
    title,
    proposedTime: '2026-12-06T18:00:00.000Z',
    timeZone: 'Asia/Ho_Chi_Minh',
    status: 'ready',
    version: 2,
    items: [
      {
        catalogItemId: CAT_1,
        note: 'Ghi chú riêng tư của chủ kèo',
        position: 1,
        availability: 'available',
        catalog: {
          id: CAT_1,
          kind: 'place',
          title: 'Bến Ninh Kiều',
          summary: 'Dạo mát bên sông Hậu.',
          areaCode: 'ninh-kieu',
          address: 'Hai Bà Trưng, Ninh Kiều, Cần Thơ',
          location: { latitude: 10.033, longitude: 105.788 },
          price: {
            status: 'free',
            min: 0,
            max: 0,
            currency: 'VND',
            note: null,
          },
          schedule: { status: 'unknown', summary: 'Mở cả ngày', windows: [] },
          images: [],
          eventState: null,
          directionsUrl: 'https://maps.google.com/?q=10.033,105.788',
        },
      },
    ],
    createdAt: '2026-12-01T01:00:00.000Z',
    updatedAt: '2026-12-01T02:00:00.000Z',
  };
}

function makePublicInvitation(
  title = 'Kèo cuối tuần Cần Thơ',
  mode: 'live' | 'snapshot' = 'live',
  unavailable = false,
) {
  return {
    title,
    proposedTime: '2026-12-06T18:00:00.000Z',
    timeZone: 'Asia/Ho_Chi_Minh',
    sharedAt: '2026-12-01T02:00:00.000Z',
    updatedAt: '2026-12-01T02:00:00.000Z',
    expiresAt: '2026-12-08T02:00:00.000Z',
    mode,
    items: [
      unavailable
        ? {
            position: 1,
            availability: 'unavailable',
            catalog: null,
          }
        : {
            position: 1,
            availability: 'available',
            catalog: makeServerOuting(title).items[0]!.catalog,
          },
    ],
  };
}

test('M2.01 Invite flow: opt-in gate, preview card, PNG export, QR decode with fragment, and native share cancel vs success', async ({
  page,
}) => {
  let activeShare: Record<string, unknown> | null = null;
  let putCalls = 0;

  await page.addInitScript(() => {
    (window as unknown as Record<string, unknown>).__shareCalls = [];
    let nextMode: 'abort' | 'resolve' = 'abort';
    (window as unknown as Record<string, unknown>).__setShareMode = (
      m: 'abort' | 'resolve',
    ) => {
      nextMode = m;
    };
    navigator.canShare = (data?: ShareData) =>
      Boolean(data?.files && data.files.length > 0);
    navigator.share = async (data?: ShareData) => {
      ((window as unknown as Record<string, unknown>).__shareCalls as unknown[]).push({
        title: data?.title,
        url: data?.url,
        fileCount: data?.files?.length ?? 0,
      });
      if (nextMode === 'abort') {
        const err = new Error('User cancelled');
        err.name = 'AbortError';
        throw err;
      }
    };
  });

  await page.route('**/api/v1/auth/me', (route) =>
    route.fulfill({
      json: {
        ok: true,
        data: { id: ACC_A, email: 'a@example.test', role: 'traveler' },
      },
    }),
  );
  await page.route(`**/api/v1/outings/${OUTING_1}`, (route) =>
    route.fulfill({ json: { ok: true, data: makeServerOuting() } }),
  );
  await page.route(`**/api/v1/outings/${OUTING_1}/invitation*`, async (route) => {
    const method = route.request().method();
    if (method === 'GET') {
      return route.fulfill({ json: { ok: true, data: { activeShare } } });
    }
    if (method === 'PUT') {
      putCalls += 1;
      activeShare = {
        id: SHARE_1,
        outingVersion: 2,
        createdAt: '2026-12-01T02:00:00.000Z',
        expiresAt: '2026-12-08T02:00:00.000Z',
        revokedAt: null,
        status: 'active',
      };
      return route.fulfill({
        json: {
          ok: true,
          data: {
            share: activeShare,
            token: TOKEN_1,
            sharePath: `/chia-se/loi-moi#${TOKEN_1}`,
          },
        },
      });
    }
    return route.fallback();
  });
  await page.route('**/api/v1/shared/outings/invitation', (route) => {
    expect(route.request().headers().authorization).toBe(`Bearer ${TOKEN_1}`);
    return route.fulfill({
      json: { ok: true, data: makePublicInvitation() },
    });
  });

  await page.goto(`/di-choi/${OUTING_1}`);
  // Loading page does NOT auto-enable sharing
  expect(putCalls).toBe(0);
  await expect(page.getByText('Riêng tư', { exact: true })).toBeVisible();

  // Open invite dialog -> shows explanation before enabling
  await page.getByRole('button', { name: 'Rủ bạn đi chơi' }).click();
  await expect(
    page.getByText('Người nhận sẽ thấy kế hoạch mới nhất đã lưu'),
  ).toBeVisible();
  expect(putCalls).toBe(0);

  // Opt-in -> calls PUT and loads preview card via GET /shared/outings/invitation
  await page.getByRole('button', { name: 'Bật lời mời & xem thiệp' }).click();
  expect(putCalls).toBe(1);
  const card = page.getByRole('article', {
    name: 'Thiệp mời: Kèo cuối tuần Cần Thơ',
  });
  await expect(card).toBeVisible();
  await expect(card.getByText('Đi chơi cùng mình nhé!')).toBeVisible();
  // Private note must NOT appear in card preview
  await expect(card.getByText('Ghi chú riêng tư của chủ kèo')).toHaveCount(0);

  // Verify QR image decodes to exact URL including #token fragment
  const qrSrc = await page
    .getByRole('img', { name: 'Mã QR lời mời GoEase' })
    .getAttribute('src');
  expect(qrSrc).toMatch(/^data:image\/png;base64,/);
  const decodedQr = await page.evaluate(async (dataUrl) => {
    const img = new Image();
    img.src = dataUrl!;
    await new Promise((r) => {
      img.onload = r;
    });
    const canvas = document.createElement('canvas');
    canvas.width = img.width;
    canvas.height = img.height;
    const ctx = canvas.getContext('2d')!;
    ctx.drawImage(img, 0, 0);
    const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    return {
      data: Array.from(imageData.data),
      width: imageData.width,
      height: imageData.height,
    };
  }, qrSrc);
  const qrResult = jsQR(
    new Uint8ClampedArray(decodedQr.data),
    decodedQr.width,
    decodedQr.height,
  );
  expect(qrResult?.data).toContain(`/chia-se/loi-moi#${TOKEN_1}`);

  // Verify PNG download produces valid PNG signature
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Tải thiệp PNG' }).click(),
  ]);
  expect(download.suggestedFilename()).toBe('goease-loi-moi.png');
  const stream = await download.createReadStream();
  const chunks: Buffer[] = [];
  for await (const chunk of stream!) {
    chunks.push(chunk as Buffer);
  }
  const pngBuffer = Buffer.concat(chunks);
  expect(pngBuffer.subarray(0, 4).toString('hex')).toBe('89504e47');

  // Native share: AbortError -> cancelled feedback (not success)
  await page.getByRole('button', { name: 'Chia sẻ qua hệ thống' }).click();
  await expect(page.getByText('Đã hủy chia sẻ qua hệ thống.')).toBeVisible();

  // Native share: resolve -> success feedback
  await page.evaluate(() =>
    (
      window as unknown as { __setShareMode: (m: 'resolve') => void }
    ).__setShareMode('resolve'),
  );
  await page.getByRole('button', { name: 'Chia sẻ qua hệ thống' }).click();
  await expect(
    page.getByText('Đã chia sẻ lời mời qua hệ thống.'),
  ).toBeVisible();

  // Refresh page -> does NOT auto-call PUT; opening dialog recovers same link
  await page.reload();
  await expect(page.getByText('Đang mời bạn')).toBeVisible();
  expect(putCalls).toBe(1);
  await page.getByRole('button', { name: 'Rủ bạn đi chơi' }).click();
  expect(putCalls).toBe(2);
  await expect(page.locator('#invite-url-readonly')).toHaveValue(
    new RegExp(`/chia-se/loi-moi#${TOKEN_1}$`),
  );
});

test('M2.01 Guest route /chia-se/loi-moi#<token> & legacy /chia-se/keo/:token: 409 retry, 404, pageshow bfcache, and back nav without token leak', async ({
  page,
}) => {
  let invitationCalls = 0;
  let return404 = false;

  await page.route('**/api/v1/shared/outings/invitation', (route) => {
    invitationCalls += 1;
    expect(route.request().headers().authorization).toBe(`Bearer ${TOKEN_1}`);
    if (return404) {
      return route.fulfill({
        status: 404,
        json: {
          ok: false,
          error: { code: 'NOT_FOUND', message: 'Not found' },
        },
      });
    }
    if (invitationCalls === 1) {
      return route.fulfill({
        status: 409,
        json: { ok: false, error: { code: 'CONFLICT', message: 'Retry' } },
      });
    }
    return route.fulfill({
      json: {
        ok: true,
        data: makePublicInvitation('Kèo Cần Thơ Đêm', 'live', true),
      },
    });
  });

  await page.goto(`/chia-se/loi-moi#${TOKEN_1}`);
  // Auto-retries once on 409 and renders
  await expect(
    page.getByRole('heading', { name: 'Kèo Cần Thơ Đêm' }),
  ).toBeVisible();
  expect(invitationCalls).toBe(2);
  await expect(page.getByText('Lời mời trực tiếp')).toBeVisible();
  await expect(page.getByText('Không còn công khai', { exact: true })).toBeVisible();

  // Simulate bfcache pageshow restore after invitation was revoked -> hides stale content and shows 404
  return404 = true;
  await page.evaluate(() => {
    const evt = new PageTransitionEvent('pageshow', { persisted: true });
    window.dispatchEvent(evt);
  });
  await expect(
    page.getByRole('heading', { name: 'Lời mời không còn hiệu lực' }),
  ).toBeVisible();
  await expect(page.getByText('Kèo Cần Thơ Đêm')).toHaveCount(0);

  // Legacy /chia-se/keo/:token also uses GET /shared/outings/invitation and supports back nav without query token
  return404 = false;
  invitationCalls = 0;
  await page.route('**/api/v1/shared/outings/invitation', (route) =>
    route.fulfill({
      json: {
        ok: true,
        data: makePublicInvitation('Kèo Snapshot Cũ', 'snapshot', false),
      },
    }),
  );
  await page.route(`**/api/v1/discovery/items/${CAT_1}`, (route) =>
    route.fulfill({
      json: {
        ok: true,
        data: {
          ...makeServerOuting().items[0]!.catalog,
          slug: 'ben-ninh-kieu',
          description: 'Dạo mát bên sông Hậu.',
          categoryCodes: ['van-hoa'],
          audienceCodes: [],
          website: null,
          phone: null,
          place: { accessInformation: null },
          experience: null,
          event: null,
          publication: 'published',
          verification: 'verified',
          locationVerified: true,
          scheduleVerified: true,
          version: 1,
          updatedAt: '2026-12-01T02:00:00.000Z',
          verifiedAt: '2026-12-01T02:00:00.000Z',
          distanceMeters: null,
          sources: [],
        },
      },
    }),
  );
  await page.route('**/api/v1/discovery/metadata', (route) =>
    route.fulfill({
      json: {
        ok: true,
        data: {
          areas: [{ code: 'ninh-kieu', name: 'Ninh Kiều' }],
          categories: [],
          tags: [],
        },
      },
    }),
  );

  await page.goto(`/chia-se/keo/${TOKEN_1}`);
  await expect(
    page.getByRole('heading', { name: 'Kèo Snapshot Cũ' }),
  ).toBeVisible();
  await expect(page.getByText('Bản chụp chỉ đọc')).toBeVisible();
  await page.getByRole('link', { name: 'Bến Ninh Kiều' }).click();
  await expect(page).toHaveURL(new RegExp(`/kham-pha/${CAT_1}$`));
  await expect(page).not.toHaveURL(/token=/);
  await page.getByRole('link', { name: 'Quay lại lời mời' }).click();
  await expect(page).toHaveURL(new RegExp(`/chia-se/keo/${TOKEN_1}$`));
});
