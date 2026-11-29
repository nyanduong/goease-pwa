# Nợ kỹ thuật trước release

| Hạng mục | Trạng thái |
| --- | --- |
| GitHub CI/CD | Tạm hoãn đến trước release theo quyết định của chủ dự án. Trạng thái CI hiện tại không chặn thiết kế hoặc phát triển local. |
| Prettier baseline | Tạm hoãn xử lý đến trước release. Lần kiểm tra trước ghi nhận 16 file có cảnh báo. Trong đó, 15 lỗi tái hiện từ Git trước cleanup và mục còn lại là CRLF có sẵn của `package.json` trong checkout Windows. |

Tiếp tục chạy typecheck, lint, test và build local phù hợp với từng task.

## M1 Discovery — phần còn lại của V1

- Admin Layout/Catalog: chủ dự án tạm chấp nhận UI ngày 30/11/2026 để ưu tiên chức năng. Chất lượng thẩm mỹ chưa đạt kỳ vọng cuối cùng; refine ở task riêng, không chặn đóng M1 sau kiểm chứng chức năng. Giữ E2/logo G, không mở rộng scope Admin. Nguồn: yêu cầu “CLOSE M1 & IMPLEMENT M2.01 OUTINGS”.
- DISC-06: sponsored placement/nhãn cần căn cứ chiến dịch và duyệt thương mại. Backend M1 chưa tạo ranking tài trợ.
- DISC-07: phản ánh sai/hết hạn + queue/trạng thái cần SupportCase/Operations; vẫn thuộc V1, chưa triển khai trong M1.
- ADM-02/05: catalog thủ công đã có; import/dedup nâng cao và worker/enrichment monitoring chưa triển khai.
- Dữ liệu pilot cần owner chốt người vận hành/xác minh Q01–Q02. Seed nguồn mở chỉ có facts cơ bản, 4 tọa độ/4 ảnh; thiếu giá, giờ, nhóm đi cùng và sự kiện thực có lịch. Không bù bằng dữ liệu giả. Nguồn ảnh remote cần UI fallback/attribution.
- Search M1 chưa hỗ trợ bỏ dấu tiếng Việt; geometry bbox chưa hỗ trợ vượt kinh tuyến 180°. `today/weekend` là giao lịch theo ngày, không là open-now. Các giới hạn được ghi trong [tài liệu API](discovery-m1.md).
- Driver pg8 hiện đọc pgpass local; thư viện cảnh báo bỏ hỗ trợ pgpass trong pg9. Chưa nâng major hoặc đổi cơ chế credentials trong task này.
- Build cuối M1 đạt, Vite cảnh báo JS chunk 509.74 kB. Chưa thực hiện code splitting UI ngoài phạm vi backend; kiểm tra lại trong task frontend nếu thay bundle.

## M2.01 Outings — giới hạn còn theo dõi

- Frontend/guest draft/luồng login→lưu/share chưa được coi hoàn thành từ backend; Antigravity triển khai và chủ dự án nghiệm thu riêng.
- Chính sách release về TTL link, retention/purge và Q10 vẫn PENDING. Hiện expiresAt bắt buộc do người tạo chọn, không tự đặt default/max TTL; soft delete giữ receipt chống retry dựng lại kèo.
- Token share chỉ trả một lần vì DB chỉ giữ hash; frontend phải quản lý lost response/reload bằng metadata, revoke và chủ động tạo link mới, không blind-retry.
- OUT-05/06 (Trip/AI/offline) chưa triển khai trong M2.01. Không có offline share cache hoặc bảo đảm remote map tiles luôn sẵn sàng.

## Đóng Documentation Reset

Phạm vi cleanup đã hoàn thành theo kết quả kiểm tra đã ghi nhận tại hai mốc `8d31de7` và `24f17a0`.

- Các trạng thái phê duyệt mâu thuẫn và câu hỏi nghiệp vụ còn mở được theo dõi trong [DECISIONS.md](DECISIONS.md).
- Hai vị trí có địa chỉ email tài khoản cá nhân được ghi nhận để xử lý riêng. Một vị trí thuộc lịch sử của `docs/AI-PLANNER.md`, vị trí còn lại thuộc ghi chú vòng khảo sát Stitch.
