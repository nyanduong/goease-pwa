import { expect, test } from '@playwright/test';

const ACC_A = '11111111-1111-4111-8111-111111111111';
const ACC_B = '22222222-2222-4222-8222-222222222222';
const ADMIN_ID = '33333333-3333-4333-8333-333333333333';
const CAT_1 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const CAT_2 = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const OUTING_1 = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const SHARE_1 = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';

function makeCatalogItem(id: string, title: string) {
  return {
    id,
    kind: 'place' as const,
    slug: 'diem-tham-quan-2',
    title,
    summary: `Tóm tắt ${title}`,
    description: `Mô tả ${title}`,
    areaCode: 'can-tho',
    categoryCodes: ['van-hoa'],
    audienceCodes: [],
    address: null,
    location: null,
    price: {
      status: 'unknown' as const,
      min: null,
      max: null,
      currency: 'VND' as const,
      note: null,
    },
    schedule: { status: 'unknown' as const, summary: null, windows: [] },
    website: null,
    phone: null,
    images: [],
    place: { accessInformation: null },
    experience: null,
    event: null,
    publication: 'published' as const,
    verification: 'verified' as const,
    locationVerified: false,
    scheduleVerified: false,
    version: 1,
    updatedAt: '2026-11-30T00:00:00+07:00',
    verifiedAt: '2026-11-30T00:00:00+07:00',
    eventState: null,
    directionsUrl: null,
    distanceMeters: null,
    sources: [],
  };
}

test('1 & 2 & J: legacy migration, guest/account collision, expired session, cross-tab switch, and admin keeps guest draft', async ({
  page,
}) => {
  let activeAccount: { id: string; email: string; role: string } | null = {
    id: ACC_A,
    email: 'a@example.test',
    role: 'traveler',
  };
  let postCount = 0;

  await page.route('**/api/v1/auth/me', (route) => {
    if (!activeAccount) {
      return route.fulfill({
        status: 401,
        json: {
          ok: false,
          error: { code: 'UNAUTHENTICATED', message: 'Expired' },
        },
      });
    }
    return route.fulfill({ json: { ok: true, data: activeAccount } });
  });
  await page.route('**/api/v1/outings?*', (route) =>
    route.fulfill({
      json: {
        ok: true,
        data: {
          items: [],
          page: 1,
          pageSize: 12,
          total: 0,
          hasNextPage: false,
        },
      },
    }),
  );
  await page.route('**/api/v1/outings', (route) => {
    if (route.request().method() === 'POST') {
      postCount += 1;
      return route.fulfill({
        status: 500,
        json: { ok: false, error: { code: 'INTERNAL_ERROR', message: 'Err' } },
      });
    }
    return route.continue();
  });

  // Seed legacy goease_outing_draft_v1 for ACC_A before loading
  await page.goto('/di-choi');
  await page.evaluate((accA) => {
    window.localStorage.setItem(
      'goease_outing_draft_v1',
      JSON.stringify({
        ownerScope: accA,
        title: 'Nháp legacy của A',
        proposedTime: null,
        items: [],
        pendingCreate: null,
      }),
    );
  }, ACC_A);
  await page.reload();
  await expect(page.getByLabel('Tên kèo *')).toHaveValue('Nháp legacy của A');

  // Trigger failed save so pendingCreate is stored in user_ACC_A
  await page.getByRole('button', { name: 'Lưu vào tài khoản' }).click();
  await expect(page.getByRole('alert')).toContainText('Err');
  expect(postCount).toBe(1);

  // Expired session on reload must NOT wipe user_ACC_A
  activeAccount = null;
  await page.reload();
  const storedA = await page.evaluate(
    (id) => window.localStorage.getItem(`goease_outing_draft_user_${id}_v1`),
    ACC_A,
  );
  expect(storedA).toContain('Nháp legacy của A');

  // Guest creates a draft, then logs in as Admin -> guest draft must stay untouched
  await page.getByRole('button', { name: 'Tạo nháp mới' }).click();
  await page.getByLabel('Tên kèo *').fill('Nháp Guest giữ lại');
  activeAccount = {
    id: ADMIN_ID,
    email: 'admin@example.test',
    role: 'local_admin',
  };
  await page.reload();
  const guestStillThere = await page.evaluate(() =>
    window.localStorage.getItem('goease_outing_draft_guest_v1'),
  );
  expect(guestStillThere).toContain('Nháp Guest giữ lại');

  // Guest logs in as ACC_A (which already has user_ACC_A) -> collision dialog shown, not silent overwrite
  activeAccount = { id: ACC_A, email: 'a@example.test', role: 'traveler' };
  await page.goto('/di-choi');
  await expect(page.getByText('Phát hiện có hai bản nháp kèo')).toBeVisible();
  await page.getByRole('button', { name: /Giữ nháp hiện tại/ }).click();

  // Cross-tab switch to ACC_B before clicking Save -> blocks POST A into B
  activeAccount = { id: ACC_B, email: 'b@example.test', role: 'traveler' };
  await page.getByRole('button', { name: 'Lưu vào tài khoản' }).click();
  expect(postCount).toBe(1);
});

test('5: retry create with +07:00 proposedTime reuses same clientRequestId without duplicate', async ({
  page,
}) => {
  const keys: string[] = [];
  await page.route('**/api/v1/auth/me', (route) =>
    route.fulfill({
      json: {
        ok: true,
        data: { id: ACC_A, email: 'a@example.test', role: 'traveler' },
      },
    }),
  );
  await page.route('**/api/v1/outings?*', (route) =>
    route.fulfill({
      json: {
        ok: true,
        data: {
          items: [],
          page: 1,
          pageSize: 12,
          total: 0,
          hasNextPage: false,
        },
      },
    }),
  );
  await page.route('**/api/v1/outings', async (route) => {
    const body = route.request().postDataJSON() as { clientRequestId: string };
    keys.push(body.clientRequestId);
    if (keys.length === 1) {
      return route.abort('failed');
    }
    return route.fulfill({
      status: 200,
      json: {
        ok: true,
        data: {
          replayed: true,
          outing: {
            id: OUTING_1,
            title: 'Kèo có giờ VN',
            proposedTime: '2030-12-01T11:30:00.000Z',
            timeZone: 'Asia/Ho_Chi_Minh',
            status: 'draft',
            version: 1,
            items: [],
            createdAt: '2026-11-30T00:00:00+07:00',
            updatedAt: '2026-11-30T00:00:00+07:00',
          },
        },
      },
    });
  });
  await page.route(`**/api/v1/outings/${OUTING_1}`, (route) =>
    route.fulfill({
      json: {
        ok: true,
        data: {
          id: OUTING_1,
          title: 'Kèo có giờ VN',
          proposedTime: '2030-12-01T11:30:00.000Z',
          timeZone: 'Asia/Ho_Chi_Minh',
          status: 'draft',
          version: 1,
          items: [],
          createdAt: '2026-11-30T00:00:00+07:00',
          updatedAt: '2026-11-30T00:00:00+07:00',
        },
      },
    }),
  );
  await page.route(`**/api/v1/outings/${OUTING_1}/share-links*`, (route) =>
    route.fulfill({
      json: {
        ok: true,
        data: {
          items: [],
          page: 1,
          pageSize: 10,
          total: 0,
          hasNextPage: false,
        },
      },
    }),
  );

  await page.goto('/di-choi');
  await page.getByRole('button', { name: 'Tạo nháp mới' }).click();
  await page.getByLabel('Tên kèo *').fill('Kèo có giờ VN');
  await page
    .getByLabel('Thời gian dự kiến (giờ Việt Nam)')
    .fill('2030-12-01T18:30');
  await page.getByRole('button', { name: 'Lưu vào tài khoản' }).click();
  await expect(page.getByRole('alert')).toContainText('Mất kết nối');

  await page.reload();
  await page.getByRole('button', { name: 'Lưu vào tài khoản' }).click();
  await expect(page).toHaveURL(new RegExp(`/di-choi/${OUTING_1}$`));
  expect(keys.length).toBe(2);
  expect(keys[0]).toBe(keys[1]);
});

test('3 & 4 & A & B & H: saved editor baseVersion mismatch, live availability hydration, PUT input lock, target add-choice, and share unknown recovery', async ({
  page,
}) => {
  let serverVersion = 1;
  let item1Available = true;
  let releasePut!: () => void;
  const putGate = new Promise<void>((r) => {
    releasePut = r;
  });
  let sharePosted = false;
  let shareListCallCount = 0;

  const buildOuting = () => ({
    id: OUTING_1,
    title: 'Kèo gốc',
    proposedTime: null,
    timeZone: 'Asia/Ho_Chi_Minh',
    status: 'ready',
    version: serverVersion,
    items: [
      {
        catalogItemId: CAT_1,
        note: 'Note 1',
        position: 1,
        availability: item1Available ? 'available' : 'unavailable',
        catalog: item1Available
          ? {
              id: CAT_1,
              kind: 'place',
              title: 'Điểm 1',
              summary: 'Tóm tắt 1',
              areaCode: 'can-tho',
              address: null,
              location: null,
              price: {
                status: 'unknown',
                min: null,
                max: null,
                currency: 'VND',
                note: null,
              },
              schedule: { status: 'unknown', summary: null, windows: [] },
              images: [],
              eventState: null,
              directionsUrl: null,
            }
          : null,
      },
    ],
    createdAt: '2026-11-30T00:00:00+07:00',
    updatedAt: '2026-11-30T00:00:00+07:00',
  });

  await page.route('**/api/v1/auth/me', (route) =>
    route.fulfill({
      json: {
        ok: true,
        data: { id: ACC_A, email: 'a@example.test', role: 'traveler' },
      },
    }),
  );
  await page.route(`**/api/v1/outings/${OUTING_1}`, async (route) => {
    if (route.request().method() === 'GET') {
      return route.fulfill({ json: { ok: true, data: buildOuting() } });
    }
    await putGate;
    serverVersion += 1;
    return route.fulfill({ json: { ok: true, data: buildOuting() } });
  });
  await page.route(
    `**/api/v1/outings/${OUTING_1}/share-links*`,
    async (route) => {
      if (route.request().method() === 'POST') {
        sharePosted = true;
        return route.abort('failed');
      }
      shareListCallCount += 1;
      return route.fulfill({
        json: {
          ok: true,
          data: {
            items: sharePosted
              ? [
                  {
                    id: SHARE_1,
                    outingVersion: serverVersion,
                    createdAt: '2026-11-30T00:00:00+07:00',
                    expiresAt: '2030-01-01T10:00:00+07:00',
                    revokedAt: null,
                    status: 'active',
                  },
                ]
              : [],
            page: 1,
            pageSize: 10,
            total: sharePosted ? 1 : 0,
            hasNextPage: false,
          },
        },
      });
    },
  );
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
  await page.route('**/api/v1/discovery/items?*', (route) =>
    route.fulfill({
      json: {
        ok: true,
        data: {
          items: [makeCatalogItem(CAT_2, 'Điểm 2')],
          page: 1,
          pageSize: 12,
          total: 1,
          hasNextPage: false,
          timeZone: 'Asia/Ho_Chi_Minh',
        },
      },
    }),
  );
  await page.route(`**/api/v1/discovery/items/${CAT_2}`, (route) =>
    route.fulfill({
      json: { ok: true, data: makeCatalogItem(CAT_2, 'Điểm 2') },
    }),
  );

  // Open editor (v1), edit title, then server bumps to v2 and withdraws CAT_1
  await page.goto(`/di-choi/${OUTING_1}`);
  await page.getByRole('button', { name: 'Chỉnh sửa kèo' }).click();
  await expect(page.getByLabel('Tên kèo *')).toHaveValue('Kèo gốc');
  await page.getByLabel('Tên kèo *').fill('Kèo đã sửa');

  serverVersion = 2;
  item1Available = false;
  await page.reload();

  // Finding A & B: detects version mismatch AND hydrates withdrawn CAT_1 honestly
  await expect(page.getByLabel('Tên kèo *')).toHaveValue('Kèo đã sửa');
  await expect(page.getByText('Kèo trên máy chủ đã thay đổi')).toBeVisible();
  await expect(page.getByText('Không còn công khai').first()).toBeVisible();

  // Accept new version and restore CAT_1 available to test PUT locking + Share unknown recovery
  item1Available = true;
  await page.getByRole('button', { name: 'Tải lại bản mới nhất' }).click();
  await expect(page.getByRole('heading', { name: 'Kèo gốc' })).toBeVisible();
  await page.getByRole('button', { name: 'Chỉnh sửa kèo' }).click();
  await expect(page.getByLabel('Tên kèo *')).toHaveValue('Kèo gốc');

  // Target add-choice flow
  await page.getByRole('link', { name: 'Tìm thêm địa điểm' }).click();
  await expect(page).toHaveURL(new RegExp(`targetOuting=${OUTING_1}`));
  await page.locator(`a[href*="${CAT_2}"]`).first().click();
  await page.getByRole('button', { name: 'Thêm vào kèo đang sửa' }).click();
  await page.getByRole('link', { name: /Quay lại kèo để lưu/ }).click();
  await expect(page.getByText('Các điểm trong kèo (2/5)')).toBeVisible();

  // PUT pending locks inputs
  await page.getByRole('button', { name: 'Lưu thay đổi' }).click();
  await expect(page.getByLabel('Tên kèo *')).toBeDisabled();
  releasePut();
  await expect(page.getByText('Đã lưu thay đổi kèo thành công.')).toBeVisible();

  // Finding H: Share POST lost response -> enters unknown state, disables blind retry, reconciles page 1
  await page.getByRole('button', { name: 'Chia sẻ kèo' }).click();
  const listBeforeShare = shareListCallCount;
  await page
    .getByLabel('Chọn thời điểm hết hạn link (giờ Việt Nam) *')
    .fill('2030-01-01T10:00');
  await page.getByRole('button', { name: 'Tạo link chia sẻ' }).click();
  await expect(
    page.getByRole('button', { name: 'Tạo link chia sẻ' }),
  ).toBeDisabled();
  await expect(page.getByText('Đang hoạt động')).toBeVisible();
  expect(sharePosted).toBe(true);
  expect(shareListCallCount).toBeGreaterThan(listBeforeShare);
});

test('7 & 8 & 9 & 10: list race, unavailable draft item, registration return-to, and mobile 390px choice row layout', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });

  // 9. Registration return-to preserves /di-choi across login -> register -> login
  await page.route('**/api/v1/auth/me', (route) =>
    route.fulfill({
      status: 401,
      json: { ok: false, error: { code: 'UNAUTHENTICATED', message: 'Guest' } },
    }),
  );
  await page.route('**/api/v1/auth/providers', (route) =>
    route.fulfill({ json: { ok: true, data: { google: false } } }),
  );
  await page.route('**/api/v1/auth/register', (route) =>
    route.fulfill({ json: { ok: true, data: { nextStep: 'login' } } }),
  );

  await page.goto('/di-choi');
  await page.getByRole('button', { name: 'Đăng nhập để lưu kèo' }).click();
  await page.getByRole('link', { name: 'Tạo tài khoản' }).first().click();
  await expect(page).toHaveURL(/returnTo=%2Fdi-choi/);
  await page.getByLabel('Email').fill('new@example.test');
  await page.getByRole('textbox', { name: 'Mật khẩu' }).fill('secret123');
  await page.getByRole('button', { name: 'Đăng ký' }).click();
  await expect(page).toHaveURL(/\/dang-nhap\?returnTo=%2Fdi-choi/);

  // 8 & 10. Unavailable draft item + mobile 390px readable text width (>= 250px)
  await page.unroute('**/api/v1/auth/me');
  await page.route('**/api/v1/auth/me', (route) =>
    route.fulfill({
      json: {
        ok: true,
        data: { id: ACC_A, email: 'a@example.test', role: 'traveler' },
      },
    }),
  );
  await page.route(`**/api/v1/discovery/items/${CAT_1}`, (route) =>
    route.fulfill({
      status: 404,
      json: { ok: false, error: { code: 'NOT_FOUND', message: 'Withdrawn' } },
    }),
  );

  // 7. List race: ready (slow) vs draft (fast)
  let releaseReady!: () => void;
  const readyGate = new Promise<void>((r) => {
    releaseReady = r;
  });
  await page.route('**/api/v1/outings?*', async (route) => {
    const url = new URL(route.request().url());
    const st = url.searchParams.get('status');
    if (st === 'ready') {
      await readyGate;
      return route.fulfill({
        json: {
          ok: true,
          data: {
            items: [
              {
                id: OUTING_1,
                title: 'Kèo Ready Cũ',
                proposedTime: null,
                timeZone: 'Asia/Ho_Chi_Minh',
                status: 'ready',
                version: 1,
                items: [],
                createdAt: '2026-11-30T00:00:00+07:00',
                updatedAt: '2026-11-30T00:00:00+07:00',
              },
            ],
            page: 1,
            pageSize: 12,
            total: 1,
            hasNextPage: false,
          },
        },
      });
    }
    return route.fulfill({
      json: {
        ok: true,
        data: {
          items: [],
          page: 1,
          pageSize: 12,
          total: 0,
          hasNextPage: false,
        },
      },
    });
  });

  await page.evaluate((catId) => {
    window.localStorage.setItem(
      'goease_outing_draft_guest_v1',
      JSON.stringify({
        title: 'Nháp có mục rút',
        proposedTime: null,
        items: [
          {
            catalogItemId: catId,
            note: 'Ghi chú riêng giữ lại',
            preview: {
              id: catId,
              kind: 'place',
              title: 'Tên cũ đã rút',
              summary: 'S',
              areaCode: 'can-tho',
              imageUrl: null,
              priceLabel: 'Chưa rõ giá',
              scheduleLabel: 'Chưa rõ giờ',
            },
          },
        ],
        pendingCreate: null,
      }),
    );
  }, CAT_1);

  await page.goto('/di-choi');
  const unavailableBadge = page.getByText('Không còn công khai').first();
  await expect(unavailableBadge).toBeVisible();
  const rowTextBox = await page
    .getByText('Địa điểm hoặc trải nghiệm này hiện không còn công khai')
    .boundingBox();
  expect(rowTextBox?.width ?? 0).toBeGreaterThanOrEqual(250);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);

  await page.getByRole('button', { name: 'Sẵn sàng' }).click();
  await page.getByRole('button', { name: 'Bản nháp' }).click();
  releaseReady();
  await expect(
    page.getByText('Chưa có kèo nào được lưu trong mục này.'),
  ).toBeVisible();
});

test('D & E: quota error preserves newer in-memory editor draft over stale disk draft, and Search clear-filters preserves targetOuting', async ({
  page,
}) => {
  await page.route('**/api/v1/auth/me', (route) =>
    route.fulfill({
      json: {
        ok: true,
        data: { id: ACC_A, email: 'a@example.test', role: 'traveler' },
      },
    }),
  );
  await page.route(`**/api/v1/outings/${OUTING_1}`, (route) =>
    route.fulfill({
      json: {
        ok: true,
        data: {
          id: OUTING_1,
          title: 'Server Title',
          proposedTime: null,
          timeZone: 'Asia/Ho_Chi_Minh',
          status: 'ready',
          version: 1,
          items: [
            {
              catalogItemId: CAT_1,
              note: null,
              position: 1,
              availability: 'available',
              catalog: {
                id: CAT_1,
                kind: 'place',
                title: 'Điểm 1',
                summary: 'S1',
                areaCode: 'can-tho',
                address: null,
                location: null,
                price: {
                  status: 'unknown',
                  min: null,
                  max: null,
                  currency: 'VND',
                  note: null,
                },
                schedule: { status: 'unknown', summary: null, windows: [] },
                images: [],
                eventState: null,
                directionsUrl: null,
              },
            },
          ],
          createdAt: '2026-11-30T00:00:00+07:00',
          updatedAt: '2026-11-30T00:00:00+07:00',
        },
      },
    }),
  );
  await page.route(`**/api/v1/outings/${OUTING_1}/share-links*`, (route) =>
    route.fulfill({
      json: {
        ok: true,
        data: {
          items: [],
          page: 1,
          pageSize: 10,
          total: 0,
          hasNextPage: false,
        },
      },
    }),
  );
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
  await page.route('**/api/v1/discovery/items?*', (route) =>
    route.fulfill({
      json: {
        ok: true,
        data: {
          items: [makeCatalogItem(CAT_2, 'Điểm 2')],
          page: 1,
          pageSize: 12,
          total: 1,
          hasNextPage: false,
          timeZone: 'Asia/Ho_Chi_Minh',
        },
      },
    }),
  );
  await page.route(`**/api/v1/discovery/items/${CAT_2}`, (route) =>
    route.fulfill({
      json: { ok: true, data: makeCatalogItem(CAT_2, 'Điểm 2') },
    }),
  );

  // Seed an OLD persisted editor draft on disk
  await page.goto(`/di-choi/${OUTING_1}`);
  await page.evaluate(
    ({ accId, outId, catId }) => {
      window.localStorage.setItem(
        `goease_outing_editor_${accId}_${outId}_v1`,
        JSON.stringify({
          outingId: outId,
          ownerId: accId,
          baseVersion: 1,
          title: 'TEST old persisted edit',
          proposedTime: null,
          items: [{ catalogItemId: catId, note: null }],
          dirty: true,
        }),
      );
    },
    { accId: ACC_A, outId: OUTING_1, catId: CAT_1 },
  );
  await page.reload();
  await expect(page.getByLabel('Tên kèo *')).toHaveValue(
    'TEST old persisted edit',
  );

  // Inject QuotaExceededError on setItem, then edit title -> navigates to Search -> clear filters -> return
  await page.evaluate(() => {
    Storage.prototype.setItem = () => {
      throw new DOMException('QuotaExceededError', 'QuotaExceededError');
    };
  });
  await page.getByLabel('Tên kèo *').fill('TEST latest unsaved edit');
  await expect(
    page.getByText('Trình duyệt không cho phép lưu bộ nhớ cục bộ'),
  ).toBeVisible();

  await page.getByRole('link', { name: 'Tìm thêm địa điểm' }).click();
  await expect(page).toHaveURL(new RegExp(`targetOuting=${OUTING_1}`));
  await page.getByLabel('Khu vực').selectOption('can-tho');
  await page.getByRole('button', { name: /Xóa bộ lọc/ }).click();
  await expect(page).toHaveURL(new RegExp(`targetOuting=${OUTING_1}`));

  await page.getByRole('link', { name: /Quay lại kèo/ }).click();
  await expect(page.getByLabel('Tên kèo *')).toHaveValue(
    'TEST latest unsaved edit',
  );
});

function createDeferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

function makeLocalDraftItem(
  id: string,
  title: string,
  note: string | null = null,
) {
  return {
    catalogItemId: id,
    note,
    preview: {
      id,
      kind: 'place' as const,
      title,
      summary: `Tóm tắt ${title}`,
      areaCode: 'can-tho',
      imageUrl: null,
      priceLabel: 'Miễn phí',
      scheduleLabel: 'Mở cả ngày',
    },
  };
}

function makeServerOuting(title: string) {
  return {
    id: OUTING_1,
    title,
    proposedTime: null,
    timeZone: 'Asia/Ho_Chi_Minh' as const,
    status: 'ready' as const,
    version: 1,
    createdAt: '2026-11-30T00:00:00+07:00',
    updatedAt: '2026-11-30T00:00:00+07:00',
    items: [
      {
        catalogItemId: CAT_1,
        note: null,
        position: 1,
        availability: 'available' as const,
        catalog: {
          id: CAT_1,
          kind: 'place' as const,
          title: 'Điểm 1',
          summary: 'Tóm tắt 1',
          areaCode: 'can-tho',
          address: null,
          location: null,
          price: {
            status: 'unknown' as const,
            min: null,
            max: null,
            currency: 'VND' as const,
            note: null,
          },
          schedule: { status: 'unknown' as const, summary: null, windows: [] },
          images: [],
          eventState: null,
          directionsUrl: null,
        },
      },
    ],
  };
}

test('P1 auth body race + expected account header + 409 ACCOUNT_CONTEXT_CHANGED', async ({
  page,
}) => {
  let activeAccount = { id: ACC_A, email: 'a@example.test', role: 'traveler' };
  let postCount = 0;
  let lastExpectedHeader: string | null = null;

  await page.addInitScript(() => {
    const origFetch = window.fetch.bind(window);
    let holdNextAuthBody = false;
    let releaseBody: (() => void) | null = null;
    (window as unknown as Record<string, unknown>).__holdNextAuthBody = () => {
      holdNextAuthBody = true;
    };
    (window as unknown as Record<string, unknown>).__releaseAuthBody = () => {
      releaseBody?.();
      releaseBody = null;
    };
    window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
      const res = await origFetch(input, init);
      const url =
        typeof input === 'string'
          ? input
          : input instanceof URL
            ? input.href
            : input.url;
      if (url.includes('/api/v1/auth/me') && holdNextAuthBody) {
        holdNextAuthBody = false;
        const origJson = res.json.bind(res);
        res.json = () =>
          new Promise((resolve) => {
            releaseBody = () => {
              void origJson().then(resolve);
            };
          });
      }
      return res;
    };
  });

  await page.route('**/api/v1/auth/me', (route) =>
    route.fulfill({ json: { ok: true, data: activeAccount } }),
  );
  await page.route('**/api/v1/outings?*', (route) =>
    route.fulfill({
      json: {
        ok: true,
        data: {
          items: [],
          page: 1,
          pageSize: 12,
          total: 0,
          hasNextPage: false,
        },
      },
    }),
  );
  await page.route('**/api/v1/discovery/items/*', (route) =>
    route.fulfill({
      json: { ok: true, data: makeCatalogItem(CAT_1, 'Điểm A') },
    }),
  );
  await page.route('**/api/v1/outings', (route) => {
    if (route.request().method() === 'POST') {
      postCount += 1;
      lastExpectedHeader =
        route.request().headers()['x-goease-expected-account-id'] ?? null;
      return route.fulfill({
        status: 409,
        json: {
          ok: false,
          error: {
            code: 'ACCOUNT_CONTEXT_CHANGED',
            message: 'Tài khoản đã thay đổi',
          },
        },
      });
    }
    return route.continue();
  });

  await page.goto('/di-choi');
  await page.evaluate(
    ([accA, accB, itemA]) => {
      localStorage.setItem(
        `goease_outing_draft_user_${accA}_v1`,
        JSON.stringify({
          title: 'Kèo race A',
          proposedTime: null,
          items: [itemA],
          pendingCreate: null,
        }),
      );
      localStorage.setItem(
        `goease_outing_draft_user_${accB}_v1`,
        JSON.stringify({
          title: 'Nháp B riêng',
          proposedTime: null,
          items: [itemA],
          pendingCreate: null,
        }),
      );
    },
    [ACC_A, ACC_B, makeLocalDraftItem(CAT_1, 'Điểm A')] as const,
  );
  await page.reload();
  await expect(page.getByLabel('Tên kèo *')).toHaveValue('Kèo race A');

  // Hold JSON body of preflight /auth/me (returns ACC_A), then switch activeAccount to ACC_B
  // via visibilitychange, then release ACC_A body -> stale response must NOT restore A or POST.
  await page.evaluate(() => {
    (
      window as unknown as { __holdNextAuthBody: () => void }
    ).__holdNextAuthBody();
  });
  await page.getByRole('button', { name: 'Lưu vào tài khoản' }).click();

  activeAccount = { id: ACC_B, email: 'b@example.test', role: 'traveler' };
  await page.evaluate(() => {
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await expect(page.getByLabel('Tên kèo *')).toHaveValue('Nháp B riêng');

  await page.evaluate(() => {
    (
      window as unknown as { __releaseAuthBody: () => void }
    ).__releaseAuthBody();
  });
  await page.waitForTimeout(100);
  await expect(page.getByLabel('Tên kèo *')).toHaveValue('Nháp B riêng');
  expect(postCount).toBe(0);

  // Now test X-GoEase-Expected-Account-Id + 409 ACCOUNT_CONTEXT_CHANGED when session is A
  activeAccount = { id: ACC_A, email: 'a@example.test', role: 'traveler' };
  await page.evaluate(() => {
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await expect(page.getByLabel('Tên kèo *')).toHaveValue('Kèo race A');

  // Next /auth/me after 409 will return B
  let authCalls = 0;
  await page.unroute('**/api/v1/auth/me');
  await page.route('**/api/v1/auth/me', (route) => {
    authCalls += 1;
    const acc =
      authCalls >= 2
        ? { id: ACC_B, email: 'b@example.test', role: 'traveler' }
        : activeAccount;
    return route.fulfill({ json: { ok: true, data: acc } });
  });

  await page.getByRole('button', { name: 'Lưu vào tài khoản' }).click();
  await expect.poll(() => postCount).toBe(1);
  expect(lastExpectedHeader).toBe(ACC_A);
  await expect(page.getByLabel('Tên kèo *')).toHaveValue('Nháp B riêng');

  const preservedA = await page.evaluate(
    (accA) => localStorage.getItem(`goease_outing_draft_user_${accA}_v1`),
    ACC_A,
  );
  expect(preservedA).toContain('Kèo race A');
  expect(preservedA).toContain('pendingCreate');
});

test('P2 late create result does not navigate or overwrite switched account', async ({
  page,
}) => {
  let activeAccount = { id: ACC_A, email: 'a@example.test', role: 'traveler' };
  let postStarted = false;
  const createGate = createDeferred();

  await page.route('**/api/v1/auth/me', (route) =>
    route.fulfill({ json: { ok: true, data: activeAccount } }),
  );
  await page.route('**/api/v1/outings?*', (route) =>
    route.fulfill({
      json: {
        ok: true,
        data: {
          items: [],
          page: 1,
          pageSize: 12,
          total: 0,
          hasNextPage: false,
        },
      },
    }),
  );
  await page.route('**/api/v1/discovery/items/*', (route) =>
    route.fulfill({
      json: { ok: true, data: makeCatalogItem(CAT_1, 'Điểm A') },
    }),
  );
  await page.route('**/api/v1/outings', async (route) => {
    if (route.request().method() === 'POST') {
      postStarted = true;
      await createGate.promise;
      return route.fulfill({
        status: 201,
        json: {
          ok: true,
          data: {
            replayed: false,
            outing: {
              id: OUTING_1,
              title: 'Kèo A đang lưu',
              proposedTime: null,
              version: 1,
              createdAt: '2026-11-30T00:00:00+07:00',
              updatedAt: '2026-11-30T00:00:00+07:00',
              items: [],
            },
          },
        },
      });
    }
    return route.continue();
  });

  await page.goto('/di-choi');
  await page.evaluate(
    ([accA, accB, itemA]) => {
      localStorage.setItem(
        `goease_outing_draft_user_${accA}_v1`,
        JSON.stringify({
          title: 'Kèo A đang lưu',
          proposedTime: null,
          items: [itemA],
          pendingCreate: null,
        }),
      );
      localStorage.setItem(
        `goease_outing_draft_user_${accB}_v1`,
        JSON.stringify({
          title: 'Kèo B riêng',
          proposedTime: null,
          items: [itemA],
          pendingCreate: null,
        }),
      );
    },
    [ACC_A, ACC_B, makeLocalDraftItem(CAT_1, 'Điểm A')] as const,
  );
  await page.reload();
  await expect(page.getByLabel('Tên kèo *')).toHaveValue('Kèo A đang lưu');

  await page.getByRole('button', { name: 'Lưu vào tài khoản' }).click();
  await expect.poll(() => postStarted).toBe(true);

  activeAccount = { id: ACC_B, email: 'b@example.test', role: 'traveler' };
  await page.evaluate(() => {
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await expect(page.getByLabel('Tên kèo *')).toHaveValue('Kèo B riêng');

  createGate.resolve();
  await page.waitForTimeout(100);
  await expect(page).toHaveURL(/\/di-choi$/);
  await expect(page.getByLabel('Tên kèo *')).toHaveValue('Kèo B riêng');
});

test('P2 share reconcile: unknown_loading locks pagination/refresh and 500 keeps create disabled until reconciled', async ({
  page,
}) => {
  let sharePostCount = 0;
  let reconcileAttempts = 0;
  let reconcileGetStarted = false;
  const reconcileGetGate = createDeferred();
  const expiresAt = new Date(Date.now() + 2 * 86_400_000).toISOString();
  const expiresAtInput = new Date(Date.parse(expiresAt) + 7 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 16);

  await page.route('**/api/v1/auth/me', (route) =>
    route.fulfill({
      json: {
        ok: true,
        data: { id: ACC_A, email: 'a@example.test', role: 'traveler' },
      },
    }),
  );
  await page.route(`**/api/v1/outings/${OUTING_1}`, (route) =>
    route.fulfill({
      json: {
        ok: true,
        data: makeServerOuting('Kèo nhiều link'),
      },
    }),
  );
  await page.route(
    `**/api/v1/outings/${OUTING_1}/share-links*`,
    async (route) => {
      if (route.request().method() === 'POST') {
        sharePostCount += 1;
        return route.abort('failed');
      }
      // Initial GETs may run more than once under StrictMode. Delay only the
      // reconciliation caused by the attempted creation, never an initial GET.
      if (sharePostCount > 0 && ++reconcileAttempts === 1) {
        reconcileGetStarted = true;
        await reconcileGetGate.promise;
        return route.fulfill({
          status: 500,
          json: {
            ok: false,
            error: { code: 'INTERNAL_ERROR', message: 'Network fail' },
          },
        });
      }
      return route.fulfill({
        json: {
          ok: true,
          data: {
            items: [
              {
                id: SHARE_1,
                outingVersion: 1,
                status: 'active',
                expiresAt,
                revokedAt: null,
                createdAt: '2026-11-30T00:00:00+07:00',
              },
            ],
            page: 1,
            pageSize: 10,
            total: 12,
            hasNextPage: true,
          },
        },
      });
    },
  );

  await page.goto(`/di-choi/${OUTING_1}`);
  await page.getByRole('button', { name: 'Chia sẻ kèo' }).click();
  await expect(page.getByRole('button', { name: /Trang sau/ })).toBeEnabled();
  await page.getByLabel(/Chọn thời điểm hết hạn link/).fill(expiresAtInput);
  await page.getByRole('button', { name: 'Tạo link chia sẻ' }).click();

  await expect.poll(() => reconcileGetStarted).toBe(true);
  await expect(page.getByRole('button', { name: /Trang sau/ })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Làm mới' })).toBeDisabled();
  await expect(
    page.getByRole('button', { name: /Đang tạo link|Tạo link chia sẻ/ }),
  ).toBeDisabled();

  // Reconcile GET fails with 500 -> stays unknown_error, create button remains disabled
  reconcileGetGate.resolve();
  await expect(
    page.getByRole('button', { name: 'Kiểm tra lại danh sách' }),
  ).toBeEnabled();
  await expect(
    page.getByRole('button', {
      name: 'Tôi đã kiểm tra, cho phép tạo link mới',
    }),
  ).toHaveCount(0);
  await expect(
    page.getByRole('button', { name: 'Tạo link chia sẻ' }),
  ).toBeDisabled();

  // Clicking "Kiểm tra lại danh sách" succeeds -> moves to unknown_reconciled
  await page.getByRole('button', { name: 'Kiểm tra lại danh sách' }).click();
  await expect(
    page.getByRole('button', {
      name: 'Tôi đã kiểm tra, cho phép tạo link mới',
    }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Tạo link chia sẻ' }),
  ).toBeDisabled();
  expect(sharePostCount).toBe(1);
});

test('P2 catalog 503 stays unverified and retry preserves newer editor changes', async ({
  page,
}) => {
  let retryPhase = false;
  let retryStarted = false;
  const retryGate = createDeferred();

  await page.route('**/api/v1/auth/me', (route) =>
    route.fulfill({
      json: {
        ok: true,
        data: { id: ACC_A, email: 'a@example.test', role: 'traveler' },
      },
    }),
  );
  await page.route(`**/api/v1/outings/${OUTING_1}`, (route) =>
    route.fulfill({
      json: {
        ok: true,
        data: makeServerOuting('Kèo có điểm mới'),
      },
    }),
  );
  await page.route(`**/api/v1/outings/${OUTING_1}/share-links*`, (route) =>
    route.fulfill({
      json: {
        ok: true,
        data: {
          items: [],
          page: 1,
          pageSize: 10,
          total: 0,
          hasNextPage: false,
        },
      },
    }),
  );
  await page.route(`**/api/v1/discovery/items/${CAT_2}`, async (route) => {
    if (!retryPhase) {
      return route.fulfill({
        status: 503,
        json: {
          ok: false,
          error: { code: 'SERVICE_UNAVAILABLE', message: 'Tạm lỗi' },
        },
      });
    }
    retryStarted = true;
    await retryGate.promise;
    return route.fulfill({
      json: { ok: true, data: makeCatalogItem(CAT_2, 'Điểm mới phục hồi') },
    });
  });

  await page.goto(`/di-choi/${OUTING_1}`);
  await page.evaluate(
    ([accA, outingId, cat1, cat2]) => {
      localStorage.setItem(
        `goease_outing_editor_${accA}_${outingId}_v1`,
        JSON.stringify({
          outingId,
          ownerId: accA,
          baseVersion: 1,
          title: 'Kèo có điểm mới',
          proposedTime: null,
          items: [
            { catalogItemId: cat1, note: null },
            { catalogItemId: cat2, note: 'Ghi chú giữ nguyên' },
          ],
          dirty: true,
        }),
      );
    },
    [ACC_A, OUTING_1, CAT_1, CAT_2],
  );
  await page.reload();

  await expect(
    page.getByText('Chưa kiểm tra được (lỗi kết nối)'),
  ).toBeVisible();
  await expect(page.getByText('Không còn công khai')).toHaveCount(0);
  await expect(page.getByLabel(/Ghi chú riêng tư/).nth(1)).toHaveValue(
    'Ghi chú giữ nguyên',
  );

  retryPhase = true;
  await page.getByRole('button', { name: 'Thử kiểm tra lại' }).click();
  await expect.poll(() => retryStarted).toBe(true);

  await page.getByLabel('Tên kèo *').fill('Kèo đã sửa trong lúc retry');
  await page
    .getByLabel(/Ghi chú riêng tư/)
    .nth(1)
    .fill('Ghi chú mới trong lúc retry');
  retryGate.resolve();

  await expect(
    page.getByRole('link', { name: 'Điểm mới phục hồi' }),
  ).toBeVisible();
  await expect(page.getByLabel('Tên kèo *')).toHaveValue(
    'Kèo đã sửa trong lúc retry',
  );
  await expect(page.getByLabel(/Ghi chú riêng tư/).nth(1)).toHaveValue(
    'Ghi chú mới trong lúc retry',
  );
});

test.describe('Outing navigation', () => {
  const outing = makeServerOuting('Kèo cuối tuần');
  const ownerPath = `/di-choi/${OUTING_1}`;

  test.beforeEach(async ({ page }) => {
    await page.route('**/api/v1/auth/me', (route) =>
      route.fulfill({
        json: {
          ok: true,
          data: { id: ACC_A, email: 'a@example.test', role: 'traveler' },
        },
      }),
    );
    await page.route('**/api/v1/outings?*', (route) =>
      route.fulfill({
        json: {
          ok: true,
          data: {
            items: [outing],
            total: 1,
            page: 1,
            pageSize: 12,
            hasNextPage: false,
          },
        },
      }),
    );
    await page.route(`**/api/v1/outings/${OUTING_1}`, (route) =>
      route.fulfill({ json: { ok: true, data: outing } }),
    );
  });

  test('an existing place returns to its outing from both view and editor', async ({
    page,
  }) => {
    await page.route(`**/api/v1/discovery/items/${CAT_1}`, (route) =>
      route.fulfill({
        json: { ok: true, data: makeCatalogItem(CAT_1, 'Điểm 1') },
      }),
    );
    await page.goto(ownerPath);
    await page.getByRole('link', { name: 'Chi tiết →' }).click();
    await page.reload();
    const back = page.getByRole('link', { name: 'Quay lại kèo', exact: true });
    await expect(back).toHaveAttribute('href', ownerPath);
    await expect(
      page.getByRole('button', { name: /Thêm vào kèo/ }),
    ).toHaveCount(0);
    await back.click();
    await page.getByRole('button', { name: 'Chỉnh sửa kèo' }).click();
    await page.getByLabel('Tên kèo *').fill('Tên đang sửa');
    await page.getByRole('link', { name: 'Điểm 1', exact: true }).click();
    await page
      .getByRole('link', { name: 'Quay lại kèo đang sửa', exact: true })
      .click();
    await expect(page.getByLabel('Tên kèo *')).toHaveValue('Tên đang sửa');
    await expect(
      page.getByRole('heading', { name: 'Các điểm trong kèo (1/5)' }),
    ).toBeVisible();
  });

  test('mobile exit confirmation stays in the viewport and handles Escape and browser Back', async ({
    page,
  }) => {
    const routerErrors: string[] = [];
    page.on('console', (message) => {
      if (
        message.type() === 'error' &&
        message.text().includes('blocker state transition')
      ) {
        routerErrors.push(message.text());
      }
    });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/di-choi');
    await page
      .getByRole('link')
      .filter({ has: page.getByRole('heading', { name: outing.title }) })
      .click();
    await page.getByRole('button', { name: 'Chỉnh sửa kèo' }).click();
    await page.getByLabel(/Ghi chú riêng tư/).fill('Chưa lưu');
    await page
      .getByRole('button', { name: 'Xóa kèo', exact: true })
      .scrollIntoViewIfNeeded();
    await page
      .getByRole('navigation')
      .getByRole('link', { name: 'Đi chơi' })
      .click();
    const dialog = page.getByRole('alertdialog');
    const stay = dialog.getByRole('button', { name: 'Ở lại chỉnh sửa' });
    const leave = dialog.getByRole('button', { name: 'Bỏ thay đổi và rời đi' });
    await expect(dialog).toBeInViewport({ ratio: 1 });
    await expect(stay).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(leave).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(page.getByLabel(/Ghi chú riêng tư/)).toHaveValue('Chưa lưu');
    await page.evaluate(() => history.back());
    await expect(dialog).toBeInViewport({ ratio: 1 });
    await leave.click();
    await expect(page).toHaveURL(/\/di-choi$/);
    await page
      .getByRole('link')
      .filter({ has: page.getByRole('heading', { name: outing.title }) })
      .click();
    await page.getByRole('button', { name: 'Chỉnh sửa kèo' }).click();
    await expect(page.getByLabel(/Ghi chú riêng tư/)).toHaveValue('');
    await page.getByLabel(/Ghi chú riêng tư/).fill('Rời bằng tab');
    await page
      .getByRole('navigation')
      .getByRole('link', { name: 'Đi chơi' })
      .click();
    await leave.click();
    await expect(page).toHaveURL(/\/di-choi$/);
    await expect(
      page.getByRole('heading', { name: outing.title }),
    ).toBeVisible();
    expect(routerErrors).toEqual([]);
  });

  test('a successful background save leaves the traveler on their chosen tab', async ({
    page,
  }) => {
    const started = createDeferred();
    const release = createDeferred();
    let creates = 0;
    await page.route('**/api/v1/outings', async (route) => {
      creates++;
      started.resolve();
      await release.promise;
      await route.fulfill({
        status: 201,
        json: {
          ok: true,
          data: {
            replayed: false,
            outing: {
              ...outing,
              title: 'Nháp mới',
              status: 'draft',
              items: [],
            },
          },
        },
      });
    });

    await page.goto('/di-choi');
    await page.getByRole('button', { name: 'Tạo nháp mới' }).click();
    await page.getByLabel('Tên kèo *').fill('Nháp mới');
    await page.getByRole('button', { name: 'Lưu vào tài khoản' }).click();
    await started.promise;
    await page
      .getByRole('navigation')
      .getByRole('link', { name: 'Khám phá' })
      .click();
    await expect(page).toHaveURL(/\/$/);
    release.resolve();
    await expect
      .poll(() =>
        page.evaluate((id) => {
          const stored = localStorage.getItem(
            `goease_outing_draft_user_${id}_v1`,
          );
          return stored && JSON.parse(stored).title;
        }, ACC_A),
      )
      .toBe('Kèo đi chơi mới');
    await expect(page).toHaveURL(/\/$/);
    expect(creates).toBe(1);
  });
});
