# GOEASE — M2.01 OUTINGS FRONTEND

Backend M2.01 đã được Codex kiểm chứng và push lên origin/nyan trước khi gửi prompt này. Codex sẽ nêu SHA đã đối chiếu remote ở đầu tin nhắn bàn giao. Làm trong repository `C:\Users\LENOVO\OneDrive\Desktop\FPT\Ky-7\goease-pwa`, chỉ nhánh `nyan`. Không tạo branch/PR, không đụng main/develop, CI/CD hoặc Stitch/Figma.

Đọc `AGENTS.md`, `README.md`, `docs/README.md`, `docs/DECISIONS.md`, PRD v0.4.1 (OUT-01–04, AT-04/05), IA v0.5 (T08–T10, UX-F01/F02), `Figma/brand/DESIGN.md`, `docs/outings-m2-01.md` và **contracts/backend thực tế**. PRD/IA giữ các mục PENDING; không tự chốt chúng. Không bắt đầu M2.02 AI Planner, Trip nhiều ngày, Dấu ấn, Rewards, chat/vote/co-edit, booking hoặc thanh toán.

## Phạm vi cần triển khai

- Tab **Đi chơi**: danh sách kèo của tài khoản, nháp đang tạo, tạo/sửa/xem lại/xóa khỏi danh sách; phân biệt rõ kèo ngắn với chuyến đi nhiều ngày, không tạo UI Planner giả.
- Thêm địa điểm/trải nghiệm từ Discovery thật, tối đa 5 lựa chọn; không trùng UUID; xóa/sắp xếp, giữ thứ tự/note khi đi lại giữa các màn; đặt tên và thời gian dự kiến.
- Guest được tạo nháp không cần login. Lưu client qua refresh/navigation và bước đăng nhập; giải thích trước khi yêu cầu account để lưu đồng bộ/chia sẻ. Sau login Traveler quay lại đúng nháp, không đưa người dùng về Tôi rồi mất ý định. Chỉ chỉnh điểm tích hợp return-to của Identity nếu cần, kiểm tra đường dẫn nội bộ an toàn và giữ Admin redirect `/admin`.
- Traveler lưu kèo, mở lại đúng account; loading/empty/error/retry/success/permission/stale states dùng được. Không xóa local draft khi request chưa xác nhận thành công. Đổi account không lộ nháp riêng của account trước.
- Xem kèo và tạo/copy link read-only; chọn rõ thời điểm hết hạn, xem danh sách link active/expired/revoked và thu hồi. Có xác nhận khi xóa kèo vì thao tác thu hồi mọi link.
- Trang public **`/chia-se/keo/:token`** không yêu cầu login, chỉ đọc được response public. Route phải hoạt động độc lập với guard Admin/Traveler; người có link không cần đổi role để xem. Link không hợp lệ/hết hạn/thu hồi có trạng thái rõ.

## Contracts phải dùng đúng

`@goease/contracts` export toàn bộ schemas/types Outings từ `packages/contracts/src/outings.ts`. Dùng shared API client/conventions hiện tại, cookie same-origin; không lưu session token vào localStorage, không tự tạo ownerId/role và không mock dữ liệu nghiệp vụ.

| API | Payload / chú ý |
| --- | --- |
| GET `/api/v1/outings?page=1&pageSize=12` | `{items,total,page,pageSize,hasNextPage}`, optional `status=draft/ready`. |
| POST `/api/v1/outings` | Header `X-GoEase-Expected-Account-Id` là UUID tài khoản gắn với nháp/receipt; body `{clientRequestId:uuid,outing:{title,proposedTime,status,items:[{catalogItemId,note}]}}`. Response 201/200 `data:{outing,replayed}`. |
| GET/PUT `/api/v1/outings/:id` | PUT `{version,outing}` thay toàn bộ. GET/PUT trả Outing gồm version, items có position, availability và catalog card. |
| DELETE `/api/v1/outings/:id` | JSON `{version}`, trả `{deleted:true}`. |
| GET `/api/v1/outings/:id/share-links` | Metadata có phân trang; không có token/URL cũ. |
| POST `/api/v1/outings/:id/share-links` | `{version,expiresAt}` → `{share,token,sharePath}`; sharePath là đường dẫn public nêu trên. |
| DELETE `/api/v1/outings/:id/share-links/:shareId` | JSON body `{}`, trả `{revoked:true}`. |
| GET `/api/v1/shared/outings/:token` | Không login; PublicOuting allowlist, không owner/private notes. |

Tên 1–120 ký tự; note null hoặc tối đa 500; proposedTime null hoặc ISO có offset. UI nhập/hiển thị giờ Việt Nam; không dựa vào timezone máy nếu khác Asia/Ho_Chi_Minh. Draft cho phép 0–5; ready cần 1–5. Khi lưu kèo có lựa chọn để dùng/chia sẻ, gửi ready; bản rỗng gửi draft. Không thêm editor trạng thái phức tạp. Card catalog null/unavailable phải có placeholder trung thực, cho xóa lựa chọn; không dùng ảnh/tên cũ đã bị rút để giả là vẫn public. Chi tiết item xem lại qua Discovery.

Create retry phải giữ **cùng clientRequestId và payload đã gửi**, kể cả timeout hoặc login giữa chừng. Giữ expected account theo scope gốc của nháp/receipt; 409 `ACCOUNT_CONTEXT_CHANGED` phải giữ nháp và kiểm tra lại phiên, không tự chuyển payload sang account mới. Server trả kèo hiện tại khi replay, không ghi đè. Nếu đã sửa nháp sau lần gửi chưa rõ kết quả, phải đối chiếu lần lưu đó trước khi tạo key mới. 409 CONFLICT khi PUT: giữ local edits, tải bản server để người dùng đối chiếu; không retry ghi mù. 410 OUTING_REMOVED: không tự tái tạo kèo đã xóa. Mọi lỗi giữ nháp và chỉ báo thành công khi có response hợp lệ.

Link share là bản chụp tên/thời gian/thứ tự ở lúc chia sẻ; sửa kèo không tự sửa link cũ. Giải thích bằng ngôn ngữ người dùng, cho tạo link mới và thu hồi link cũ. `expiresAt` **phải được người dùng chọn trong tương lai**, không tự đặt preset/TTL mặc định hoặc vô hạn; chính sách release chi tiết vẫn PENDING.

Raw URL chỉ trả một lần. Giữ link mới trong memory để copy/share sau response thành công; GET list không phục hồi URL. Sau reload/mất response, hiển thị metadata để thu hồi link không còn URL và chủ động tạo link mới. Không blind-retry tạo share, không tự copy undefined hoặc báo đã chia sẻ khi chưa có URL. Không gửi token vào log/analytics/error telemetry.

Public card chỉ có trường đã allowlist; private note/owner PII không bao giờ có trong share. Catalog bị thay đổi hoặc rút công khai sau khi share sẽ được backend che; không ghép dữ liệu private để lấp chỗ trống. Trang public đặt `no-referrer`, `noindex,nofollow` ở document; ảnh dùng `referrerPolicy="no-referrer"`, link ngoài `rel="noreferrer noopener"`. Header API không thay chính sách document. Không cache shared/private data vào service worker hoặc triển khai offline ở task này.

## UI/UX và cấu trúc

Kế thừa **E2 — River Night Weekend**, logo G và tokens hiện tại. UI hiện đại, trực quan, có cảm giác ứng dụng du lịch thực tế; ưu tiên ảnh địa điểm có nguồn, card dễ đọc, thao tác rõ. Tận dụng chiều rộng desktop, mobile có bố cục theo thiết bị. Có micro-interactions/animation hợp lý và hỗ trợ reduced motion. Không phơi bày tên API, token, version, schema hoặc thuật ngữ kỹ thuật trong UI.

Không redesign Discovery hoặc Admin ngoài nút/luồng thêm vào kèo cần tích hợp. Admin UI hiện được chủ dự án tạm chấp nhận, phần refine đã hoãn. Giữ các bản sửa M1 về bản đồ, source form, quyền truy cập và Identity.

Tạo feature `client/src/features/outings/`, dùng `pages/`, `components/`, `api/`, `hooks/`, `utils/` theo consumer thực. Routes tại `client/src/app/router.tsx`; Identity là mẫu cấu trúc. Không nhét feature vào một TSX lớn. Tailwind CSS là phương pháp chính, không SCSS/stylesheet riêng nếu Tailwind đáp ứng được, không hardcode bảng màu mới. Cross-feature helper chỉ đưa shared khi có nhiều consumer thật.

## Ranh giới và kiểm chứng

Không sửa backend, migrations, database application hoặc contracts để tự phát minh API. Không reset/xóa fixture/catalog/tài khoản hoặc seed nghiệp vụ giả. Nếu thiếu API/dữ liệu, báo blocker cụ thể cho Codex. Dùng dữ liệu Discovery thật hiện có; các trường thiếu ảnh/giá/lịch phải hiển thị trung thực.

Chạy typecheck/lint/build phù hợp, kiểm tra trực tiếp bằng browser desktop/mobile. **Không chạy build/typecheck ghi contracts/dist đồng thời với browser tests** vì Vite có thể reload giữa thao tác. Test fixture chỉ dùng schema riêng trong database `_test`; không publish catalog kiểm thử lên goease.

Checklist nghiệm thu client: Guest Discovery → thêm 3 lựa chọn → đổi thứ tự/xóa/sửa tên/ngày → quay lại/refresh vẫn còn → login → lưu → reload danh sách/xem lại → sửa → tạo link có hạn → mở incognito không login → không lộ note/account → thu hồi/hết hạn → không xem được. Kiểm tra account khác không xem/sửa, Admin vẫn về `/admin`, xử lý conflict/timeout không mất nội dung, unavailable catalog, empty/loading/error/retry, keyboard và reduced motion.

Báo cáo **tiếng Việt**, URL localhost (`http://localhost:5181`), screenshots desktop/mobile và checklist chủ dự án nghiệm thu. Nêu phần chưa kiểm chứng/blocker đúng thực tế. **Không commit hoặc push frontend trước khi chủ dự án nghiệm thu.** Chỉ hoàn thành frontend trong phạm vi trên; không tự bắt đầu milestone tiếp theo.
