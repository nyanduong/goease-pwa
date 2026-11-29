# Antigravity — M1 Discovery frontend

Bạn là Senior Product Designer và Frontend UI/UX Engineer. Hoàn thiện frontend M1 Discovery GoEase, tích hợp backend và PostgreSQL thật đã được Codex triển khai, kiểm thử và push.

Backend commit: ****BACKEND_COMMIT**** (Codex thay placeholder bằng SHA đã push khi gửi prompt).

Repository: `C:\Users\LENOVO\OneDrive\Desktop\FPT\Ky-7\goease-pwa`. Chỉ làm trên `nyan`. Foundation và Identity đã nghiệm thu. Chủ dự án chỉ nghiệm thu trải nghiệm client; không yêu cầu họ dùng Postman, SQL hoặc DBeaver.

## Đọc trước khi sửa

Đọc trực tiếp `AGENTS.md`, `README.md`, `docs/README.md`, `docs/DECISIONS.md`, PRD Commercial V1 v0.4.1 approved, UX IA v0.5 approved, `docs/database/ERD.md` v0.2, `docs/TECHNICAL-DEBT.md`, `docs/discovery-m1.md`, `Figma/brand/DESIGN.md`, tokens và reference T01/T02/T05 hiện có. T01 E2 là Golden Reference. Checkout hiện có reference E2/T01; không thấy asset T02/T05 riêng. Dùng flow IA và yêu cầu Compact List của chủ dự án, không tuyên bố các màn chưa có đã được duyệt visual. Không dùng Stitch/Figma và không mở thiết kế mới.

Đọc `packages/contracts/src/discovery.ts`, `packages/contracts/src/index.ts`, API routes thực tế và feature Identity để theo conventions. Không đoán endpoint/body/response/business rules.

## Phạm vi

Traveler: T01 Trang chủ Khám phá; T02 Search/filters với Compact List mặc định trên mobile, grid/map là chế độ phụ; map view thật; T05 chi tiết place/experience/event dùng layout tái sử dụng. Guest được khám phá không login.

Admin: Catalog tối thiểu để xem, tạo, sửa nội dung, quản lý/review nguồn, xác minh, publish/unpublish và xem feedback/audit cần thiết. Không mở Admin Dashboard hoặc Admin Operations ngoài Catalog. Dùng `local_admin` hiện có, không thêm role hay quyền từ client.

Chỉ sửa `client/` và frontend tests liên quan. Không tự sửa `server/`, migrations, seed, shared contracts, root config hoặc backend docs. Nếu API/dữ liệu thiếu, báo blocker cụ thể cho Codex. Không triển khai AI Planner, Rewards, Partner Portal, voucher hay Dấu ấn giả. Không mở milestone khác.

## Thiết kế và kiến trúc frontend

E2 — River Night Weekend, logo G và semantic tokens hiện có; visual-first editorial discovery, hiện đại và chuyên nghiệp. Tận dụng desktop, tránh cột hẹp gây khoảng trống lớn. Mobile có UX chạm riêng. Không tự phối màu/font mới. Không dùng form CRUD thô làm toàn bộ trải nghiệm.

Tổ chức dưới `client/src/features/discover/` với `pages/`, `components/`, `api/`, `hooks/`, `utils/` khi có code thực sự cần. Pages điều phối/bố cục, components phục vụ UI, API layer gọi backend, hooks quản lý state/luồng dùng lại, utils cho logic thuần. Lấy Identity làm mẫu; giữ naming kebab-case/PascalCase. Không gom feature vào một TSX lớn, không rải file ở src root. Shared component chỉ khi nhiều feature dùng. Router ở `client/src/app/router.tsx`. Có thể đặt Admin Catalog trong feature phù hợp theo AGENTS khi có lý do thực tế, không tự tạo abstraction rỗng.

Tailwind CSS là cách styling chính, dùng theme/tokens ngữ nghĩa đã có. Hạn chế CSS tay; không tạo CSS riêng từng page/component khi Tailwind xử lý được, không SCSS, không hardcode lặp lại màu/spacing/type. CSS bổ sung chỉ cho global foundation/animation hoặc trường hợp Tailwind không phù hợp và phải giải thích. Có micro-interactions tinh tế, reduced motion, focus/keyboard/accessibility. Có loading, empty, failure/retry, offline-limited, permission denied, stale/version-conflict và feedback thành công rõ ràng.

## API đã triển khai

Public prefix `/api/v1/discovery`:

- `GET /metadata`: areas/categories/audiences.
- `GET /feed?area=can-tho[&audience=...]`: featured/today/weekend và quy tắc giải thích được.
- `GET /items`: search/filter/pagination.
- `GET /map`: cùng query, chỉ vị trí đã đối chiếu; phải tiếp tục pagination nếu còn.
- `GET /items/:id`: UUID detail; draft/không tồn tại trả 404.

Admin prefix `/api/v1/admin/catalog`:

- `GET/POST /items`.
- `GET/PUT /items/:id`.
- `POST /items/:id/sources`, `PUT /items/:id/sources/:sourceId`.
- `POST /items/:id/verify`, `/publish`, `/unpublish`.
- `GET /items/:id/audit?page=1`.

Đọc contracts và `docs/discovery-m1.md` để dùng đúng schema. `CatalogWrite` có kind/slug/title/summary/description/areaCode/categoryCodes/audienceCodes/address/location/price/schedule/website/phone/images/place/experience/event. Chính xác một subtype tương ứng kind, subtype khác null. Loại không đổi sau khi tạo.

Update dùng `{version,item}`; verify/publish/unpublish dùng `{version,reason}`. Source mutation dùng `SourceEvidenceWrite` có version của item. Mỗi response trả version mới. 409 phải tải lại/reconcile, không retry ghi mù. Nguồn `confirmed` cần rights permitted, rightsBasis, observedAt không ở tương lai, scopes và reviewNote có căn cứ. Tạo item với images rỗng → tạo nguồn → thêm ảnh gắn sourceId cùng item → đối chiếu nguồn theo revision mới → verify → publish. Chỉnh nội dung/nguồn đưa về draft/unverified. Nguồn rejected vẫn giữ để truy vết nhưng không dùng cho nội dung/ảnh.

Dùng cookie Identity qua Vite same-origin; JSON write cần Origin đúng web. Không lưu token client, không tin ownerId từ client. Login/Admin bootstrap đã có. Tài khoản Admin dành riêng local đã được Codex đăng ký, xác minh qua SMTP Mailpit và bootstrap bằng luồng Identity thật. Thông tin login nằm trong `.local/discovery-admin.json` (gitignored); chỉ đọc cục bộ để kiểm thử, không in vào báo cáo/log, không commit hoặc đưa vào screenshot. Không sửa quyền của tài khoản chủ dự án.

Query thật gồm `q`, `area`, `category`, `audience`, `kind`, `page`, `pageSize` (mặc định12, max50), `sort=recent|title|price_asc|soonest|distance`, `cost=unknown|free|known`, `minPrice/maxPrice`, `when=any|today|weekend|custom`, `from/to` ISO có offset, `eventState`, `latitude/longitude/radiusMeters`, `bbox=west,south,east,north`. Public mặc định loại event hết hạn/hủy; Admin mặc định xem tất cả. Search chưa bỏ dấu tiếng Việt. Filter giá dùng giao khoảng và loại unknown. Lịch today/weekend không đồng nghĩa đang mở cửa. `total/hasNextPage` thật; không giả pagination trên dữ liệu đã cắt.

Map cần thư viện/tile thật với attribution, không vẽ bản đồ giả. Backend trả điểm WGS84, distanceMeters đường chim bay và external directionsUrl; không có ETA/routing service. Chỉ xin GPS khi người dùng chủ động chọn Gần tôi, luôn có chọn vùng thủ công. Không xin notification bắt buộc. Không để lỗi tải map/ảnh chặn danh sách và detail.

## Dữ liệu và trung thực sản phẩm

Database local đã có migration 003 và 10 địa điểm Cần Thơ từ Wikidata CC0, 4 tọa độ nguồn P625, 4 ảnh Commons có giấy phép. Còn 6 địa điểm chưa có ảnh/tọa độ phù hợp thì xử lý state trung thực; không lấy ảnh nơi khác giả làm ảnh thật. Khi có ảnh, hiển thị tác giả, nguồn và link giấy phép; preserve CC BY-SA/Public domain.

Hiển thị nhãn **“Đã đối chiếu nguồn”** cho verification=verified. Seed xác minh dữ liệu nguồn mở, chưa phải khảo sát tại chỗ. Tất cả giá và giờ seed hiện unknown; không tự điền miễn phí, giá, rating, open-now, số suất, ETA hoặc thời gian sự kiện. Audience trống; không suy diễn nơi phù hợp trẻ em/gia đình. Kết quả today/weekend/audience có thể rỗng thật. Không mock nghiệp vụ trên client để làm đầy màn hình.

Featured rule là verified_recently_updated, không tài trợ hay độ phổ biến. DISC-06 sponsored và DISC-07 report/queue vẫn thuộc V1 nhưng chờ nghiệp vụ/module tiếp theo. CTA planner/voucher/shortlist/Dấu ấn/phản ánh chưa chạy phải xử lý trung thực, không toast thành công giả. Không tự thêm nghiệp vụ để lấp chỗ trống.

## Kiểm chứng và bàn giao

`npm run dev` dùng localhost web5181/API3000 (các tiến trình đang chạy có thể dùng lại sau kiểm tra health). Không chạy thêm API hoặc DB vào cổng trùng. Backend readiness `/api/v1/health/db`; API thực đã kiểm tra với PostgreSQL/PostGIS. Không chạy GitHub CI/CD.

Dùng browser kiểm tra mobile390, tablet768, desktop1440 và1920. Kiểm tra luồng Admin tạo nội dung có nguồn → review → verify → publish → Guest tìm/lọc → detail; trường hợp draft/403/409, sự kiện hết hạn, giá/giờ unknown và map lỗi. Dữ liệu kiểm thử tổng hợp chỉ dùng trong test database hoặc đánh dấu rõ là fixture kiểm thử local và unpublish sau thử; không trình bày chúng như catalog thật. Có thể dùng các nguồn thật đã được kiểm tra để thử flow, không bịa hoạt động thương mại. Kiểm tra hồi quy đăng ký/login/recovery/hồ sơ/đổi mật khẩu Identity.

Chạy `npm run typecheck`, `npm run lint`, `npm run build`, frontend tests phù hợp. Backend tests chỉ khi cần và với database test riêng; không reset PostgreSQL. Báo cáo tiếng Việt, URL localhost, screenshots theo viewport và checklist chủ dự án nghiệm thu trên client. Nêu rõ phần chưa chạy/thiếu dữ liệu. **Không commit hoặc push frontend trước khi chủ dự án nghiệm thu. Dừng sau khi hoàn thành frontend Discovery.**
