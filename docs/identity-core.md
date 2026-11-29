# M0.05A · Identity & Access Core

Database Foundation nằm trong checkpoint `a11ae28`. Chủ dự án đã nghiệm thu Identity trên nhánh `nyan`, checkpoint `e377f17`.

Chủ dự án chọn tạm bỏ OTP để test localhost. API tự đọc server/.env nếu có, ưu tiên biến môi trường đã đặt trong shell. File local hiện có GOEASE_LOCAL_SKIP_EMAIL_VERIFICATION=true và URL database local. Chạy npm run dev rồi đăng ký và đăng nhập trực tiếp. SMTP được bỏ qua trong nhánh đăng ký local.

Để bật xác minh lại, đặt GOEASE_LOCAL_SKIP_EMAIL_VERIFICATION=false trong server/.env rồi khởi động lại API và Mailpit. Đăng ký lại bằng email và mật khẩu cũ để nhận OTP cho tài khoản còn chờ. Chế độ local vẫn lưu verified_at rỗng, nên tài khoản và các phiên chưa xác minh sẽ bị từ chối khi tắt cờ. Bootstrap Admin tiếp tục yêu cầu tài khoản đã xác minh.

## Chạy local

Mailpit v1.34.0 đã cài ngoài repository tại `%LOCALAPPDATA%\GoEase\mailpit\mailpit.exe`. Hộp thư chỉ nhận email thử nghiệm local. Mở một PowerShell riêng và chạy

```powershell
& "$env:LOCALAPPDATA\GoEase\mailpit\mailpit.exe" --listen 127.0.0.1:8025 --smtp 127.0.0.1:1025
```

Nếu Mailpit đang chạy, mở hộp thư tại http://127.0.0.1:8025. Một PowerShell khác ở root project chạy

```powershell
$env:GOEASE_DATABASE_URL = 'postgresql://nyan@localhost:5432/goease'
npm run db:migrate
npm run dev
```

Web ở http://localhost:5181. Mở **Tôi → Tạo tài khoản**, nhập email và mật khẩu, mở Mailpit lấy mã sáu chữ số, xác minh rồi đăng nhập. Refresh giữ phiên hợp lệ. Đăng xuất thu hồi phiên trên server.

Bootstrap Admin local dùng một Traveler đã đăng ký và xác minh. Chạy từ terminal có quyền truy cập database

```powershell
$env:GOEASE_ADMIN_EMAIL = 'email-da-xac-minh@example.test'
npm run admin:bootstrap
```

Mở lại Tôi và đi đến khu vực Admin. Role `local_admin` chỉ cho phép endpoint kiểm chứng quyền của task này. Các vai trò vận hành Content/Commerce/Finance và Partner cần thiết kế scope theo nghiệp vụ sau.

## Bảng và migration

`001_identity.sql` được áp dụng cho database `goease`. Runner dùng transaction, advisory lock và checksum để tránh áp dụng trùng hoặc sửa ngầm migration đã chạy.

| Bảng | Mục đích và ràng buộc |
| --- | --- |
| user_account | UUID, email chuẩn hóa UNIQUE, hash mật khẩu, thời điểm xác minh, role CHECK Traveler/local_admin. |
| email_challenge | UUID, FK tài khoản, hash OTP, hạn dùng, số lần thử CHECK 0–5, thời điểm sử dụng. |
| user_session | Hash token làm PK, FK tài khoản, hạn dùng và thu hồi. |
| audit_record | Identity PK, FK tài khoản tùy chọn, hành động và thời gian. |
| auth_rate_limit | Hash phạm vi giới hạn làm PK, bộ đếm nguyên tử và hạn cửa sổ. Đây là dữ liệu kỹ thuật chống thử liên tục. |
| schema_migration | Version PK, checksum và thời điểm áp dụng. |

Các FK thường tra cứu có index. Public registration luôn tạo Traveler và từ chối trường role. ConsentRecord chờ chính sách và nghiệp vụ consent được xác nhận ở M0.05B.

## API

| Endpoint | Hành vi |
| --- | --- |
| POST /api/v1/auth/register | Email/password, trả 202 cùng thông điệp chung và challengeId. Email trùng có cùng envelope. Đăng ký chờ xác minh được gửi lại mã khi mật khẩu cũ đúng. |
| POST /api/v1/auth/verify | challengeId/code, tiêu thụ một lần. |
| POST /api/v1/auth/login | Cookie HttpOnly, SameSite=Lax, Secure khi NODE_ENV=production. |
| POST /api/v1/auth/logout | Thu hồi phiên và xóa cookie. |
| GET /api/v1/auth/me | Tài khoản của session còn hiệu lực. |
| GET /api/v1/auth/admin | Kiểm tra authentication và local_admin. |
| GET /api/v1/health | Liveness công khai. |
| GET /api/v1/health/db | Probe truy vấn PostgreSQL của Database Foundation. |

POST yêu cầu JSON và Origin trùng GOEASE_WEB_ORIGIN, mặc định http://localhost:5181. Server giới hạn thử theo IP và email/challenge qua PostgreSQL, trả 429 và Retry-After. Password dùng scrypt N=32768, r=8, p=3 với salt ngẫu nhiên. OTP cũng dùng scrypt. Session dùng 32 byte ngẫu nhiên và chỉ lưu SHA-256. Mailpit giữ nội dung thư để nghiệm thu, nên OTP xuất hiện trong hộp thư thử nghiệm.

Thông số triển khai local do developer chọn để nghiệm thu gồm mật khẩu 6–128 ký tự, OTP 10 phút và tối đa 5 lần thử, session 8 giờ, cửa sổ rate limit 15 phút. Policy sản phẩm có thể chốt lại trước release. SMTP hiện cấu hình riêng cho Mailpit local.

## Module

```text
server/migrations/001_identity.sql
server/src/infrastructure/migrate.ts
server/src/modules/identity/
  index.ts
  routes/identity.routes.ts
  controllers/identity.controller.ts
  services/identity.service.ts
  services/admin-bootstrap.service.ts
  repositories/identity.repository.ts
  validations/identity.validation.ts
  types/identity.types.ts
  security/identity.crypto.ts
  identity.bootstrap.ts
server/test/modules/identity/identity.test.ts
client/src/features/identity/pages/account-page.tsx
```

Cây trên liệt kê phần Identity Core; [backend architecture](backend-architecture.md) ghi đầy đủ Customer Account, Google và cấu trúc test hiện tại. Bootstrap CLI giữ cấu hình/pool, service điều phối transaction và repository sở hữu SQL cấp quyền cùng audit.

Giao diện dùng layout Traveler, logo G và tokens E2 hiện có. Routes gồm /toi, /dang-nhap, /dang-ky, /xac-minh và /admin.

## Kiểm thử

```powershell
$env:GOEASE_TEST_DATABASE_URL = 'postgresql://nyan@localhost:5432/goease_identity_test'
npm test
npm run typecheck
npm run lint
npm run build
npm run test:e2e
```

Integration test chỉ chấp nhận database có hậu tố `_test`, dùng địa chỉ email ngẫu nhiên và gửi SMTP thật vào Mailpit. Test kiểm tra duplicate, OTP sai/đã dùng/hết hạn, login sai/đúng, session expiry/revocation/logout, Traveler bị chặn Admin, Origin sai, rate limit và dữ liệu hash. Test bỏ qua integration khi chưa đặt URL test. Database test được tạo riêng. Từ M0.05B, mỗi suite dùng schema ngẫu nhiên và dọn schema đó sau kiểm thử để không tích lũy rate limit.

Kiểm tra trình duyệt trên database test đã đi qua đăng ký, xác minh mã lấy từ Mailpit, đăng nhập, reload, logout, trang Admin bị từ chối và kích thước 320/390/768/1440. Ảnh nằm trong test-results/identity-desktop.png và identity-mobile.png.

## Phạm vi PRD và M0.05B

IDN-01 đã có đăng ký, OTP, login, logout và expiration. Khôi phục mật khẩu đầy đủ còn ở M0.05B. IDN-04 đã có Guest/Traveler/local_admin và middleware bảo vệ endpoint, quyền Partner theo venue sẽ theo task Partner.

M0.05B tiếp tục IDN-02 Google OAuth, IDN-03 consent theo phiên bản chính sách, retention/xóa/xuất dữ liệu và IDN-05 sở thích tùy chọn. Q10 và chính sách consent còn cần chủ dự án chốt. Luồng quay về đúng hành động ban đầu của UX-F02 cần nối vào các nghiệp vụ lưu/claim khi các module tương ứng triển khai. SMTP production và chính sách retention audit/thư local cần chốt trước vận hành thật.

M0.05B đã bổ sung recovery và customer account; xem [trạng thái hiện tại và nghiệm thu](identity-customer.md). Các ghi chú M0.05B ở trên mô tả phạm vi còn thiếu tại checkpoint M0.05A.
