# M2.02 · Lịch trình nhiều ngày

Trong **Đi chơi → Chuyến nhiều ngày → Lập lịch trình**, người dùng chọn ngày khởi hành và thêm địa điểm hoặc trải nghiệm Cần Thơ từ Khám phá. Có thể thêm ngày, đổi thứ tự điểm trong từng ngày, đặt giờ ghé theo giờ Việt Nam và lưu bản còn trống. Phiên bản này hỗ trợ 2–14 ngày và tối đa 10 điểm mỗi ngày. Có thể dùng lại một điểm vào ngày khác. Khách có thể bắt đầu lập lịch rồi đăng nhập để lưu vào tài khoản. **Chuyến nhiều ngày** liệt kê các chuyến đã lưu của tài khoản hiện tại.

## Xem chuyến đã lưu

Sau khi lưu, GoEase mở trang chi tiết để xem toàn bộ lịch theo ngày. Từ danh sách chuyến đã lưu, chọn một chuyến để mở lại trang này. **Chỉnh sửa lịch trình** mở trình chỉnh sửa riêng.

Trang chi tiết dùng toàn bộ chiều rộng khung GoEase. Trên desktop, mỗi hàng có hai ngày theo thứ tự lịch trình. Trên mobile, các ngày xếp dọc.

## Lời mời

Sau khi lưu một chuyến có điểm công khai, chọn **Rủ bạn cùng đi → Bật lời mời**. Chủ chuyến có thể sao chép đường dẫn, chia sẻ qua thiết bị tương thích, hiển thị mã QR và tải thiệp PNG tóm tắt theo ngày. Lời mời chỉ đọc, mặc định 7 ngày và có thể đổi hạn, thu hồi hoặc lấy lại cùng URL. Người nhận xem trên trình duyệt và thấy bản mới nhất khi mở lại. Điểm bị gỡ xuất bản chỉ hiện trạng thái không còn công khai. Thiệp PNG giữ bản tóm tắt tại thời điểm tải.

Các yêu cầu OUT-04, OUT-05 và UX-F07 được triển khai phần lập thủ công, sửa, lưu, mở lại và chia sẻ. Giờ ghé do người dùng nhập. Khách tự kiểm tra giờ mở cửa, chi phí và thời gian di chuyển. Gợi ý tự động và trình đọc offline là các phần riêng của roadmap.

## API và dữ liệu

Chạy migration `006_trips.sql` bằng runner hiện hành. API dùng `GOEASE_INVITATION_KEY` đã cấu hình cho lời mời M2.01 và namespace HMAC riêng cho Trip. Hãy giữ khóa ổn định giữa các lần chạy.

| Endpoint dưới `/api/v1` | Request và kết quả |
| --- | --- |
| `GET /trips?page=1` | Danh sách chuyến theo tài khoản, 12 mục/trang và `hasNextPage`. |
| `POST /trips` | `{requestId, trip}`, bắt buộc `X-GoEase-Expected-Account-Id` khớp phiên. `trip` có `title`, `startDate` (YYYY-MM-DD) và `days`, một mảng theo thứ tự ngày. Mỗi ngày gồm các `{catalogItemId,time}` với giờ HH:mm hoặc null. Cùng tài khoản, requestId và nội dung trả về cùng chuyến. |
| `GET /trips/:id` | Lịch trình hiện tại, version và metadata lời mời đang hoạt động nếu có. |
| `PUT /trips/:id` | `{version,trip}`. Mỗi lần lưu có phiên bản mới. Version cũ nhận 409. |
| `DELETE /trips/:id` | `{version}`. Xóa khỏi danh sách và thu hồi lời mời trong cùng giao dịch. |
| `PUT /trips/:id/invitation` | `{version,expectedShareId}`. Null cấp lời mời theo yêu cầu rõ ràng. ID hiện hành chỉ khôi phục URL của đúng lời mời đó. |
| `PATCH /trips/:id/invitation/:shareId` | `{expiresAt}`. Đổi hạn của lời mời đang hiệu lực, giữ nguyên URL. |
| `DELETE /trips/:id/invitation/:shareId` | `{}`. Thu hồi theo ID. |
| `GET /shared/trips/invitation` | `Authorization: Bearer <token>` từ fragment của `/chia-se/chuyen-di#<token>`. Không cần phiên đăng nhập. Token hết hạn, bị thu hồi hoặc chuyến bị xóa nhận 404. |

Các schema runtime nằm trong `packages/contracts/src/trips.ts`. Mỗi Trip có bản hiện hành trỏ tới một TripRevision thuộc cùng chuyến, phiên bản lưu chứa ngày khởi hành và mảng điểm theo ngày. ShareLink ràng buộc chỉ một đích Trip hoặc Outing. PostgreSQL lưu hash của token; backend kiểm tra owner, version, phạm vi chia sẻ và trạng thái hết hạn/thu hồi. Mỗi lần truy cập chỉ đọc dữ liệu catalog đang công khai và đánh dấu phản hồi `no-store`. Xóa giữ bản ghi kỹ thuật để chống retry tạo lại, phù hợp cách xử lý của M2.01.

## Xác minh

`node .local/run-test-env.mjs test` trên máy phát triển hoặc `npm test` với `GOEASE_TEST_DATABASE_URL` trỏ tới database local hậu tố `_test` kiểm tra tạo lại an toàn, quyền sở hữu, tranh chấp lưu, công khai đúng bản mới, hết hạn, thu hồi và tương thích với link kèo cũ. Mỗi suite dùng schema test riêng.

- PostgreSQL/PostGIS và SMTP local đạt 52/52, không bỏ qua. Migration 006 bảo toàn link snapshot và ledger cũ. Migration và seed chạy lại từ bản build thành công.
- Bộ hồi quy Playwright hiện có đạt 20/20. Kiểm tra riêng trên Edge với PostgreSQL thật qua các bước nháp khách → đăng nhập → lưu và mở lại → tải PNG, hiện QR, sao chép và lấy lại link → lưu bản sửa → khách tải lại → thu hồi. Ảnh local ở `test-results/m202-trips/`.
- Typecheck, lint và build đạt. Vite vẫn báo cảnh báo kích thước bundle chính.

## Checkpoint ngày 04/12/2026

- Backend, contracts và migration 006 ở `94d34bf`.
- Giao diện lập lịch và chia sẻ trong Đi chơi ở `5cdec08`.
- Trang chi tiết chuyến đã lưu, luồng chỉnh sửa riêng và kiểm thử hồi quy ở `3ec9b21`.
