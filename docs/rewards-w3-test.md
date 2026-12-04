# W3 · Đối tác và ưu đãi trên môi trường test

Bản nghiệm thu chạy trên PostgreSQL/PostGIS local, với tài khoản GoEase và phiên đăng nhập thật trong schema test. Đối tác Xưởng Gốm Bờ Sông, địa điểm, quyền lợi và hạn mức đều là dữ liệu minh họa. Các mã chỉ có giá trị trong bản test.

## Mở bản thử

- [Ưu đãi](http://127.0.0.1:5293/uu-dai) cho phép duyệt danh sách trước khi đăng nhập. Nhận voucher rồi mở [Quà của tôi](http://127.0.0.1:5293/qua-cua-toi) để xem mã, QR, hạn và điều kiện.
- [Khu đối tác](http://127.0.0.1:5293/doi-tac) hiển thị thao tác theo tài khoản. Dùng cửa sổ riêng hoặc đăng xuất để đổi vai. Mật khẩu fixture là `GoEase-W3-Test`.

| Vai trò | Email fixture | Thao tác nghiệm thu |
| --- | --- | --- |
| Quản lý điểm Ninh Kiều | `w3-manager@example.test` | Đề xuất ưu đãi với quyền lợi, bên tài trợ, điều kiện, hạn mức và thời gian. |
| Admin | `w3-admin@example.test` | Xem các điều khoản, nhập lý do và duyệt phát hành. Có thể thử ngay với đề xuất **Vẽ màu trên gốm** đã có sẵn. |
| Traveler | `w3-traveler@example.test` | Nhận voucher. **Trải nghiệm làm gốm** đã phát hành để có thể thử ngay. |
| Nhân viên Ninh Kiều | `w3-staff@example.test` | Nhập mã hoặc chụp/chọn ảnh QR, kiểm tra quyền lợi và địa điểm, rồi xác nhận sử dụng. |
| Nhân viên thứ hai | `w3-staff2@example.test` | Thử lại mã tại cùng điểm sau khi nhân viên đầu tiên xác nhận. |
| Nhân viên Cái Răng | `w3-outside@example.test` | Thử mã dành cho Ninh Kiều ở quầy Cái Răng. |
| Tài khoản chưa được phân quyền | `w3-other@example.test` | Dùng để nhận lời mời quản lý hoặc nhân viên. |

Để thử từ đầu, Admin xác minh một đối tác mẫu, nhập điểm bán và email quản lý. Người nhận đăng nhập đúng email đã xác minh rồi chấp nhận lời mời trong Khu đối tác. Quản lý mời nhân viên theo cách tương tự và có thể dừng quyền tại điểm. Lời mời nằm trong ứng dụng.

## Cách chạy lại

Đặt `GOEASE_TEST_DATABASE_URL` trong môi trường chạy, trỏ tới PostgreSQL local có database hậu tố `_test` và PostGIS đã cài trong `public`. Từ root chạy `npm run dev:w3:test`. Runner mở Vite tại 127.0.0.1:5293 và API loopback tại cổng 3093, tạo schema riêng `w3_preview_v1`, áp dụng migrations và khởi tạo fixture một lần. Dữ liệu nghiệm thu được giữ qua các lần khởi động. Fixture ưu đãi có hạn 30 ngày kể từ lần tạo đầu tiên. Quản lý có thể gửi phiên bản mới với thời gian mới.

API chính chạy qua `npm run dev` hoặc `npm start` của server giữ W3 đóng. Router giao diện W3 chỉ được bật trong Vite dev với `VITE_W3_TEST=true`. Test browser và integration tạo schema ngẫu nhiên riêng cho mỗi suite. Các bộ test không dùng schema nghiệm thu.

## Hợp đồng và dữ liệu

Các endpoint dưới đây có tiền tố `/api/v1/rewards`. POST dùng JSON, Origin của web và header `X-GoEase-Expected-Account-Id` khớp phiên đăng nhập. Quyền được tra phía server. [Schema request và response](../packages/contracts/src/rewards.ts)

| Endpoint | Quyền và kết quả |
| --- | --- |
| GET /offers | Công khai các phiên bản đã phát hành, đang trong khung giờ hiệu lực, cùng số lượt khả dụng. |
| GET /workspace | Lời mời và công việc theo quyền. Admin xem các điểm bán đã xác minh và đề xuất. Staff xem lịch sử thuộc phân quyền của mình. |
| POST /partners | Admin xác minh chủ thể, điểm bán, hạn mức và gửi lời mời quản lý đầu tiên. |
| POST /invitations/:id/accept, POST /staff, POST /staff/:id/disable | Chấp nhận theo đúng email, mời nhân viên hoặc dừng phân quyền tại đúng điểm. |
| POST /offers, POST /offers/:id/review | Quản lý đề xuất điều khoản. Admin duyệt phát hành hoặc tạm dừng và ghi lý do. Sửa điều khoản tạo phiên bản chờ duyệt. |
| POST /offers/:id/claim, GET /wallet | Mỗi tài khoản nhận tối đa một voucher cho cùng ưu đãi qua các phiên bản. Retry trả lại phiếu đã phát. Ví chỉ đọc của chính chủ. |
| POST /vouchers/check, POST /redemptions | Nhân viên kiểm tra mã tại quầy trước khi xác nhận. Server kiểm tra lại phiên, quyền theo điểm, hạn và trạng thái trong transaction. |
| GET /venues/:venueId/redemptions/:id | Tra kết quả bằng operation ID của chính nhân viên, kể cả sau khi mất phản hồi và tải lại. |

Migration `007_rewards.sql` thêm đối tác, điểm bán, lời mời/phân quyền, các phiên bản điều khoản, voucher, lượt xác minh và audit. Mỗi voucher tham chiếu điều khoản đã phát. Khóa đối tác tuần tự hóa phát voucher theo hạn mức toàn đối tác và ưu đãi. Khóa voucher cùng unique index cho phép đúng một lượt đổi thành công. Nhận voucher, đổi voucher và doanh thu là ba sự kiện riêng.

Trong bản test, tạm dừng ngăn phát mới. Voucher đã phát vẫn dùng theo điều khoản và hạn cũ. Mã QR chứa đúng mã voucher và được xử lý trên thiết bị. Khi chưa nhận kết quả, staff có thể thử lại cùng operation ID hoặc tra kết quả sau refresh. Trình duyệt chỉ lưu ID của lần xác nhận đang chờ theo tài khoản và điểm bán trong tab.

## Kiểm chứng

Chạy `npm test` với PostgreSQL test + Mailpit, `npm run test:e2e:rewards` với Edge, `npm run typecheck`, `npm run lint` và `npm run build`. Suite W3 kiểm tra luồng mời/phân quyền, duyệt, race phát/đổi mã, cách ly tài khoản và venue, hết hạn, thay điều khoản và khôi phục khi mất phản hồi. Browser đọc ảnh QR thật từ voucher. Thử camera tại quầy và xác nhận SOP với đối tác thật thuộc nghiệm thu pilot.

Các quyết định về đối tác pilot, nguồn tài trợ thực tế, hạn mức, POS, thẩm quyền xử lý tranh chấp và đối soát tiếp tục theo PRD. W4 chịu trách nhiệm support/reversal và Dấu ấn, W5 chịu trách nhiệm tính phí và đối soát. [Decision log](DECISIONS.md) · [ERD](database/ERD.md)

Ngày 04/12/2026, backend đạt 59/59 tests trên PostgreSQL test và Mailpit, không có test bị bỏ qua. Edge đạt 31/31 bài gồm 2 W3, 21 shell/Đi chơi/Khám phá, 3 Identity và 5 Discovery. Hai bài hành trình Identity đã được đồng bộ với tab Hồ sơ, Sở thích và Bảo mật hiện hành. Typecheck, lint, clean build và kiểm tra dependency graph đều đạt. Vite còn cảnh báo kích thước bundle chính trên 500 kB.

Đã chạy migration bằng CLI source và CLI compiled trên cùng schema test mới, sau đó kiểm tra API development và production build khởi động được với W3 đóng. Bản nghiệm thu riêng phục vụ được các màn hình guest, quản lý, admin và nhân viên ở kích thước 390, 1440 và 1920 px.

## Checkpoint W3

- Backend, contracts và migration 007 ở `70407b5`.
- Giao diện, runner nghiệm thu và kiểm thử trình duyệt ở `1cb4493`.
