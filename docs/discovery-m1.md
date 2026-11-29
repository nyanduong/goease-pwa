# M1 Discovery — backend và tích hợp frontend

Phạm vi theo yêu cầu chủ dự án **GOEASE — M1 DISCOVERY: BACKEND IMPLEMENTATION & ANTIGRAVITY HANDOFF**, ngày 30/11/2026. Backend phục vụ DISC-01–05, phần Catalog của ADM-02 và NFR-08/09. Frontend do Antigravity triển khai. **M1 đã đóng về phạm vi chức năng được kiểm chứng** theo yêu cầu tiếp nối “CLOSE M1 & IMPLEMENT M2.01 OUTINGS”; xem kết quả final review bên dưới. Không đồng nhất mốc này với việc hoàn thành mọi yêu cầu Commercial V1.

## Chạy local

Giữ một web `http://localhost:5181`, một API `http://localhost:3000`, npm workspaces và `npm run dev`. Database dùng `GOEASE_DATABASE_URL`; PostgreSQL phải có **PostGIS trong schema public** trước migration 003. Migration kiểm tra extension và thực thi phép toán geography, không tự cấp quyền hoặc cài extension bằng tài khoản ứng dụng.

Quản trị database cài PostGIS tương thích PostgreSQL rồi chạy `CREATE EXTENSION IF NOT EXISTS postgis WITH SCHEMA public;` **riêng trên goease và database test**. Không reset database, không truy cập MongoDB. Máy local trong task đã được bổ sung PostGIS 3.7 cho PostgreSQL 18; cấu hình xác thực tạm phục vụ setup đã khôi phục và reload, không cấp superuser cho role ứng dụng.

```powershell
# db:migrate hiện vẫn đọc môi trường shell; cũng có thể nạp server/.env như sau:
npx tsx --env-file-if-exists=server/.env server/src/infrastructure/migrate.ts
npm run db:seed:discovery
npm run dev
```

Seed chỉ chấp nhận localhost và không chạy trong `NODE_ENV=production`. Các bản ghi đã tồn tại theo UUIDv5 của Wikidata ID hoặc slug sẽ được giữ nguyên. Seed có transaction/advisory lock; không ghi đè chỉnh sửa, không tự publish lại nội dung đã bị Admin đưa về nháp, không tạo tài khoản. Migration và seed là hai thao tác riêng.

## Contracts và API

Nguồn thống nhất: `packages/contracts/src/discovery.ts`, export qua `@goease/contracts`. Request body dùng schema strict; field ngoài contract bị từ chối. Thành công `{ok:true,data:...}`, lỗi theo `apiErrorSchema`: `{ok:false,error:{code,message}}`. Không đưa SQL, credentials hoặc nội dung request vào log lỗi.

| Method | Endpoint                                            | Nội dung                                              |
| ------ | --------------------------------------------------- | ----------------------------------------------------- |
| GET    | `/api/v1/discovery/metadata`                        | Khu vực, danh mục, nhóm đi cùng                       |
| GET    | `/api/v1/discovery/feed?area=can-tho`               | Nổi bật, hôm nay, cuối tuần; `audience` tùy chọn      |
| GET    | `/api/v1/discovery/items`                           | Search/filter/sort/pagination                         |
| GET    | `/api/v1/discovery/map`                             | Cùng query/filter/pagination, chỉ tọa độ đã đối chiếu |
| GET    | `/api/v1/discovery/items/:id`                       | Chi tiết public bằng UUID; draft trả 404              |
| GET    | `/api/v1/admin/catalog/items`                       | Danh sách Admin, có draft và mọi trạng thái sự kiện   |
| POST   | `/api/v1/admin/catalog/items`                       | Tạo nháp; body `CatalogWrite`                         |
| GET    | `/api/v1/admin/catalog/items/:id`                   | Chi tiết Admin, gồm nguồn/ghi chú review              |
| PUT    | `/api/v1/admin/catalog/items/:id`                   | Thay toàn bộ nội dung: `{version,item:CatalogWrite}`  |
| POST   | `/api/v1/admin/catalog/items/:id/sources`           | Thêm nguồn: `SourceEvidenceWrite`                     |
| PUT    | `/api/v1/admin/catalog/items/:id/sources/:sourceId` | Sửa/review nguồn cùng item                            |
| POST   | `/api/v1/admin/catalog/items/:id/verify`            | Xác minh: `{version,reason}`                          |
| POST   | `/api/v1/admin/catalog/items/:id/publish`           | Xuất bản: `{version,reason}`                          |
| POST   | `/api/v1/admin/catalog/items/:id/unpublish`         | Về nháp: `{version,reason}`                           |
| GET    | `/api/v1/admin/catalog/items/:id/audit?page=1`      | Audit 50 dòng/trang, actor/request ID/reason/version  |

Public không cần login. Admin dùng cookie `goease_session` và quyền `local_admin` hiện có của Identity, không tạo role mới. Mọi request ghi cần `Origin` bằng `GOEASE_WEB_ORIGIN` và `Content-Type: application/json`. Trình duyệt gọi cùng origin qua Vite proxy; không lưu token ở localStorage. Body Admin tối đa 96 KB. Bootstrap Admin vẫn theo `docs/identity-core.md`; không tự cấp quyền từ client.

Các response schema: `catalogItemResponseSchema`, `catalogListResponseSchema`, `discoveryMetadataSchema`, `discoveryFeedSchema`, `adminCatalogItemResponseSchema`, `adminCatalogListResponseSchema`, `catalogAuditResponseSchema`. Dùng schema tương ứng; không định nghĩa lại DTO trong React.

### Search và bản đồ

| Query                          | Quy tắc                                                                                                             |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------- |
| `q`                            | 1–120 ký tự, full-text `simple` hoặc chuỗi con của tiêu đề, không phân biệt hoa/thường; dấu tiếng Việt cần khớp     |
| `area`, `category`, `audience` | Mã từ metadata. Không truyền area thì tìm tất cả khu vực; feed mặc định Cần Thơ                                     |
| `kind`                         | `place`, `experience`, `event`; độc lập với danh mục                                                                |
| `page`, `pageSize`             | 1-based, mặc định 1/12; tối đa 10.000 trang, 50 bản ghi/trang; trả `total`, `hasNextPage`                           |
| `sort`                         | `recent` mặc định, `title`, `price_asc`, `soonest`, `distance`; UUID phá hòa để ổn định                             |
| `cost`                         | `unknown`, `free`, `known`                                                                                          |
| `minPrice`, `maxPrice`         | VND nguyên; tìm khoảng giá giao nhau; loại giá chưa biết. Không kết hợp với `cost=unknown`                          |
| `when`                         | `any` mặc định, `today`, `weekend`, `custom`                                                                        |
| `from`, `to`                   | Chỉ khi `when=custom`; ISO có offset; khoảng `[from,to)` dài tối đa 31 ngày                                         |
| `eventState`                   | Public mặc định `upcoming` (gồm đang diễn ra, loại hết hạn/hủy); `past`, `all` để tra lịch sử. Admin mặc định `all` |
| `latitude`, `longitude`        | Phải đi đôi; dùng cho khoảng cách đường chim bay. Không tự xin GPS                                                  |
| `radiusMeters`                 | 1–100.000 m, cần cặp tọa độ; PostGIS `ST_DWithin(geography)`                                                        |
| `bbox`                         | `west,south,east,north`, WGS84; giao hộp PostGIS, không hỗ trợ hộp vượt kinh tuyến 180°                             |

Ví dụ `/api/v1/discovery/items?area=can-tho&category=van-hoa&page=2&pageSize=4&sort=title`; `/api/v1/discovery/map?bbox=105.7,9.9,105.9,10.1&pageSize=50`.

Không cắt ngầm ở 20/50 kết quả: map cũng cần dùng pagination. `distanceMeters` là khoảng cách địa lý, không phải đường đi/ETA. Không có routing hoặc tile proxy phía backend. `directionsUrl` chỉ có khi tọa độ đã đối chiếu; điểm có thể là vị trí địa danh, không đảm bảo là cổng vào. Frontend cần dùng một bản đồ thật có attribution và báo lỗi tải; không vẽ marker giả.

Thời gian dùng `Asia/Ho_Chi_Minh`. Cuối tuần là thứ Bảy 00:00 đến thứ Hai 00:00; vào Chủ nhật vẫn là cuối tuần hiện tại. `today/weekend` kiểm tra giao lịch trong khoảng ngày, không mang nghĩa “đang mở cửa”. Weekly windows dùng weekday ISO 1–7 và phút 0–1440; lịch qua đêm phải tách ở nửa đêm. Chỉ lịch đã đối chiếu mới vào bộ lọc xác định. `by_arrangement` có mô tả nhưng không giả định giờ cụ thể. Sự kiện dùng `startsAt/endsAt`, có `eventState` tính từ đồng hồ DB; link detail lịch sử vẫn truy cập được và phải hiển thị hết hạn/hủy.

Nổi bật dùng quy tắc `verified_recently_updated`: nội dung public đã đối chiếu nguồn, sắp xếp cập nhật mới nhất. Đây là quy tắc kỹ thuật minh bạch; không suy diễn lượt thích, độ phổ biến hoặc tài trợ. Feed trả explanation để frontend trình bày phù hợp.

### Admin: tạo → đối chiếu → xuất bản

1. Lấy metadata, tạo `CatalogWrite`. Chọn đúng một subtype (`place`, `experience` hoặc `event`), hai subtype còn lại `null`. Loại không đổi sau khi tạo. `images:[]` lúc tạo vì nguồn phải thuộc item đã có.
2. Thêm nguồn theo từng phạm vi `content`, `location`, `price`, `schedule`, `media`. Mỗi nguồn có URL, thời điểm quan sát, quyền sử dụng/căn cứ, kết quả và ghi chú. Không fetch URL nguồn ở server. Admin tự đối chiếu, không biến một URL tùy ý thành sự thật chỉ vì tồn tại.
3. Nếu có ảnh, lưu URL ảnh, alt, tác giả, giấy phép, link giấy phép và sourceId thuộc chính item. Sau cập nhật nội dung, review lại nguồn theo revision mới.
4. Nguồn `confirmed` cần quyền `permitted`, căn cứ và ghi chú ít nhất 10 ký tự; không chấp nhận quan sát ở tương lai. Nguồn `rejected` giữ để truy vết, không được dùng cho trường/ảnh. Nguồn chưa rõ quyền còn đang dùng chặn xác minh.
5. Verify yêu cầu nguồn hiện hành bao phủ nội dung, tọa độ/giá/lịch nếu có và từng ảnh. Publish cần item đã verified. Nhãn UI là **Đã đối chiếu nguồn**, không mặc định là khảo sát tại chỗ hay xác nhận hoạt động thương mại.
6. Mỗi response trả `version` mới. Dùng version mới ở request tiếp theo. Version cũ trả 409 `CONFLICT`; tải lại để sửa, không retry ghi mù.
7. Thay nội dung hoặc nguồn đưa item về draft/unverified; nội dung thay thì tăng `contentRevision`, nguồn cũ không tự có hiệu lực cho nội dung mới. Không có endpoint xóa cứng.

Public không trả ghi chú review, revision review hoặc actor. Liên kết subtype tới place/experience nháp được che. Audit nằm cùng transaction với thao tác; actor lấy từ session, request ID lấy từ middleware server và khớp header/log. Các thao tác quan trọng có lý do. Audit seed dùng actor hệ thống (`null`), action `seeded`, ghi revision nguồn cụ thể; không tạo giả một người xác minh.

### Ví dụ tạo địa điểm

```json
{
  "kind": "place",
  "slug": "ma-dia-diem",
  "title": "Tên địa điểm thật",
  "summary": "Mô tả ngắn dựa trên nguồn.",
  "description": "Nội dung do biên tập viên chuẩn bị và đối chiếu.",
  "areaCode": "can-tho",
  "categoryCodes": ["van-hoa"],
  "audienceCodes": [],
  "address": null,
  "location": null,
  "price": {
    "status": "unknown",
    "min": null,
    "max": null,
    "currency": "VND",
    "note": null
  },
  "schedule": { "status": "unknown", "summary": null, "windows": [] },
  "website": null,
  "phone": null,
  "images": [],
  "place": { "accessInformation": null },
  "experience": null,
  "event": null
}
```

Đây là mẫu cấu trúc request, không phải catalog mẫu để xuất bản. `unknown` khác `free`: free phải có min/max=0 và bằng chứng về giá. `known` cần min>0 và max≥min. Không có rating, inventory, booking, voucher, ETA hoặc trạng thái AI trong DTO này.

## Schema vật lý

Migration duy nhất mới: `003_discovery.sql`. Không sửa checksum migration 001/002. Sáu thực thể ERD được ánh xạ cùng các bảng hỗ trợ thực tế, tổng cộng 13 bảng:

| Bảng                                       | Vai trò và ràng buộc chính                                                                        |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------- |
| `geographic_area`                          | Mã vùng PK, tên, timezone; danh mục phẳng, khởi đầu `can-tho`                                     |
| `discovery_category`, `discovery_audience` | Taxonomy mã ổn định; không suy diễn đối tượng phù hợp cho seed                                    |
| `catalog_item`                             | UUID/slug UNIQUE, kind, vùng FK, nội dung, PostGIS Point4326, giá, lịch, status, version/revision |
| `place`, `experience`, `event_occurrence`  | PK/FK shared identity; composite FK + CHECK chặn sai subtype; quan hệ venue/experience optional   |
| `catalog_category`, `catalog_audience`     | N:M có PK/FK; category tối thiểu một                                                              |
| `catalog_schedule`                         | Lịch tuần, weekday/phút CHECK và PK chống trùng                                                   |
| `source_evidence`                          | Item FK, URL unique trong item, quyền/phạm vi/outcome/review revision                             |
| `catalog_image`                            | Thứ tự, source FK kép cùng item, attribution/license                                              |
| `catalog_audit`                            | Actor FK Identity, request UUID, action/version/reason/time; không sửa qua API                    |

Deferred constraint triggers kiểm tra đúng một subtype, category/lịch nhất quán và bằng chứng hiện hành tại COMMIT. CHECK phân biệt giá null/0, thời gian event, status và cờ xác minh. Index phục vụ vùng/status/kind/giá, full-text, PostGIS geometry/geography, category/audience, thời gian sự kiện, nguồn và audit. Không tạo 37 entities, ORM, hàng đợi ingestion hoặc Operations module rỗng.

## Dữ liệu và quyền sử dụng

Manifest `server/seed/discovery-can-tho.json` chứa 10 địa điểm thật, ID/revision Wikidata và thời điểm đối chiếu. [Wikidata structured data dùng CC0](https://www.wikidata.org/wiki/Wikidata:Licensing). Chỉ bốn mục có P625 được đưa lên bản đồ; không tự định vị các mục còn lại. Bốn ảnh dùng URL nguồn ngoài, không tải/cache ảnh provider về repository:

| Địa điểm         | Tác giả / quyền                    | Nguồn                                                                                                       |
| ---------------- | ---------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| Nhà cổ Bình Thủy | Daaé · Public domain               | [Commons](https://commons.wikimedia.org/wiki/File:Nha_co_Binh_Thuy_1.jpg)                                   |
| Bảo tàng Cần Thơ | Daaé · Public domain               | [Commons](https://commons.wikimedia.org/wiki/File:Can_Tho_Museum.jpg)                                       |
| Khám Lớn Cần Thơ | Bùi Thụy Đào Nguyên · CC BY-SA 3.0 | [Commons](https://commons.wikimedia.org/wiki/File:Kh%C3%A1m_l%E1%BB%9Bn_%E1%BB%9F_C%E1%BA%A7n_Th%C6%A1.jpg) |
| Cầu Cần Thơ      | Anh Khoa · CC BY-SA 2.0            | [Commons](<https://commons.wikimedia.org/wiki/File:DSC_8728_(17815712628)2.jpg>)                            |

Frontend phải hiển thị attribution + nguồn + giấy phép, giữ license ảnh, có fallback khi host ảnh lỗi. Không lấy ảnh địa điểm khác làm ảnh thật. Các mục thiếu ảnh hiển thị trạng thái trung thực. Giá, giờ, địa chỉ cụ thể, contact và nhóm đi cùng của seed đều chưa có căn cứ nên để unknown/null/rỗng. Không có sự kiện tương lai hoặc trải nghiệm thương mại tự dựng. Vì vậy feed hôm nay/cuối tuần và một số filters có thể rỗng.

Fixtures tổng hợp chỉ nằm trong suite DB test tách schema, có tên `TEST FIXTURE`, đủ hơn 20 bản ghi và các trường hợp place/experience/event, free/known/unknown, expired/cancelled, draft và chưa xác minh. Không seed các fixtures đó vào `goease`.

## Verification và giới hạn

Chạy typecheck, lint, backend tests với `GOEASE_TEST_DATABASE_URL` local kết thúc `_test`, build và Playwright Identity/Foundation. Suite DB tạo schema riêng và dọn schema đó; không reset database. Các tests kiểm tra phân quyền/session/Origin, nguồn và giá, rollback, FK/CHECK, đối chiếu request ID audit, pagination >20, bộ lọc, PostGIS, timezone, events, cạnh tranh version và seed chạy lại sau đổi slug. Migration test giữ account/challenge từ 001, nâng cấp và chạy lại.

Kết quả quan sát ngày 30/11/2026:

| Kiểm tra                                  | Kết quả                                                                                                                                              |
| ----------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run typecheck`, `npm run lint`       | PASS                                                                                                                                                 |
| `npm test` với PostgreSQL test và Mailpit | **25/25 PASS, 0 skip**, gồm Discovery, seed, migration, Identity/customer/provider/foundation                                                        |
| `npm run test:e2e:identity`               | **3/3 PASS**, browser 390/1280 px, PostgreSQL và SMTP thật                                                                                           |
| `npm run test:e2e`                        | **3/3 PASS**, shell/keyboard/mobile/deep link và failure/retry health                                                                                |
| `npm run build`                           | PASS; Vite còn cảnh báo JS chunk 509.74 kB; không refactor UI ngoài phạm vi                                                                          |
| Migration trên local `goease` + chạy lại  | PASS; so sánh nguyên trạng 3 account cũ trước/sau migration/seed                                                                                     |
| Seed local + chạy lại                     | Tạo 10, lần sau tạo 0/bỏ qua 10; không ghi đè                                                                                                        |
| API local3000 và proxy Vite5181           | Readiness200, public10, phân trang4/4/2, map4, Admin200, Guest vào Admin401                                                                          |
| Bản build API cổng kiểm chứng3016         | Readiness200, map4; tiến trình kiểm chứng đã đóng                                                                                                    |
| CLI migration/seed từ `server/dist`       | PASS; migration idempotent, seed bỏ qua10                                                                                                            |
| Hai subagent review độc lập               | Đã sửa Admin event default, rejected-source gate, audit correlation ID và seed identity khi đổi slug; không còn finding cần sửa trong phạm vi review |
| Nguồn và ảnh seed                         | Reviewer đối chiếu 10 Wikidata revisions/4 tọa độ/4 giấy phép; 4 URL ảnh trả200 image/jpeg                                                           |

Tài khoản Admin riêng cho nghiệm thu local được tạo sau phép so sánh account, qua đăng ký/OTP Mailpit và `admin:bootstrap`; không đổi account chủ dự án. Thông tin ở `.local/discovery-admin.json` gitignored, không commit. TypeScript/contracts không có import React/DOM/persistence. `sideEffects:false` cho package contracts cho phép bundler bỏ schema không dùng; không thêm dependency hoặc lockfile.

Postman CLI hiện có nhưng chưa bind workspace/login; không cần tạo workspace hoặc tài khoản cho verification này. Các tests HTTP/DB lưu trong repository là bằng chứng thực thi. Chưa chạy Google provider live hoặc kiểm thử Discovery UI; phần UI đang chờ Antigravity, không được suy ra hoàn thành từ các kiểm tra backend.

PENDING thuộc Commercial V1: **DISC-06** nhãn/vị trí tài trợ phụ thuộc thỏa thuận và duyệt thương mại; không có sponsored ranking trong M1. **DISC-07** báo sai/hết hạn, queue và trạng thái xử lý cần SupportCase/Operations; chưa triển khai, không bỏ khỏi V1. ADM-02 ingestion/dedup nâng cao và ADM-05 worker giám sát chưa được xây; hiện chỉ CRUD nguồn thủ công, slug/URL unique và seed idempotent. Q01/Q02 về vận hành nguồn cung pilot, khảo sát tại chỗ và người chịu trách nhiệm vẫn cần owner; dữ liệu nguồn mở M1 không tự đóng các câu hỏi đó. Google live, Q10 và nợ kỹ thuật cũ giữ trạng thái đã có.

## Checkpoint frontend — 30/11/2026

Chủ dự án yêu cầu “commit & pushs lên nyan giùm” trong chat, cho phép lưu và push frontend hiện tại. Phạm vi gồm Discovery feed, search/filter/list/grid/map với Leaflet, detail, Admin Catalog và session/layout phân biệt Traveler/Admin.

Kiểm tra trước commit: `git diff --check`, `npm run typecheck`, `npm run lint`, `npm run build` và `npm run test:e2e` đều PASS (3/3 Playwright). Build cảnh báo JS chunk 882.96 kB, gzip 242.33 kB.

Playwright lần này chạy không kết nối database, kiểm tra shell desktop/mobile, keyboard/deep link và feed lỗi/retry với response giả lập. Chưa chạy lại luồng Admin ghi dữ liệu, Discovery với PostgreSQL thật, Identity E2E hoặc provider live trong lần commit này. Kết quả backend phía trên thuộc lần kiểm chứng trước, không phải bằng chứng mới cho frontend.

## Final review và đóng M1 — 30/11/2026

Frontend checkpoint `069f8fa` đã nằm trên nyan trước lần review này. Chủ dự án tạm chấp nhận Admin UI và yêu cầu ưu tiên chức năng; phần thẩm mỹ được hoãn trong [TECHNICAL-DEBT.md](TECHNICAL-DEBT.md), không redesign Admin.

Ba subagents đã review frontend, review backend/fixture safety và kiểm chứng browser độc lập. Các lỗi đã sửa: map bị fit lại khi pan/chọn marker, tải thêm map trộn response filter cũ, marker chưa chọn được bằng Enter/Space, form nguồn đóng mất dữ liệu sau conflict/mất mạng, lỗi lưu catalog không được bắt đầy đủ, thiếu retry metadata/logout feedback và điều kiện verify UI chưa phản ánh đủ lịch sự kiện/quyền nguồn. Không thay authorization, schema hoặc nghiệp vụ Discovery.

| Kiểm tra cuối task | Kết quả thực tế |
| --- | --- |
| `npm test` với PostgreSQL/PostGIS local `_test` và Mailpit | **26/26 PASS, 0 skip**; Identity, Discovery, migration, seed và bootstrap. |
| `npm run test:e2e:identity` | **3/3 PASS**, account/recovery/password và session tại 1280/390 px, DB/SMTP thật. |
| `npm run test:e2e` | **5/5 PASS**: shell và 2 regression tests mô phỏng HTTP cho response map cũ, form nguồn sau 409/mất mạng. Fixtures HTTP không ghi DB. |
| `npm run test:e2e:discovery` | **5/5 PASS, 0 skip** trên source ổn định: guest/Traveler bị chặn route/API Admin; Admin login về `/admin`, không dùng Traveler Layout; create/edit/source/verify/publish/unpublish và public detail ở 1280/390 px; search/filter/page2/map 50→55, pan, Enter/Space và bbox. |
| `npm run typecheck`, `npm run lint`, `npm run build`, `git diff --check` | PASS. Build clean; frontend chunk 884.02 kB vẫn là nợ bundle đã có. Source graph 30 file backend không thiếu import/cycle và khớp clean output. |
| Database ứng dụng, chỉ đọc | 10 published không mang dấu fixture, không dùng nguồn `example.test`/synthetic; 4 fixture ở draft. Không xóa hoặc chỉnh catalog/tài khoản. |
| Localhost đang chạy, kiểm tra chỉ đọc | Trang search/map trả 200, hiển thị 4 marker từ dữ liệu public thực. |

Suite mới dùng `GOEASE_TEST_DATABASE_URL` bắt buộc local kết thúc `_test`; tạo schema riêng, 55 catalog có nhãn TEST FIXTURE và accounts `example.test`, rồi dọn đúng schema sở hữu. Chạy từ root bằng `npm run test:e2e:discovery`; API/browser kiểm chứng dùng cổng 3013/5193. Screenshots local tại `test-results/discovery/admin-{1280,390}.png` và `map-{1280,390}.png` (gitignored). Không chạy build/typecheck ghi lại contracts/dist đồng thời với browser suite vì Vite có thể reload giữa thao tác.

Các lượt test phát hiện lỗi/selector chưa được tính là PASS; kết quả bảng là lượt chạy lại cuối cùng sau sửa. DISC-06/07, import/dedup nâng cao/worker, pilot Q01/Q02, Google live, Q10 và các điều kiện release vẫn PENDING theo tài liệu hiện có.
