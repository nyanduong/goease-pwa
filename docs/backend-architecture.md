# Backend architecture

Express, TypeScript và PostgreSQL triển khai theo Modular Monolith, tổ chức module theo feature. App ghép các module thông qua entry point công khai.

## Audit trước refactor

| File cũ | Trách nhiệm và vấn đề |
| --- | --- |
| app.ts | Ghép middleware, health và xử lý lỗi. Error handler dùng chung được tách ra shared. |
| index.ts | Khởi động HTTP, xử lý tín hiệu và đóng pool. Tiếp tục làm composition root. |
| config.ts | Đọc/kiểm tra cấu hình server. Chuyển vào config/server.config.ts. |
| database.ts, logger.ts | Pool và structured logging. Chuyển vào infrastructure. |
| migrate.ts | Runner transaction, advisory lock, checksum và CLI. Chuyển vào infrastructure, chỉnh đường dẫn migrations cho cả source và dist. |
| identity/router.ts | Gộp HTTP, validation, quyết định nghiệp vụ, SQL, transaction, SMTP và cookie. Tách thành các lớp trong modules/identity. |
| identity/config.ts | Guard chế độ bỏ OTP local. Chuyển vào config. |
| identity/crypto.ts | Scrypt, digest và so sánh hash. Giữ trong Identity. |
| identity/bootstrap.ts | CLI cấp quyền local có transaction và audit. Giữ trong Identity vì thao tác đặc thù module. |

## Cây thư mục

Trước refactor

```text
src/
  app.ts
  index.ts
  config.ts
  database.ts
  logger.ts
  migrate.ts
  identity/
    router.ts
    config.ts
    crypto.ts
    bootstrap.ts
```

Sau refactor

```text
src/
  app.ts
  index.ts
  config/
    server.config.ts
    identity.config.ts
  infrastructure/
    database.ts
    logger.ts
    migrate.ts
  shared/
    http-error.ts
  modules/identity/
    index.ts
    identity.routes.ts
    identity.controller.ts
    identity.service.ts
    identity.repository.ts
    identity.validation.ts
    identity.types.ts
    identity.crypto.ts
    identity.bootstrap.ts
```

## Ranh giới

Routes khai báo URL và thứ tự middleware. Controller chuyển request, cookie, status và envelope HTTP, thực thi middleware xác thực/phân quyền và Origin. Service xử lý use case, validation đầu vào, chính sách xác minh, giới hạn thử, password/session và điều phối transaction. Repository giữ câu SQL cùng tham số và kết nối transaction. Types mô tả kết quả và lỗi Identity. Validation giữ schema Zod hiện hành.

App chỉ import Identity qua modules/identity/index.ts. Module tương lai phải đi qua entry point công khai của module sở hữu, tránh import repository/controller nội bộ hoặc truy vấn bảng của module khác. Shared giữ phần HTTP dùng chung. Infrastructure giữ pool, logging và migration runner. Module có thể phụ thuộc infrastructure, còn infrastructure độc lập với module.

Các lệnh npm hiện có vẫn là dev:api, db:migrate và admin:bootstrap. Migration SQL nằm ở server/migrations. Tests chỉ thay đường dẫn import khi di chuyển file.

## Kiểm tra và giới hạn

Kiểm tra bằng test suite hiện có với GOEASE_TEST_DATABASE_URL trỏ goease_identity_test và SMTP Mailpit local. Bao gồm health, toàn bộ Identity API, cookie/session, OTP sai/hết hạn/đã dùng, chống tự cấp role, rate limit, Origin và bật/tắt bỏ OTP local.

SMTP vẫn được gọi trong transaction đăng ký như baseline. Bootstrap là CLI đặc thù có SQL nội bộ, chưa có consumer thứ hai cần dùng lại. Driver pg vẫn cảnh báo pgpass deprecated cho bản 9. Chính sách SMTP production, retention và các phần M0.05B tiếp tục chờ task riêng.

Kết quả kiểm tra refactor: typecheck, lint, production build đạt; 9/9 backend tests và 3/3 Playwright tests đạt. Migration runner chạy lại thành công trên database test ở cả đường dẫn source và dist; không đổi SQL migration hoặc schema.

M0.05B bổ sung customer.service/validation và google.provider trong module Identity; routes/controller/repository hiện có tiếp tục sở hữu HTTP và SQL. Google config nằm trong config/google.config.ts. Không thêm module nghiệp vụ khác.

## M1 Discovery

`modules/discovery/index.ts` export route factory cho composition root. Routes tách public/admin, controller xử lý HTTP/Origin/errors, service điều phối use cases và transaction, repository sở hữu SQL/PostGIS, rules giữ điều kiện bằng chứng và khung thời gian. Seed CLI có consumer thật, dùng cùng repository và kiểm tra bằng chứng. Validation/DTO công khai nằm ở `packages/contracts/src/discovery.ts`.

Identity chỉ mở thêm `identityAccess` ở public index để tái sử dụng session/role/error middleware hiện có; Discovery không import implementation riêng hoặc truy vấn bảng Identity. Audit Catalog có actor FK tới account nhưng ghi vào bảng của chính module. Infrastructure không phụ thuộc module. [Schema, contracts và verification M1](discovery-m1.md).
