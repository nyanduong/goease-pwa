# Backend architecture

GoEase dùng Express, TypeScript và PostgreSQL theo **Modular Monolith + Layered Architecture**, tổ chức module-first với các subpackage theo trách nhiệm. Quy tắc bắt buộc cho mọi thay đổi và module mới nằm trong [AGENTS.md](../AGENTS.md#backend-architecture--engineering-rules). Tài liệu này mô tả implementation hiện tại; không thay đổi business scope, API hoặc schema.

## Audit và chuẩn hóa cấu trúc

| Trước task chuẩn hóa | Sau refactor |
| --- | --- |
| Identity và Discovery đã có controller/service/repository nhưng file nằm phẳng tại module root. | File nằm trong subpackage tương ứng; root giữ public index và Identity bootstrap CLI. |
| Routes khởi tạo repository/service; Identity controller nhận repository và tự ghép service/provider. | Module index ghép dependency; routes nhận handlers, controllers nhận services. |
| Google callback điều phối provider và tạo phiên ngay trong controller. | `google.service.ts` điều phối provider và customer service; controller giữ cookie, redirect và HTTP validation. |
| Identity bootstrap chứa SQL và transaction workflow. | Repository giữ SQL promote Traveler, `admin-bootstrap.service.ts` giữ transaction/audit; CLI giữ environment guard, pool và thông báo. |
| Tests và utilities cùng nằm trực tiếp trong `server/test/`. | Tách module tests, infrastructure tests và helpers; script tìm test đệ quy. |
| `tsc` ghi đè file nhưng không xóa output cũ. | Backend build chạy clean bằng Node trước `tsc`; output tiếp tục được gitignore. |
| Module boundaries chủ yếu dựa vào convention. | ESLint kiểm tra import giữa module/layer và ngăn config/infrastructure/shared phụ thuộc module. Review dependency graph vẫn cần thiết để phát hiện cycles. |

Đợt refactor trước M0.05B đã chuyển config, database, logger và migration runner ra khỏi cấu trúc Identity cũ. Task hiện tại tiếp tục chuẩn hóa các module đang có, không thêm module nghiệp vụ mới.

## Cây thư mục hiện tại

```text
server/
  src/
    app.ts
    index.ts
    config/
      server.config.ts
      identity.config.ts
      google.config.ts
    infrastructure/
      database.ts
      logger.ts
      migrate.ts
    shared/errors/
      http-error.ts
    modules/
      identity/
        index.ts
        identity.bootstrap.ts
        controllers/identity.controller.ts
        routes/identity.routes.ts
        services/
          identity.service.ts
          customer.service.ts
          google.service.ts
          admin-bootstrap.service.ts
        repositories/identity.repository.ts
        validations/
          identity.validation.ts
          customer.validation.ts
        providers/google.provider.ts
        security/identity.crypto.ts
        types/identity.types.ts
      discovery/
        index.ts
        controllers/discovery.controller.ts
        routes/discovery.routes.ts
        services/discovery.service.ts
        repositories/discovery.repository.ts
        rules/discovery.rules.ts
        seeds/discovery.seed.ts
      outings/
        index.ts
        controllers/outings.controller.ts
        routes/outings.routes.ts
        services/outings.service.ts
        repositories/outings.repository.ts
        rules/outings.rules.ts
        validations/outings.validation.ts
        security/share-token.security.ts
        types/outings.types.ts
  migrations/
    001_identity.sql
    002_customer_account.sql
    003_discovery.sql
    004_outings.sql
  seed/discovery-can-tho.json
  test/
    modules/
      identity/
        identity.test.ts
        customer.test.ts
        google.test.ts
        local-identity.test.ts
        admin-bootstrap.test.ts
      discovery/discovery.test.ts
      outings/outings.test.ts
    infrastructure/
      foundation.test.ts
      migration.test.ts
      outings-migration.test.ts
    helpers/
      browser-server.ts
      discovery-browser-server.ts
      test-database.ts
  package.json
  tsconfig.json
  tsconfig.tools.json
  .env.example
```

`server/dist/` là output được tạo lại khi build. `server/.env` là cấu hình local, không được commit. Chỉ tạo các subpackage có code thực tế; Discovery dùng các DTO/schema công khai trong `packages/contracts/src/discovery.ts`, không tạo bản sao validation chỉ để đủ thư mục.

## Composition và ranh giới

`app.ts` ghép module qua public index. Identity công khai `identityRouter`/`identityAccess`; Discovery công khai `discoveryRouters`/`discoveryCatalog`; Outings công khai `outingsRouters`. Không export repository hoặc toàn bộ implementation. Dependency là **Discovery → Identity public access**, **Outings → Identity public access + Discovery public catalog facade**; không có chiều ngược lại.

Module index khởi tạo repository, services và controller trước khi ghép routes. Routes chỉ khai báo URL, HTTP method và thứ tự middleware. Controllers chuyển request, status, envelope, cookie và redirect; middleware authentication/authorization/Origin hiện được trả về cùng handlers. Services không phụ thuộc Express, sở hữu use case, validation và transaction orchestration. Repository sở hữu SQL và kết nối transaction. Rules Discovery giữ điều kiện bằng chứng và khung thời gian; Google provider giữ giao tiếp OAuth/JWT và state dùng một lần.

Discovery không import implementation riêng hoặc truy vấn bảng Identity. Audit Catalog có actor FK tới account nhưng được ghi vào bảng của chính Discovery. Admin Catalog thuộc Discovery, bootstrap tài khoản Admin thuộc Identity; không tạo module theo user role.

`config/` chỉ đọc/kiểm tra môi trường. `infrastructure/` giữ pool, structured logging và migration runner độc lập với business modules. Shared error handler nằm tại `shared/errors/http-error.ts`. ESLint áp dụng quy tắc import cho các module được tìm trong `server/src/modules/`; không thay thế review ownership, SQL hoặc circular dependency.

## Build, CLI và database

Các lệnh chạy từ repository root vẫn là `npm run dev:api`, `npm run db:migrate`, `npm run db:seed:discovery` và `npm run admin:bootstrap`. Seed script trỏ tới `server/src/modules/discovery/seeds/discovery.seed.ts`. Browser Identity config trỏ tới `server/test/helpers/browser-server.ts`; đây là thay đổi đường dẫn test runner, không đổi frontend runtime.

Backend build chạy `npm run clean && tsc -p tsconfig.json`. Clean dùng Node `rmSync` trong workspace server để xóa đúng `dist/`, hoạt động cả Windows. Production start vẫn là `npm run start --workspace @goease/server`, chạy `server/dist/index.js`. Compiler options không đổi.

Migration runner giữ đường dẫn `../../migrations/` tính từ file runner ở source hoặc dist. Seed tính đường dẫn `../../../../seed/discovery-can-tho.json` từ subpackage mới ở source hoặc dist. SQL migration, schema và seed data không thay đổi. Bootstrap giữ điều kiện database local và Traveler đã xác minh; service thực hiện promote và audit trong cùng transaction.

Tests dùng `GOEASE_TEST_DATABASE_URL` trỏ database local có hậu tố `_test`. Mỗi suite tạo schema ngẫu nhiên riêng, gồm cả migration ledger và rate-limit counters; cleanup chỉ xóa schema do suite tạo. Mailpit local phục vụ SMTP tests. Thiếu test database sẽ skip integration tests và không đủ điều kiện nghiệm thu persisted behavior.

## Verification và giới hạn

Baseline được ghi ở các task trước: refactor ban đầu có 9/9 backend và 3/3 Playwright tests; [M1 Discovery](discovery-m1.md) ghi 25/25 backend tests, không skip. Các kết quả đó không phải kết quả kiểm chứng cho task chuẩn hóa hiện tại.

**Task chuẩn hóa — 30/11/2026: READY.** Baseline được chạy lại trước khi sửa: **25/25 backend tests PASS, 0 skip**. Sau refactor, kiểm chứng trên Windows với Node.js 24.22.2, PostgreSQL/PostGIS và Mailpit local:

| Lệnh / kiểm tra thực tế | Kết quả |
| --- | --- |
| `npm run typecheck` | PASS cho client, server và contracts; compiler options giữ nguyên. |
| `npm run lint` | PASS. Đã kiểm tra thêm bằng ESLint API: từ chối private imports, chiều layer sai, Express trong service và infrastructure → module; cho phép public index. |
| `npm test` với `GOEASE_TEST_DATABASE_URL` local | **26/26 PASS, 0 skip**. Giữ 25 tests cũ; thêm bootstrap Admin kiểm tra verified Traveler, audit, rollback khi ghi audit lỗi và từ chối cấp lại quyền. |
| `npm run test:e2e:identity` | **3/3 PASS**, hành trình account ở 1280/390 px, PostgreSQL và SMTP thật. |
| `npm run test:e2e` | **3/3 PASS**, shell, keyboard/mobile/deep links và Discovery loading/failure/retry. |
| `npm run build` | PASS; `server/dist` khớp đúng 30 source files, không còn output legacy. `dist` vẫn được gitignore. |
| `npx --yes npm@11.12.1 ci --prefix .local/refactor-fresh-check` rồi `npx --yes npm@11.12.1 run build --prefix .local/refactor-fresh-check` | PASS trên bản sao source hiện tại cùng lockfile, ban đầu không có node_modules, dist hoặc .env. Không phụ thuộc output/cache trong checkout chính. |
| `npm run db:migrate` và `node server/dist/infrastructure/migrate.js` | PASS trong schema test mới; 3 migrations và checksum/applied_at giữ nguyên khi chạy lại. |
| `npm run db:seed:discovery` và `node server/dist/modules/discovery/seeds/discovery.seed.js` | PASS trong schema test: source tạo 10, compiled bỏ qua 10; catalog không đổi khi chạy lại. |
| `npm run admin:bootstrap` và `node server/dist/modules/identity/identity.bootstrap.js` | PASS trên tài khoản fixture riêng: cấp quyền và ghi audit; tài khoản chưa xác minh bị từ chối. |
| `npm run start --workspace @goease/server` với `NODE_ENV=production` | PASS: health/readiness/public catalog HTTP 200; Admin chưa đăng nhập HTTP 401. Chỉ kết nối schema test. |
| TypeScript AST dependency graph, đối chiếu tests và review độc lập | PASS: 30 source files, không thiếu import hoặc cycle, kể cả type-only imports. 9 test/helper files cũ giữ nguyên nội dung ngoài đường dẫn tương đối. |
| `git diff --check` và review phạm vi | PASS; migrations, seed data, contracts, compiler settings, lockfile và frontend runtime không đổi. Client chỉ đổi đường dẫn helper trong Playwright config. |

Các CLI/start smoke checks được điều phối bằng script local ignored `.local/verify-backend-refactor.mts`, truyền URL schema test qua môi trường và dọn đúng schema sau chạy. Không chạy migration/seed/bootstrap trên database ứng dụng. Không thực hiện đăng nhập Google live hoặc production deployment.

Build vẫn cảnh báo frontend chunk 882.96 kB như baseline. Cài sạch từ lockfile hiện hữu báo 9 vulnerabilities mức moderate; task không đổi dependency hoặc chạy audit fix. Các cảnh báo này không phát sinh từ thay đổi cấu trúc. Lượt lint đầu gặp thiếu import `URL` trong cấu hình mới; đã sửa và chạy lại PASS trước bàn giao.

SMTP vẫn được gọi trong transaction đăng ký/recovery như baseline. Google runtime với credentials thật vẫn cần cấu hình và kiểm chứng riêng; tests JWT/config không chứng minh đăng nhập Google live. Driver `pg` 8.x còn cảnh báo pgpass deprecated cho bản 9. Chính sách SMTP production, retention và các mục Q10 tiếp tục theo [decision log](DECISIONS.md) và [Customer Account](identity-customer.md), không được tự chốt trong refactor cấu trúc.

Chủ dự án nghiệm thu và yêu cầu commit/push task chuẩn hóa lên origin/nyan ngày 30/11/2026 qua phản hồi trong chat. Các kết quả verification ở trên là căn cứ bàn giao.

## M2.01 Outings — 30/11/2026

Outings bổ sung 9 source files, đưa tổng backend lên 39; chỉ public `outingsRouters`, không phơi repository. Discovery bổ sung batch public catalog facade có consumer Outings; không thay API Discovery hoặc Identity. Outing use cases sở hữu transaction/row lock/version/audit. Catalog public reads qua facade trước write transaction, không lồng pool acquisition hoặc query bảng module khác; mọi lần đọc kèo/share đối chiếu catalog hiện hành. Share snapshot có allowlist và kiểm tra version để che nội dung đã bị thu hồi/sửa.

M2.01 bổ sung service cấp và quản lý lời mời, service dựng bản đọc của guest và cấu hình khóa máy chủ. Cả hai chế độ chia sẻ dùng cùng module Outings, cùng Discovery public facade và cùng transaction/repository hiện có. Dữ liệu dùng cho lượt đọc live chỉ gồm các trường được chọn trực tiếp trong SQL và card public. [Quyền truy cập và API](outings-m2-01.md#rủ-bạn-đi-chơi)

Verification M2 thực tế: typecheck/lint/clean build PASS; **48/48 backend tests, 0 skip**; Identity browser3/3 và Discovery browser5/5; source/compiled migration+seed CLI và source/production-mode compiled startup PASS trong schema test. Graph39 files không cycle, output khớp source. Migration004 trên local goease và rerun giữ nguyên fingerprint18 bảng cũ cùng ledger001–003; không reset dữ liệu. [Chi tiết schema/API, retry, privacy và giới hạn](outings-m2-01.md).
