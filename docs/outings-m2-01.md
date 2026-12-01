# M2.01 — Outings backend

Nguồn phạm vi: yêu cầu chủ dự án **CLOSE M1 & IMPLEMENT M2.01 OUTINGS**, ngày 30/11/2026; PRD OUT-01–04, AT-04/05, IA T08–T10/UX-F01/F02 và ERD v0.2. Đây là kèo ngắn, không phải Trip nhiều ngày. Không có AI, booking, thanh toán, vote/chat/co-edit, Dấu ấn hoặc Rewards trong implementation này.

M1 đã đóng về phạm vi chức năng tại `f5300d1dc40a8ce9485bf8b847a04b874da41229`, push được xác minh trùng remote. Thẩm mỹ Admin được hoãn; DISC-06/07 và các yêu cầu V1 còn mở giữ nguyên. Backend M2.01 phải qua verification và push trước khi giao frontend; tài liệu này không tuyên bố frontend Outings đã hoàn thành.

## Trách nhiệm client và server

| Phạm vi | Hành vi thực tế / yêu cầu tích hợp |
| --- | --- |
| Guest draft | Chỉ phía client, không có API lưu anonymous. Giữ tên, thời gian, thứ tự/ID lựa chọn và ghi chú qua navigation, refresh và login. Đọc local storage bằng validation; báo rõ nếu thiết bị không lưu được. Không lưu session token hoặc coi local storage là quyền truy cập server. |
| Lưu tài khoản | Sau login Traveler, gửi POST bằng cookie session và header tài khoản đã gắn với nháp. Chỉ xóa/đánh dấu nháp đã đồng bộ sau response thành công. Lỗi mạng/401/409 phải giữ nháp. Không tự gán nháp tài khoản cũ cho tài khoản mới khi đổi account. |
| Kèo | `draft` có 0–5 lựa chọn; `ready` có 1–5. Tên bắt buộc 1–120 ký tự sau trim; client có thể khởi tạo tên thân thiện. `status` là độ hoàn chỉnh khi lưu, không thêm quy trình duyệt. |
| Lựa chọn | Place/experience/event công khai từ Discovery; UUID duy nhất trong kèo, thứ tự là vị trí trong mảng. Note tùy chọn (null hoặc tối đa 500 ký tự), luôn riêng tư. Không có giá/giờ/ảnh tự dựng. |
| Thời gian | `proposedTime` null hoặc ISO có offset; chuẩn hóa UTC và trả `timeZone=Asia/Ho_Chi_Minh`. Cho phép xem/lưu lịch đã qua. Từ chối năm ngoài 0001–9999 sau chuẩn hóa để không lưu giá trị response không đọc được. Không suy diễn thời lượng, ETA hoặc reservation. |
| Catalog thay đổi | Owner đọc card public mới nhất; lựa chọn không còn public trở thành `catalog:null, availability:unavailable`, vẫn giữ ID/note/thứ tự riêng để không mất chỉnh sửa. Được giữ/xóa lựa chọn cũ này khi sửa, không được thêm lựa chọn mới không public hoặc tạo share từ nó. |
| Xóa kèo | Soft delete khỏi danh sách, từ chối đọc/sửa và thu hồi mọi link trong cùng transaction. Giữ creation receipt để retry cũ không dựng lại kèo đã xóa. Không phải xóa tài khoản/PII theo Q10; retention/purge chưa được chốt. |

Admin không được thao tác kèo riêng qua quyền Admin. Backend chỉ cho role `traveler`, owner từ session hiện tại; mọi tài nguyên không tồn tại hoặc thuộc người khác trả cùng 404. Identity/Discovery đã nghiệm thu chỉ được bổ sung facade public cần thiết, không refactor nghiệp vụ.

## API và contracts

Nguồn duy nhất: `packages/contracts/src/outings.ts`, export từ `@goease/contracts`. Request dùng strict schemas, từ chối field ngoài contract. Response có schema/types cụ thể; envelope `{ok:true,data:...}`, lỗi `{ok:false,error:{code,message}}`. Mọi mutation dùng `Content-Type: application/json`, cookie `goease_session`, Origin khớp `GOEASE_WEB_ORIGIN`. Browser cùng origin qua Vite tự gửi Origin; không tự cấu hình header Origin trong JavaScript browser.

Riêng `POST /api/v1/outings` bắt buộc header `X-GoEase-Expected-Account-Id` chứa UUID tài khoản đã gắn với nháp/receipt đang gửi. Contracts export `outingExpectedAccountHeader` và `outingExpectedAccountIdSchema`; UUID được chuẩn hóa lowercase. Sau authentication, Traveler và Origin checks, server đối chiếu header với account của session trong cùng request, trước cả lookup receipt hoặc ghi dữ liệu. Thiếu/header sai trả 400 `INVALID_INPUT`; khác tài khoản trả 409 `ACCOUNT_CONTEXT_CHANGED`, không tiết lộ ID và không ghi kèo/items/audit. Header chỉ xác nhận ngữ cảnh; owner vẫn lấy duy nhất từ session. Các endpoint khác không yêu cầu header này.

| Method | Endpoint | Body / kết quả |
| --- | --- | --- |
| GET | `/api/v1/outings` | Query `page` (1–9999), `pageSize` (1–50, mặc định 12), `status=draft/ready` tùy chọn. Trả `{items,total,page,pageSize,hasNextPage}`; sort updatedAt DESC, id DESC. |
| POST | `/api/v1/outings` | Header `X-GoEase-Expected-Account-Id` bắt buộc; `{clientRequestId,outing:OutingWrite}` → 201 `{outing,replayed:false}` hoặc 200 `{outing,replayed:true}`. |
| GET | `/api/v1/outings/:id` | Kèo riêng với các card public hiện hành và trạng thái unavailable. |
| PUT | `/api/v1/outings/:id` | `{version,outing:OutingWrite}`; thay toàn bộ dữ liệu/thứ tự trong transaction, trả Outing/version mới. |
| DELETE | `/api/v1/outings/:id` | `{version}` → `{deleted:true}`. Retry sau xóa là idempotent; trước xóa vẫn kiểm tra version. |
| GET | `/api/v1/outings/:id/share-links` | `page/pageSize`, trả metadata có phân trang; gồm active/expired/revoked, không có token hay URL. |
| POST | `/api/v1/outings/:id/share-links` | `{version,expiresAt}` → 201 `{share,token,sharePath}`. Link chỉ được tạo từ kèo ready có mọi lựa chọn public. |
| DELETE | `/api/v1/outings/:id/share-links/:shareId` | Body `{}` → `{revoked:true}`, idempotent; không cần version kèo để thu hồi link cũ. |
| GET | `/api/v1/shared/outings/:token` | Không cần login. `PublicOuting` chỉ đọc; token sai/hết hạn/thu hồi/kèo bị xóa đều 404. |

Ví dụ body tạo (UUID catalog phải lấy từ Discovery thật):

```json
{
  "clientRequestId": "b15710e4-6bf4-4cff-8735-1d8032cf2659",
  "outing": {
    "title": "Chiều cuối tuần",
    "proposedTime": "2026-12-05T15:00:00+07:00",
    "status": "ready",
    "items": [{ "catalogItemId": "<UUID từ Discovery>", "note": null }]
  }
}
```

UUID trong ví dụ là khóa thao tác minh họa, không dùng lại cho mọi lần tạo. Array rỗng chỉ hợp lệ với `status:draft`. Mảng items là toàn bộ lựa chọn, không phải patch; note đi cùng catalogItemId khi reorder. Không gửi ownerId, position, giá, ảnh hoặc catalog card trong request ghi.

### Retry và concurrency

- Client tạo `clientRequestId` UUID một lần cho một ý định tạo; giữ nguyên payload đã gửi và key qua timeout/login retry. UNIQUE `(owner_id,creation_key)` bảo vệ cạnh tranh. UUID được chuẩn hóa lowercase; thời gian/chuỗi được chuẩn hóa trước hash.
- Client giữ expected account cùng scope của nháp/pending receipt. Khi session đổi, giữ nháp trong scope cũ và xác minh lại tài khoản; không thay header thành account mới để retry payload cũ. `/auth/me` riêng lẻ không thay thế guard trong POST vì cookie có thể đổi giữa hai request. Header không tham gia creation hash và không đổi quy tắc idempotency theo owner.
- Cùng owner/key/nội dung trả kèo hiện tại, kể cả đã được sửa sau lần tạo; không ghi đè bản mới. Cùng key khác nội dung trả 409 `IDEMPOTENCY_CONFLICT`; kiểm tra danh sách/kèo đã lưu trước khi tạo key mới. Nếu kèo đã xóa, key cũ trả 410 `OUTING_REMOVED`.
- PUT/DELETE dùng version server. Row lock và version check khiến một trong hai sửa cạnh tranh thành công; request cũ trả 409 `CONFLICT`. Giữ local edits, tải bản mới để đối chiếu; không tự retry ghi mù. Nếu PUT mất response, GET lại để xác định bản đã lưu.
- Ghi kèo/items/audit và share/revoke/delete có transaction. Lỗi audit rollback cả thao tác; không báo thành công trước COMMIT.
- Public catalog được đọc qua facade trước transaction ghi, tránh giữ nhiều pool connections lồng nhau. Catalog có thể đổi độc lập ngay sau kiểm tra; owner read luôn đối chiếu lại và share public kiểm tra điều kiện/version mỗi lần đọc. Không hứa catalog bất biến theo kèo.

### Chia sẻ và quyền riêng tư

Người tạo phải chọn rõ `expiresAt` trong tương lai. Không có TTL mặc định, preset hay thời hạn tối đa nghiệp vụ tự đặt; chính sách hạn link chi tiết trước release vẫn PENDING. Chủ kèo có thể thu hồi bất kỳ lúc nào hoặc xóa kèo để thu hồi tất cả.

Link dùng 32 byte ngẫu nhiên mã hóa base64url; DB chỉ lưu SHA-256. Raw token/`sharePath=/chia-se/keo/<token>` **chỉ trả một lần khi tạo**. GET danh sách không tái tạo URL. Nếu mất response hoặc tải lại trang mà không còn URL trong memory, xem metadata để thu hồi link chưa xác định rồi chủ động tạo link mới. Không blind-retry POST share, không báo đã copy khi chưa nhận URL. Không gửi token vào analytics/error reports/logs.

Snapshot giữ tên kèo, thời gian dự kiến, thứ tự và card catalog được phép công khai tại lúc tạo. Không có owner ID/email/display name, session, private note, review note hoặc audit. Card allowlist chỉ gồm ID/kind/title/summary/area/address/location/price/schedule/images/eventState/directionsUrl; ảnh giữ attribution/license. Không nhận public projection từ client. Sửa kèo không tự cập nhật link cũ; tạo link mới cho bản mới và thu hồi link cũ khi muốn.

Khi mở link, mỗi card phải vẫn public và có đúng catalog version lúc tạo. Unpublish hoặc sửa rồi republish làm card cũ bị che thành unavailable, không hồi sinh nội dung đã rút. Trạng thái event theo thời gian được làm mới để sự kiện hết hạn không còn hiện là upcoming. Link còn hiệu lực có thể chỉ còn placeholders; UI giải thích trung thực, không lộ nội dung nháp.

API trả `Cache-Control:no-store`, `Referrer-Policy:no-referrer`, `X-Robots-Tag:noindex,nofollow`. Trang HTML chia sẻ cũng phải đặt `no-referrer` và `noindex,nofollow`; header JSON fetch không bảo vệ document. Dùng `referrerPolicy="no-referrer"` cho media và `rel="noreferrer noopener"` cho link ngoài, không cache vào service worker/offline/local storage. OUT-06/offline không thuộc M2.01.

### Lỗi cần xử lý ở client

| Status / code | Cách xử lý |
| --- | --- |
| 400 `INVALID_INPUT`, `INVALID_REQUEST` | Giữ nội dung và cho sửa; kiểm tra thời gian/UUID/duplicate/số lượng. |
| 401 `UNAUTHENTICATED` | Giữ nháp, login rồi quay lại đúng luồng. |
| 403 `FORBIDDEN`, `INVALID_ORIGIN` | Hiện không có quyền hoặc lỗi yêu cầu; không giả thành empty success. |
| 404 `NOT_FOUND` | Kèo không truy cập được; với share dùng thông báo link không còn dùng được, không phân biệt lý do riêng tư. |
| 409 `CONFLICT`, `IDEMPOTENCY_CONFLICT` | Giữ local edits và đối chiếu bản đã lưu. |
| 409 `ACCOUNT_CONTEXT_CHANGED` | Session hiện tại khác tài khoản của nháp/receipt. Giữ nháp trong scope gốc, kiểm tra lại phiên đăng nhập; không tự retry sang tài khoản mới. |
| 409 `CATALOG_UNAVAILABLE`, `OUTING_INCOMPLETE` | Chọn lại/hoàn chỉnh kèo trước khi thêm hoặc chia sẻ. |
| 410 `OUTING_REMOVED` | Lần tạo cũ thuộc kèo đã xóa; không tự dựng lại bằng key mới. |
| 413/415 | Payload/encoding không hợp lệ; giữ bản nháp, không retry nguyên yêu cầu vô hạn. |
| 503 `DATABASE_NOT_CONFIGURED`, `DATABASE_UNAVAILABLE`; 500 `INTERNAL_ERROR`; mất mạng | Hiện lỗi/retry, giữ draft. Chưa xác nhận lưu/share thì không báo thành công. |

## Schema và ranh giới module

Migration mới `004_outings.sql`, không sửa 001–003; không tạo Trip/TripRevision hoặc ORM.

| Bảng | Vai trò / bất biến |
| --- | --- |
| `outing` | Owner FK Identity; title/time/status/version; creation key/hash UNIQUE theo owner; timestamps và deleted_at. Index danh sách còn hiện theo owner/updatedAt. |
| `outing_item` | PK `(outing_id,catalog_item_id)`, FK catalog, UNIQUE position trong kèo, position 1–5, note riêng max500. Deferred constraints bảo vệ count/contiguous positions, ready tối thiểu1, cả parent cũ/mới; khóa parent khi kiểm tra cạnh tranh. |
| `share_link` | Chỉ đích Outing; token_hash UNIQUE, expiry bắt buộc, revoked_at, outing_version, public_projection JSONB. Index owner-target/time và expiry. Không có cột Trip dự trữ. |
| `outing_audit` | Actor/request ID/action/reason/version/share reference/time; thuộc Outings, ghi nguyên tử. Không ghi token/nội dung ghi chú/PII vào audit hay HTTP logs. |

`server/src/modules/outings/` có composition index, controllers/routes/services/repositories/rules/validations/security/types. Services không dùng Express; controllers/routes không SQL. `Outings → Identity public access` và `Outings → Discovery public catalog facade`; không import private module hoặc query bảng catalog/account để thực hiện use case. FK vật lý vẫn bảo vệ liên kết. Shared contracts không phụ thuộc React/DOM/pg/server config.

## Setup và verification

Giữ PostgreSQL/PostGIS local và cấu hình đã có. Chạy migration bằng `npx tsx --env-file-if-exists=server/.env server/src/infrastructure/migrate.ts`, rồi `npm run dev` cho web5181/API3000. Không seed Outings nghiệp vụ, không reset application DB hoặc MongoDB.

Integration tests dùng `GOEASE_TEST_DATABASE_URL` local `_test`, mỗi suite có schema ngẫu nhiên riêng và chỉ dọn tài nguyên suite tạo. Fixture chỉ ở DB test, nhãn TEST FIXTURE và account example.test. Test không cần owner kiểm tra Postman/DBeaver. Frontend được nghiệm thu riêng theo [handoff](outings-antigravity-handoff.md).

Kết quả thực tế ngày 30/11/2026:

| Kiểm tra | Kết quả |
| --- | --- |
| `npm run typecheck`, `npm run lint`, `npm run build` | PASS; backend clean build, không đổi compiler/dependencies/lockfile. Frontend runtime chưa thay đổi trong M2, bundle 884.02 kB vẫn là cảnh báo cũ. |
| `npm test` với PostgreSQL/PostGIS/Mailpit local | **48/48 PASS, 0 skip**: 26 regression cũ + 9 migration/physical checks + 13 Outings HTTP/integration. |
| Outings HTTP/integration | Ownership mọi endpoint, Guest401/Admin403, strict input/UUID case/date boundary, 0/1/5/6 choices, reorder/note, pagination, concurrent update/create, retry không ghi đè, expiry/revoke, public privacy/hash-only token, withdrawal→republish, soft delete chống resurrection và rollback năm thao tác khi audit lỗi. |
| Migration checks | Nâng 001–003 giữ dữ liệu/ledger, rerun, count/position/FK/duplicate, parent cũ+mới khi move và cạnh tranh child writes. |
| `npm run test:e2e:identity` | **3/3 PASS** sau M2; desktop/mobile với DB/SMTP thật. |
| `npm run test:e2e:discovery` | **5/5 PASS** sau M2; Admin lifecycle, role guards, search/filter/pagination/map desktop/mobile với DB thật. |
| Source/compiled migration và seed CLI | PASS trong schema test riêng: 4 migrations, checksum/applied_at giữ nguyên khi rerun; 10 nguồn seed giữ nguyên khi compiled seed chạy lại. |
| Source runtime và compiled `npm run start --workspace @goease/server` | PASS trong schema test, gồm NODE_ENV=production: health/catalog, login/tạo kèo/share, guest public privacy, revoke rồi404. Không phải deployment production. |
| Graph/source/build | 39 source files; import resolve, không cycle; clean output khớp source. ESLint kiểm tra module/layer boundaries. |
| Migration local `goease` + chạy lại | PASS: fingerprint **18 bảng cũ** và ba ledger entries không đổi; 4 bảng Outings mới rỗng. Không reset/seed ứng dụng hoặc thay MongoDB. |
| API3000 và proxy5181 sau migration | Readiness200, private Outings chưa login401, public token không hợp lệ404. Không tạo kèo thử trong database ứng dụng. |
| Hai review độc lập | Không còn blocker xác nhận; đã sửa normalized-date vượt năm 9999/năm0 và bổ sung error codes kế thừa. Reviewer/test agent kiểm chứng schema, ownership/privacy và retry/concurrency riêng. |
| `git diff --check` | PASS trước commit. |

Runtime/CLI và phép so sánh dữ liệu được điều phối bằng scripts local gitignored, không commit credentials. HTTP logs không ghi URL/body/token. Postman CLI chưa bind/sign-in; không cần workspace hoặc mock provider để chứng minh các tests HTTP/PG trong repo. Chưa triển khai/kiểm chứng frontend Outings, Google live, iOS/PWA/offline hoặc policy release Q10/TTL; chúng không được suy ra hoàn thành từ kết quả backend.
