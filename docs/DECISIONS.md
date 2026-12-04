# GoEase · Decision log

## Quyết định đã xác nhận

| Quyết định                                                                                                                                                                        | Nguồn xác nhận                                                                                                       |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| Commercial V1 PRD v0.4.1 là nguồn nghiệp vụ. UX IA v0.5 là nguồn điều hướng và user flow. v0.4.1 đồng bộ tên hiển thị của gamification.                                           | Chủ dự án cung cấp hai bản đã duyệt. [PRD §0][prd], [IA §0][ia]. Xem mục mâu thuẫn bên dưới về trạng thái từng phần. |
| **DEC-01, DEC-02.** Cần Thơ là thị trường đầu tiên, ưu tiên người địa phương tìm trải nghiệm cuối tuần. Khách từ xa dùng chung nền tảng. Mở rộng vùng theo chất lượng nguồn cung. | [PRD §0.1][prd], [IA §0][ia]                                                                                         |
| **DEC-03.** Phạm vi UX/UI cho phép thay toàn bộ giao diện. Việc thay backend hoặc database cần quyết định riêng.                                                                  | [PRD §0.1][prd], [IA §0][ia]                                                                                         |
| **DEC-04.** Mục tiêu là khả năng tạo doanh thu và lợi nhuận thực tế. Cơ chế thu phí vẫn thuộc các quyết định mở.                                                                  | [PRD §0.1][prd]                                                                                                      |
| **DEC-06, Q09 (tên).** Tên hiển thị là **Dấu ấn**. V1 không có ví điểm quy đổi tiền.                                                                                              | [PRD §0.1 và §13][prd], [IA §0][ia]                                                                                  |
| **Q09 (visual).** Concept đã chọn là **E2 — River Night Weekend**. Logo là **G dẫn đường**, bản tinh chỉnh mới nhất.                                                              | Chủ dự án xác nhận trong Brand Freeze. [Báo cáo bàn giao](../Figma/brand/HANDOFF-REPORT.md)                          |
| Chiến lược ra mắt yêu cầu hoàn thành các luồng Commercial V1 đã chọn và closed beta/UAT trước public marketing diện rộng.                                                         | [PRD §0][prd]                                                                                                        |
| **M0 / Task 01.** Chuyển sang Lean Solo Development. Tạm dừng thiết kế thêm trên Stitch và Figma. Phát triển từ PRD, IA, Brand Foundation E2 và các màn hình đã được duyệt.           | Chỉ đạo của chủ dự án trong yêu cầu M0 / Task 01.                                                                       |
| **Traveler shell.** Bốn mục theo thứ tự **Khám phá · Đi chơi · Dấu ấn · Tôi** được xác nhận cho foundation responsive.                                                             | Chủ dự án chỉ định trong phạm vi M0 / Task 01, mục 8. [IA §2.1][ia], [PRD §4.1][prd].                                    |

### PostgreSQL cho GoEase Clean Rebuild

Ngày 26/11/2026, chủ dự án quyết định dùng **PostgreSQL** làm cơ sở dữ liệu chính của Clean Rebuild, thay cho MongoDB. **PostGIS** phục vụ các nghiệp vụ địa lý. Dùng **JSONB** khi dữ liệu cần cấu trúc linh hoạt. Chủ dự án chọn **DBeaver** làm công cụ quản trị PostgreSQL trong yêu cầu **M0.03 — Database Architecture & ERD Design**. Phát triển local trên localhost.

GoEase là nền tảng Local Discovery & Experience B2B2C. Quan hệ giữa người dùng, địa điểm, đối tác, thử thách, Dấu ấn, voucher, redemption và đối soát cần tính toàn vẹn dữ liệu và khả năng bảo trì lâu dài.

Stack đã chốt gồm React + Vite + TypeScript + Tailwind CSS, Express + TypeScript, PostgreSQL + PostGIS, kiến trúc Modular Monolith, npm và nhánh phát triển `nyan`. ERD và schema được dành cho task System Architecture & ERD. ORM còn chờ lựa chọn. Dữ liệu MongoDB legacy được bảo toàn.

Nguồn phê duyệt là yêu cầu **GoEase — Database Technology Decision** của chủ dự án. Các tham chiếu MongoDB trong PRD đã duyệt phản ánh phương án kỹ thuật tại thời điểm lập tài liệu. Quyết định này áp dụng cho Clean Rebuild và giữ nguyên phạm vi nghiệp vụ, tiêu chí nghiệm thu và UX đã duyệt.

### Quy trình Git cho phát triển solo

Chủ dự án chỉ định duy trì ba nhánh trong đợt rebuild. `nyan` là nhánh phát triển duy nhất, `develop` giữ baseline và `main` giữ đến giai đoạn release. Sau khi nghiệm thu từng task, rà soát diff, chạy kiểm tra local, commit đúng phạm vi, push lên `origin/nyan` và cập nhật tiến độ. PR từ `nyan` vào `develop` cần nghiệm thu toàn bộ phiên bản mới. Nguồn phê duyệt là yêu cầu **Simplify Solo Development Workflow** ngày 26/11/2026. [Quy trình Git](../AGENTS.md#git-workflow)

Chủ dự án đã nghiệm thu **M0 / Task 01 · Frontend Foundation** ngày 26/11/2026 trong cuộc trao đổi thiết lập workflow mới. [Phạm vi và kiểm tra M0](frontend-foundation.md)

## Trạng thái cần chủ dự án đối chiếu

Chủ dự án nghiệm thu M0.05A và yêu cầu commit/push lên nyan. Trong cùng trao đổi, chủ dự án chọn “Tạm bỏ bước OTP, đăng ký xong dùng ngay trên localhost”. Cờ GOEASE_LOCAL_SKIP_EMAIL_VERIFICATION chỉ áp dụng môi trường development/test với database và web origin local. Tài khoản tạo theo chế độ này vẫn có verified_at rỗng. Tắt cờ sẽ yêu cầu xác minh email cho cả login và phiên đang tồn tại của tài khoản chưa xác minh.

Ngày 28/11/2026, chủ dự án giao M0.05A triển khai Traveler email/password, OTP, session, audit và bootstrap Admin local. Nguồn phê duyệt là yêu cầu “GOEASE — M0.05A: IDENTITY & ACCESS CORE”. Các phần Google OAuth, recovery đầy đủ, consent/xóa/xuất dữ liệu và sở thích tiếp tục nằm trong Commercial V1, dự kiến ở M0.05B. Chi tiết và thông số local đề xuất nằm trong [Identity Core](identity-core.md).

| Mục                                           | Bằng chứng                                                                                                                                                                                                   | Cần xác nhận                                                                                                                                                                   |
| --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Phạm vi Commercial V1, **DEC-09**             | [PRD][prd] ghi `APPROVED SCOPE` và có approval record, nhưng §0.1 vẫn ghi `PENDING` đối với phê duyệt toàn bộ danh mục chức năng.                                                                            | Xác nhận phạm vi chính xác áp dụng cho DEC-09 và đồng bộ trạng thái ở phiên bản kế tiếp.                                                                                       |
| Cấu trúc Partner/Admin và trạng thái trong tài liệu nguồn | [IA][ia] §0 và [PRD][prd] §4.1 ghi `PROPOSED` cho điều hướng Traveler bốn mục. M0 / Task 01 đã xác nhận phần shell. IA §0 vẫn ghi `PROPOSED` về tách không gian làm việc Partner/Admin. | Đồng bộ trạng thái Traveler ở phiên bản nguồn tiếp theo. Chờ chủ dự án chốt riêng cấu trúc Partner/Admin. |
| Ghi chú phê duyệt và phạm vi visual của IA    | Đầu [IA][ia] ghi `IA APPROVED`, trong khi cuối tệp vẫn ghi `Owner review required`. Đầu IA cũng ghi wireframe và visual đang chờ. PRD Q09 còn nhắc hướng “Contemporary Mekong Weekend” và việc chọn concept. | Đồng bộ ghi chú phê duyệt trong lần cập nhật chính thức. Brand Freeze đã xác nhận E2 và logo G. Trạng thái wireframe và visual của các màn còn lại vẫn cần chủ dự án xác nhận. |

## Câu hỏi nghiệp vụ còn mở

[PRD §13][prd] giữ nguyên các câu hỏi sau. Ghi câu trả lời và nguồn phê duyệt vào log khi có quyết định.

| ID      | Nội dung đang mở                                                                                              |
| ------- | ------------------------------------------------------------------------------------------------------------- |
| Q01–Q02 | Loại đối tác pilot, khu vực Cần Thơ, nguồn dữ liệu và người xác minh địa điểm.                                |
| Q03–Q04 | Sự kiện hoặc mô hình thu phí, tài trợ voucher, tổn thất gian lận và hạn mức.                                  |
| Q05–Q06 | Cơ chế xác minh tại đối tác và phạm vi chi nhánh và staff.                                                    |
| Q07–Q08 | Có xác nhận đặt suất trước hay chỉ dùng voucher, cùng chủ thể xử lý dispute/reversal, SLA hỗ trợ và đối soát. |
| Q10–Q12 | Pháp lý và thuế, người có quyền chốt scope/nghiệm thu và ngưỡng chất lượng, hiệu năng và ngân sách vận hành.  |

[PRD §0.1][prd] vẫn ghi **DEC-05 và DEC-07** là `PROPOSED`, **DEC-08** là `PENDING`. Các nhãn đó giữ nguyên cho đến khi có quyết định riêng.

[prd]: GoEase-Commercial-V1-PRD-v0.4.1-approved.md
[ia]: GoEase-UX-Information-Architecture-v0.5-approved.md

## M0.05B — Customer Account (28/11/2026)

Chủ dự án giao M0.05B: recovery qua email thật, Google khi được cấu hình, hồ sơ tối thiểu/sở thích tùy chọn, đổi mật khẩu; giữ PostgreSQL và kiến trúc hiện hành. Checkpoint M0.05A/refactor là `a38e7d4`, đã push trước task này. Phần local M0.05B được chủ dự án nghiệm thu ngày 30/11/2026 với phản hồi “okee passs r đó” sau bản sửa; Google runtime và Q10 vẫn PENDING.

Trong câu hỏi làm rõ Q10, chủ dự án trả lời **“Chưa có, giữ PENDING”**. Vì vậy chưa triển khai consent theo phiên bản chính sách, retention và xuất/xóa dữ liệu; không tạo ConsentRecord hoặc ngầm ghi nhận đồng ý. Không xin quyền GPS/push. Không thay đổi PRD.

Recovery vẫn gửi Mailpit thật dù bật bỏ OTP đăng ký local. Google không tự liên kết tài khoản có sẵn theo email: dùng mật khẩu/recovery cho tài khoản đó. Đây là lựa chọn triển khai bảo thủ để tránh chiếm đoạt tài khoản; linking chủ động chưa nằm trong task. Chi tiết nghiệm thu tại [M0.05B](identity-customer.md).

## Mật khẩu khi nghiệm thu — 30/11/2026

Chủ dự án yêu cầu “validate lại thành 6 ký tự ... cho dễ test”. Giới hạn hiện hành là 6–128 ký tự, đồng bộ đăng ký/login/recovery/đổi mật khẩu ở UI và API. Không đổi hash hoặc dữ liệu mật khẩu cũ. Chính sách trước release cần rà soát lại; chưa tự đặt cờ môi trường khác với yêu cầu.

## M1 Discovery backend và bàn giao — 30/11/2026

Nguồn phê duyệt: yêu cầu **GOEASE — M1 DISCOVERY: BACKEND IMPLEMENTATION & ANTIGRAVITY HANDOFF** do chủ dự án cung cấp trong chat. Chủ dự án giao Codex triển khai schema Discovery theo ERD v0.2, Admin Catalog, public feed/search/detail/map, shared contracts và seed có nguồn; tự kiểm chứng với PostgreSQL thật và hai subagent review. Yêu cầu này **cho phép commit/push backend lên origin/nyan sau verification, trước khi giao frontend**, không chờ nghiệm thu backend qua Postman/SQL/DBeaver. Frontend vẫn chờ chủ dự án nghiệm thu trước commit/push. Không tạo nhánh, PR, merge hoặc chạy CI/CD.

Phạm vi được chỉ định gồm Admin Catalog tối thiểu, T01/T02/T05 và map; không chốt toàn bộ cấu trúc Admin/Partner. T02 mobile dùng Compact List mặc định. E2/T01 là Golden Reference, tên Dấu ấn giữ nguyên. Không tự đóng các open decisions thương mại hoặc quyền riêng tư.

Triển khai dùng `pg`, migration SQL `003_discovery.sql`, 13 bảng có consumer thực tế. Publish yêu cầu bằng chứng hiện hành và quyền sử dụng; cập nhật nội dung/nguồn đưa về nháp để rà soát. Khóa version/transaction/audit request ID là lựa chọn kỹ thuật bảo vệ quy tắc đã giao, không thêm vai trò hoặc giao dịch thương mại. Seed local chỉ xác minh các facts nguồn mở và giấy phép được đối chiếu; nhãn UI **Đã đối chiếu nguồn**, không khẳng định khảo sát tại chỗ. [Contract, schema, mapping và giới hạn](discovery-m1.md).

Chủ dự án cũng chỉ đạo dùng kết nối quản trị DBeaver và sau đó cho phép xử lý đầy đủ quyền local để bật PostGIS. Kết nối DBeaver hiện có dùng role ứng dụng, nên setup sử dụng quyền quản trị Windows cho thao tác database local một lần; đã khôi phục cấu hình xác thực sau setup. Không thay quyền role ứng dụng, không reset Identity/MongoDB.

DISC-06 và DISC-07 tiếp tục nằm trong V1: sponsored placement chờ nghiệp vụ thương mại; phản ánh catalog/queue chờ SupportCase/Operations. Dữ liệu pilot, chủ thể vận hành/xác minh Q01–Q02 và các điều kiện release vẫn PENDING ngoài phần facts nguồn mở M1. [Prompt bàn giao](discovery-antigravity-handoff.md).

## Đóng M1 và giao M2.01 Outings — 30/11/2026

Nguồn phê duyệt: yêu cầu **GOEASE — CLOSE M1 & IMPLEMENT M2.01 OUTINGS** do chủ dự án đính kèm trong chat. Chủ dự án tạm chấp nhận giao diện Admin Layout/Catalog hiện tại để ưu tiên chức năng; thẩm mỹ sẽ refine sau, không redesign Admin trong task này. Cho phép Codex sửa lỗi chức năng/bảo mật/mất dữ liệu, review bằng subagents, chạy kiểm chứng rồi commit/push M1 lên `origin/nyan` và tự chuyển M2.01. Các yêu cầu PRD còn PENDING không được coi là đã hoàn thành khi đóng M1.

M2.01 được giao triển khai OUT-01–04: PostgreSQL/pg, versioned SQL cho Outing/OutingItem/phần ShareLink của Outing, contracts và backend có ownership, validation, concurrency và chia sẻ read-only. Nháp Guest được bảo toàn qua đăng nhập; không mở Trip/AI Planner, Dấu ấn, Rewards, booking, thanh toán hoặc nhóm đồng chỉnh sửa. Chủ dự án không nghiệm thu backend thủ công; Codex phải dùng subagents và integration tests PostgreSQL, commit/push và xác minh remote SHA trước khi dùng Computer Use giao Antigravity làm frontend. Frontend chỉ commit/push sau nghiệm thu riêng của chủ dự án. Dừng sau bàn giao thành công; không tạo branch/PR, không đụng main/develop, CI/CD hoặc Stitch/Figma.

M1 đóng chức năng tại `f5300d1dc40a8ce9485bf8b847a04b874da41229`; local và origin/nyan đã đối chiếu cùng SHA. [Kết quả final review](discovery-m1.md#final-review-và-đóng-m1--30112026).

Lựa chọn kỹ thuật M2.01 trong phạm vi đã giao: draft lưu backend 0–5, ready/share 1–5 theo ERD; nháp Guest chỉ client; PUT thay toàn bộ có version; UUID creation key theo owner chống lưu trùng; link snapshot allowlist, token random chỉ lưu hash, kiểm tra lại publication/catalog version khi đọc. Xóa khỏi danh sách dùng soft delete và thu hồi links, giữ receipt chống retry dựng lại kèo; chưa quyết định retention/purge theo Q10. Audit module có actor/time/reason/request ID.

Hạn link chi tiết ở ERD vẫn PENDING: implementation chỉ cung cấp cơ chế `expiresAt` tương lai do người tạo chọn rõ ràng và revoke, không tự chọn TTL/preset/mặc định vô hạn hoặc giới hạn nghiệp vụ. Public projection cho phép tên/thời gian/thứ tự và card catalog; private notes, owner PII và audit không được chia sẻ. Đây là cách thực thi OUT-02/AT-05 và yêu cầu hiện tại, không đóng các chính sách privacy/release còn mở. [Contract và giới hạn](outings-m2-01.md).

## M2.01 — Bảo vệ ngữ cảnh tài khoản khi tạo kèo — 30/11/2026

Nguồn phê duyệt: yêu cầu hiện tại của chủ dự án cho Antigravity 2.0 sửa các lỗi frontend M2.01 rồi Codex kiểm chứng độc lập, trong phạm vi sửa lỗi chức năng/bảo mật/mất dữ liệu đã giao. Kiểm tra browser với PostgreSQL trong schema test riêng xác nhận response `/auth/me` của tài khoản A có thể đến sau khi cookie đã đổi sang B; POST tiếp theo đã lưu nháp A vào tài khoản B. Đây là lỗi bảo vệ nháp riêng, không phải thay đổi nghiệp vụ hoặc phạm vi OUT-01–04.

Sửa kỹ thuật: riêng POST tạo kèo yêu cầu `X-GoEase-Expected-Account-Id` là UUID tài khoản đã gắn với nháp/pending receipt. Sau auth/Traveler/Origin checks, server so với session trước lookup receipt và mutation; thiếu/sai định dạng trả 400 `INVALID_INPUT`, không khớp trả 409 `ACCOUNT_CONTEXT_CHANGED`. Owner luôn từ session; header không cấp quyền hoặc chọn owner. Client giữ nháp và expected account trong scope gốc, không tự chuyển payload cũ sang tài khoản mới khi retry. Không đổi migration, creation hash, ownership, TTL hoặc các mục PENDING.

Hợp đồng tạo kèo nội bộ M2.01 được cập nhật đồng bộ backend/client/tests; consumer cũ thiếu header nhận 400 và phải bổ sung ngữ cảnh tài khoản. Lượt sửa này không bao gồm commit/push; nghiệm thu frontend và các điều kiện Git đã thống nhất vẫn áp dụng. Guard đã qua suite PostgreSQL riêng cùng toàn bộ backend regression: 49/49 PASS, 0 skip ngày 30/11/2026. [API, lỗi và verification](outings-m2-01.md).

## Checkpoint frontend trước khi hoàn tất nghiệm thu desktop — 01/12/2026

Sau khi nhận kết quả review và kiểm thử desktop, chủ dự án yêu cầu trong chat “commit & push code hiện tại lên nyan theo từng phase đi đã”. Yêu cầu áp dụng cho checkpoint đang review. Nghiệm thu giao diện và các lỗi còn mở được theo dõi ở [M2.01 Outings](outings-m2-01.md).

## M2.01 · Rủ bạn đi chơi và lời mời live · 01/12/2026

Nguồn phê duyệt là yêu cầu **GOEASE — M2.01 ENHANCEMENT: INVITE FRIENDS & LIVE OUTING** của chủ dự án. Với OUT-02, AT-05 và IA T10, hành động “Rủ bạn đi chơi” của chủ kèo đã lưu mở một lời mời chỉ đọc. Guest thấy bản công khai mới nhất đã lưu khi mở hoặc tải lại. Hành động lưu kèo riêng tư luôn cần thêm lựa chọn chủ động chia sẻ của chủ kèo mới cấp quyền lần đầu.

Theo §4.3 của yêu cầu, áp dụng mặc định **7 ngày** cho lời mời live vì chính sách trước đây chỉ yêu cầu thời điểm tương lai. Chủ kèo có thể chọn hạn khác, đổi hạn của lời mời còn hiệu lực và thu hồi. Một kèo có tối đa một lời mời live còn hiệu lực. Retry và lấy lại URL giữ nguyên hạn hiện tại. Kèo chuyển lại thành nháp hoặc bị xóa sẽ thu hồi lời mời live. Muốn chia sẻ lại cần cấp quyền mới với URL mới.

Snapshot đã phát hành tiếp tục dùng nội dung và hạn gốc. Client cũ mô tả rõ sự đồng ý chỉ áp dụng cho một bản chụp, nên endpoint tạo snapshot cũ vẫn phục vụ đúng hành động đó. Client mới dùng API lời mời cho mọi lần rủ bạn. Snapshot offline của Trip ở OUT-06/AT-19 thuộc luồng riêng. Chủ dự án cho phép commit/push backend sau hai vòng kiểm chứng độc lập và giao Antigravity làm frontend. [Contract và triển khai](outings-m2-01.md#rủ-bạn-đi-chơi).

## M2.02 · Lịch trình nhiều ngày

Chủ dự án giao Codex triển khai trọn luồng lập lịch thủ công cho chuyến Cần Thơ, chỉnh theo ngày, lưu, mở lại và chia sẻ theo trải nghiệm Rủ bạn đi chơi. Nhóm chính là khách từ nơi khác đến Cần Thơ. Tính năng có trong Đi chơi cho mọi Traveler và hỗ trợ chuẩn bị nháp trước khi đăng nhập.

Lời mời chuyến đi có hạn mặc định 7 ngày, chỉ đọc và cập nhật theo lịch trình mới nhất đã lưu. UI và API dùng dữ liệu Khám phá. Giới hạn kỹ thuật lượt đầu là 2–14 ngày và 10 điểm mỗi ngày để giới hạn kích thước bản lưu.

**Ghi chú cho lần phát triển kế tiếp:** AI tự xếp kèo. Phạm vi cụ thể và điều kiện gợi ý sẽ được chốt ở lượt đó. M2.02 thực hiện phần lập và chia sẻ lịch trình thủ công của OUT-05/UX-F07. [Hướng dẫn và API](trips-m2-02.md)

## W3 · Thử nghiệm đối tác và ưu đãi · 04/12/2026

Chủ dự án yêu cầu hoãn AI tự xếp kèo và “triển khai W3 trên môi trường test trước” trong khi chưa có đối tác. Cho phép chạy luồng UX-F04 và kiểm chứng UX-F05 bằng chủ thể, nhân viên và quyền lợi giả lập trong PostgreSQL test. Điều kiện để pilot thật theo PRD §12 vẫn là đối tác chấp thuận điều khoản và SOP xác minh.

Thông số mô phỏng gồm một voucher/tài khoản/ưu đãi xuyên các phiên bản, hạn mức tại đối tác và ưu đãi, lời mời theo email trong ứng dụng, phân quyền theo điểm, QR hoặc nhập mã, và tiếp tục tôn trọng voucher đã phát khi dừng phát mới. Các lựa chọn này dùng để nghiệm thu phần mềm. Q01–Q08 và cấu trúc portal vận hành chính thức tiếp tục chờ chủ dự án và đối tác thật. [Luồng, tài khoản và phạm vi W3 test](rewards-w3-test.md)
