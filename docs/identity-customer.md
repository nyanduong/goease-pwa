# M0.05B — Identity & Customer Account

Chủ dự án nghiệm thu phần local M0.05B trên `nyan` ngày 30/11/2026 sau khi sửa lỗi phản hồi rỗng và đổi mật khẩu tối thiểu thành 6 ký tự. Google provider runtime và Q10 vẫn PENDING như ghi dưới đây.

Bước tiếp theo của M0.05B trên `nyan` cập nhật giao diện đăng nhập, khôi phục mật khẩu và hồ sơ. Mã frontend Identity được chia thành `pages/`, `components/`, `api/`, `hooks/` và `utils/`. Quy ước cho feature mới nằm trong [AGENTS.md](../AGENTS.md#frontend-feature-structure).

## Local

```powershell
$env:GOEASE_DATABASE_URL = 'postgresql://nyan@localhost:5432/goease'
npm run db:migrate
npm run dev
```

Web http://localhost:5181, API http://localhost:3000. Có thể chạy riêng `npm run dev:web` và `npm run dev:api`. Mailpit thật ở http://127.0.0.1:8025, SMTP 1025; lệnh khởi động nằm trong [Identity Core](identity-core.md). Không gửi ra Internet. Recovery luôn cần Mailpit, kể cả chế độ bỏ OTP đăng ký local.

1. Đăng nhập → Tôi: lưu tên và sở thích; refresh để kiểm tra persistence. Có thể để trống/xóa cả hai.
2. Đăng xuất → Đăng nhập → Quên mật khẩu. Nhập email, mở Mailpit lấy mã rồi nhập mật khẩu mới. Thử mã sai, gửi lại mã, mã cũ, mã hết hạn (10 phút).
3. Đăng nhập bằng mật khẩu mới; phiên cũ trên trình duyệt khác bị từ chối.
4. Tôi → Đổi mật khẩu: nhập mật khẩu hiện tại và mới; tất cả phiên bị thu hồi, đăng nhập lại.
5. Guest tiếp tục khám phá; Traveler vẫn không vào Admin. Kiểm tra desktop/mobile.

## Database và API

`002_customer_account.sql` chỉ ALTER `user_account` (display_name, discovery_preferences, google_sub UNIQUE) và `email_challenge` (purpose CHECK + index). Không tạo bảng domain mới; tài khoản cũ được bảo toàn. Mapping chi tiết ở [ERD](database/ERD.md#ánh-xạ-triển-khai-m005b).

Các endpoint mới dưới `/api/v1/auth`, dùng envelope `{ok:true,data}` hoặc lỗi chuẩn:

| Method/path | Request và kết quả |
| --- | --- |
| POST /recovery | `{email}` → 202, `{challengeId,message}` chung cho email có/không tồn tại; gửi lại qua cùng endpoint |
| POST /recovery/reset | `{challengeId,code,password}` → xác minh và reset nguyên tử, thu hồi phiên/challenges |
| GET /profile | Session bắt buộc; trả id/email/role/display_name/discovery_preferences của chính mình |
| POST /profile | `{displayName,discoveryPreferences}`; strict validation, không nhận userId/role |
| POST /password | `{currentPassword,password}`; session bắt buộc, đổi mật khẩu rồi thu hồi tất cả phiên |
| GET /providers | `{google:boolean}`; không trả credentials |
| GET /google/start | Redirect tới Google; state, nonce, PKCE và browser-bound HttpOnly cookie |
| GET /google/callback | Xác minh token, tạo session và về `/toi`; lỗi về `/dang-nhap?google=failed` |

Recovery: scrypt OTP/password, hạn 10 phút, tối đa 5 lần thử, khóa account/challenge; reset đồng thời chỉ một yêu cầu thành công. Audit không chứa bí mật. Login khóa lại account trước tạo session để chặn race với đổi/reset mật khẩu. Rate-limit PostgreSQL theo IP và email/challenge/session; Google start theo IP, không dùng bucket rỗng chung.

Màn hình mới `/quen-mat-khau`; `/toi` bổ sung hồ sơ/sở thích/đổi mật khẩu và trạng thái quyền riêng tư. Giữ layout/logo/tokens E2. Consent/xuất/xóa chưa có nút thực thi vì Q10 chưa duyệt.

## Google: cấu hình và PENDING

Tạo OAuth client loại **Web application** trong Google Cloud Console, cấu hình consent screen/test users. Authorized redirect URI chính xác: `http://localhost:5181/api/v1/auth/google/callback`. Đặt ba biến trong `server/.env` rồi restart API:

```dotenv
GOEASE_GOOGLE_CLIENT_ID=your-client-id.apps.googleusercontent.com
GOEASE_GOOGLE_CLIENT_SECRET=your-client-secret
GOEASE_GOOGLE_REDIRECT_URI=http://localhost:5181/api/v1/auth/google/callback
```

Thiếu/sai cấu trúc cấu hình thì ẩn nút. Hiệu lực credentials chỉ xác nhận được khi chạy với Google. Không log/commit secret. Production yêu cầu HTTPS. `jose@6.2.18` là dependency mới để xác minh chữ ký RS256 qua Google JWKS, issuer/audience/expiry/nonce/verified email; không tự viết bộ kiểm tra JWT. Tham khảo [Google OIDC](https://developers.google.com/identity/openid-connect/openid-connect) và [jose](https://github.com/panva/jose).

Định danh bằng `sub` duy nhất. Không tự ghép tài khoản password theo email dù đã verified. Trường hợp trùng email dùng login/password recovery. Account Google mới là Traveler; không lưu access/refresh token. State một lần trong bộ nhớ, hết hạn 10 phút; restart API phải bắt đầu lại login. Đây là một API instance local, chưa triển khai multi-instance handshakes.

Chưa có credentials trong môi trường local: **Google provider runtime verification PENDING**. Tests chữ ký/claims dùng khóa test riêng, không thay thế nghiệm thu Google thật.

## Kiểm thử và trạng thái PRD

```powershell
$env:GOEASE_TEST_DATABASE_URL = 'postgresql://nyan@localhost:5432/goease_identity_test'
npm test
npm run test:e2e:identity
npm run test:e2e
npm run typecheck
npm run lint
npm run build
```

Database test phải local và tên kết thúc `_test`; từng suite có schema riêng, dọn đúng schema sau kiểm thử. Không dùng goease. Mailpit cần đang chạy. Nếu process bị kill cưỡng bức, schema test có thể còn để dọn sau. Backend tests thiếu URL test sẽ skip integration, không được coi là đạt nghiệm thu dữ liệu.

| ID | Trạng thái |
| --- | --- |
| IDN-01 | Đã triển khai recovery cùng regression đăng ký/OTP/login/session/logout; SMTP production chưa cấu hình |
| IDN-02 | Đã triển khai flow/config/security; runtime Google thật PENDING credentials |
| IDN-03 | Không ép GPS/push; consent/retention/xuất/xóa PENDING Q10 theo xác nhận chủ dự án |
| IDN-04 | Guest/Traveler/local_admin và ownership hồ sơ đã kiểm tra; staff/merchant/location/voucher thuộc module tương ứng, chưa triển khai |
| IDN-05 | Sở thích tùy chọn, bỏ qua/chỉnh sửa/xóa được, không suy diễn dữ liệu nhạy cảm |

SMTP trong transaction và cảnh báo pgpass deprecated giữ từ baseline. Chính sách lưu giữ audit/thư test và provider email production cần chốt trước release.

### Kết quả thực chạy (29/11/2026)

- Typecheck, lint, production build và git diff --check đạt.
- Backend 13/13 tests, không skip: M0.05A regression, recovery, giới hạn thử, resend/expiry/replay, reset đồng thời, ownership, đổi mật khẩu/thu hồi phiên, SMTP failure, Google JWT/config và persistence, migration nâng cấp có dữ liệu cũ.
- Playwright Identity 2/2 (1280px, 390px), PostgreSQL + SMTP thật; shell regression 3/3. Ảnh `test-results/identity/account-1280.png` và `account-390.png` (ignored).
- Migration 002 áp dụng trên goease; truy vấn trước/sau đều 0 tài khoản. Không reset/xóa database. Việc bảo toàn tài khoản có sẵn được kiểm thử riêng trong schema test với dữ liệu 001.
- Local health/db trả ready; providers trả google=false. Google thật chưa chạy, không coi test khóa JWT cục bộ là nghiệm thu provider.

Nghiệm thu 30/11: chủ dự án đổi mật khẩu tối thiểu thành 6 ký tự (tối đa 128). Backend 13/13 tests đạt với password 6 ký tự; UI xử lý phản hồi rỗng bằng thông báo thử lại. Dev API dùng tsx watch loại trừ node_modules/migrations để tránh restart do các tệp ngoài source. Typecheck/lint/build đạt.
