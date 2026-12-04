# GoEase

**Nền tảng khám phá, trải nghiệm và nhận quyền lợi khi du lịch miền Tây.** GoEase bắt đầu từ Cần Thơ và ưu tiên người địa phương. [Nguồn đã duyệt](docs/README.md) · [Quy tắc repository](AGENTS.md)

## Stack Clean Rebuild

GoEase dùng React + Vite + TypeScript + Tailwind CSS ở frontend và Express + TypeScript ở backend theo kiến trúc Modular Monolith. PostgreSQL là cơ sở dữ liệu chính, PostGIS phục vụ nghiệp vụ địa lý và JSONB dùng cho dữ liệu linh hoạt khi phù hợp. DBeaver là công cụ quản trị cơ sở dữ liệu. Dùng npm cho workspace, localhost cho môi trường local và nhánh `nyan` để phát triển. [Quyết định kiến trúc](docs/DECISIONS.md#postgresql-cho-goease-clean-rebuild)

## Quy trình nhánh

- Duy trì ba nhánh trong đợt rebuild. Phát triển phiên bản mới trên `nyan`, giữ `develop` làm baseline và giữ `main` đến giai đoạn release.
- Sau khi chủ dự án nghiệm thu từng task, kiểm tra diff, chạy kiểm tra local phù hợp, commit đúng phạm vi, push lên `origin/nyan` và cập nhật tiến độ.
- Chỉ mở PR từ `nyan` vào `develop` sau khi chủ dự án nghiệm thu toàn bộ phiên bản mới. Quy trình từng task không có feature branch, PR hoặc merge vào `develop`. Không push lên `main`, force-push hoặc viết lại lịch sử Git.

## Chạy local

Dùng Node.js theo [`.node-version`](.node-version), npm `11.12.1` và một `package-lock.json` ở root. Chạy từ thư mục gốc.

```powershell
npm ci
npm run dev
```

Để chạy riêng từng tiến trình từ root, dùng lệnh tương ứng.

```powershell
npm run dev:web  # Frontend tại localhost:5181
npm run dev:api  # Express tại localhost:3000
```

Web cần API đang chạy ở cổng cấu hình để kiểm tra health.

Mở [GoEase](http://localhost:5181/), [API health](http://localhost:3000/api/v1/health) hoặc [health qua Vite](http://localhost:5181/api/v1/health). Vite chuyển tiếp `/api/` tới Express. Cổng mặc định của web và API lần lượt là `5181` và `3000`. Khi cần đổi cổng, đặt `GOEASE_WEB_PORT` hoặc `GOEASE_API_PORT` trong shell trước khi chạy. [Mẫu web](client/.env.example) · [Mẫu API](server/.env.example)

### Database Foundation

Chạy PostgreSQL local và dùng một database riêng tên `goease`. Thay `goease_local` bằng role PostgreSQL của bạn. Driver `pg` 8.x đọc được tệp mật khẩu PostgreSQL local khi URL bỏ phần mật khẩu. Driver đã đánh dấu cách đọc tệp này là deprecated cho bản 9.

```powershell
$env:GOEASE_DATABASE_URL = 'postgresql://goease_local@localhost:5432/goease'
npm run dev:api
```

Dùng cùng biến môi trường với `npm run dev` khi cần chạy cả web và API. Nếu truyền mật khẩu trong URL, mã hóa URL các ký tự đặc biệt và giữ thông tin xác thực trong môi trường local.

| Kiểm tra | Kết quả |
| --- | --- |
| [Liveness](http://localhost:3000/api/v1/health) | HTTP 200 khi Express phản hồi, độc lập với database. |
| [Database readiness](http://localhost:3000/api/v1/health/db) | HTTP 200 với `data.status = ready` khi PostgreSQL chạy thành công `SELECT 1`. |
| Readiness thiếu URL | HTTP 503 với `DATABASE_NOT_CONFIGURED`. |
| Readiness kết nối hoặc truy vấn lỗi | HTTP 503 với `DATABASE_UNAVAILABLE`. |

Readiness hiện xác nhận đường kết nối và truy vấn PostgreSQL. Kiểm tra schema nghiệp vụ và PostGIS thuộc các giai đoạn dùng đến chúng.

## Kiểm tra và build

Identity M0.05A đã có đăng ký, xác minh OTP qua Mailpit, login/logout và kiểm chứng quyền Admin local. Xem [hướng dẫn chạy và nghiệm thu Identity](docs/identity-core.md).

Để test local bằng đăng ký rồi đăng nhập ngay, đặt `GOEASE_LOCAL_SKIP_EMAIL_VERIFICATION=true` trong `server/.env`. API đọc file này khi chạy qua npm. Đặt lại `false` và khởi động lại API để yêu cầu OTP. Chế độ bỏ OTP chỉ áp dụng với database và web origin local trong development/test.

```powershell
npm run typecheck
npm run lint
npm test
npm run test:e2e
npm run build
```

`npm test` chạy các kiểm tra Express trên cổng loopback tạm thời. Playwright dùng Microsoft Edge và tự khởi động cả hai workspace ở cổng web `5191` và API `3011`. Build xuất `dist/` cho contracts, API và frontend. Chạy API đã build bằng `npm run start --workspace @goease/server`.

M0.05B bổ sung khôi phục mật khẩu, hồ sơ/sở thích và đổi mật khẩu. Google cần credentials; consent và xuất/xóa dữ liệu chờ Q10. Xem [hướng dẫn Customer Account](docs/identity-customer.md).

M1 đã bổ sung backend Discovery và Admin Catalog, migration PostgreSQL/PostGIS và seed Cần Thơ có nguồn. Sau khi database đã có PostGIS trong schema public, chạy migration và `npm run db:seed:discovery`. Xem [API, setup và verification M1](docs/discovery-m1.md). Frontend M1 có trang Khám phá, tìm kiếm/bộ lọc/bản đồ, chi tiết nội dung và Admin Catalog tại `/admin`.

M1 đã đóng phạm vi chức năng tại `f5300d1`; phần thẩm mỹ Admin được hoãn. M2.01 bổ sung kèo ngắn: lưu theo tài khoản, 0–5 lựa chọn ở nháp/1–5 khi hoàn chỉnh, version conflict và link public read-only có expiry/revoke. Chạy migration 004 trước khi dùng; không có seed Outings. [API và verification M2.01](docs/outings-m2-01.md) · [Bàn giao frontend Antigravity](docs/outings-antigravity-handoff.md). Backend bảo vệ ngữ cảnh tài khoản tại `aa97732`. Frontend desktop-first đã được push theo từng phase lên `origin/nyan` ngày 01/12/2026. Chủ dự án đang nghiệm thu giao diện.

Backend **Rủ bạn đi chơi** dùng migration `005_outing_invitations.sql` và `GOEASE_INVITATION_KEY` riêng của server. Lời mời live có hạn mặc định 7 ngày và đọc bản kèo công khai mới nhất mỗi lần mở. Các link snapshot đã gửi vẫn dùng được theo quyền và hạn cũ. [Cấu hình và contract lời mời](docs/outings-m2-01.md#rủ-bạn-đi-chơi)

**M2.02 · Lịch trình nhiều ngày** nằm trong **Đi chơi**. Áp dụng migration `006_trips.sql` và giữ `GOEASE_INVITATION_KEY` của máy chủ để dùng lời mời. [Hướng dẫn và API](docs/trips-m2-02.md)

**W3 · Đối tác và ưu đãi** có bản nghiệm thu riêng qua `npm run dev:w3:test` với `GOEASE_TEST_DATABASE_URL` trỏ PostgreSQL local hậu tố `_test`. [Bản thử, tài khoản, API và hướng dẫn nghiệm thu](docs/rewards-w3-test.md).

## Tổ chức mã

| Thư mục                                    | Nội dung                                                                      |
| ------------------------------------------ | ----------------------------------------------------------------------------- |
| [client/](client/)                         | React, Vite, TypeScript, Tailwind và Playwright cho Traveler Foundation       |
| [server/](server/)                         | Express, cấu hình môi trường, health, xử lý lỗi, logging và graceful shutdown |
| [packages/contracts/](packages/contracts/) | DTO và schema runtime cho health và lỗi API                                   |
| [docs/](docs/)                             | Nguồn đã duyệt, decision log và ghi chú kỹ thuật                              |
| [Figma/](Figma/)                           | Brand Foundation E2, logo và thiết kế tham chiếu                              |

Checkpoint `1f33cfcc01d12c87883b5df3d87df79737b919c3` lưu cây mã ngay trước cleanup, gồm cả giao diện Foundation đã nghiệm thu và mã legacy để truy xuất qua Git. [Ghi chú Traveler Foundation](docs/frontend-foundation.md)
