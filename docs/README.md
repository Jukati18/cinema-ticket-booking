# docs

Project documentation for the Cinema Ticket Booking System. Most documents are written in Markdown so they can be reviewed in Pull Requests.

## Folders

- `api/`: OpenAPI specification (generated from zod schemas; the first draft is written by hand), API conventions, booking state machine
- `architecture/`: architecture diagrams, SOA, CSR vs SSR comparison
- `database/`: ERD, table descriptions, indexes
- `meeting-notes/`: notes of team meetings, one file per meeting (`YYYY-MM-DD.md`)
- `planning/`: sprint plans, deadlines, and dependencies between tickets
- `report/`: final report content
- `requirements/`: use cases and user stories, one file per module
- `assets/`: exported images used by the documents

## planning/

- [Sprint 3 plan (v2)](planning/Ke_hoach_Sprint_3_Cinema_Ticket_Booking-v2.docx) covers the December 6–12, 2026 sprint, including the Jira ticket order and dependencies.

### SCRUM-39 giai đoạn 2 — chờ SCRUM-38 và SCRUM-36

- [ ] SCRUM-38 tạo được booking cho guest và customer, lưu `bookings.user_id` cho customer.
- [ ] SCRUM-36 xác nhận thanh toán trong Core và phát hành vé trước khi gửi email. Thêm link hai PR phụ thuộc ở đây khi có.
- [ ] Ghi một tác vụ gửi duy nhất theo booking trong transaction xác nhận. Worker gửi sau commit, lưu trạng thái và thử lại lỗi tạm thời sau 30 giây, 2 phút và 10 phút. Lỗi mail giữ nguyên booking đã xác nhận.
- [ ] Chạy Docker Compose và kiểm tra email QR trong Mailpit, lịch sử của customer, webhook lặp, thanh toán thất bại hoặc trễ hạn, và trường hợp retry hết lượt.

Giai đoạn 1 cung cấp API lịch sử, kiểm thử lịch sử cho SCRUM-40 và hỗ trợ QR ở Notification. Đóng SCRUM-39 sau khi giai đoạn 2 qua kiểm thử tích hợp.

## requirements/

Each module file contains the use cases and user stories of that module. Use cases are written at one of two levels:

- **Detailed:** preconditions, main steps, error branches, postconditions, related tables and columns.
- **Listed:** ID, name, actor, module, related tables and columns. A listed use case can be upgraded to detailed at any time.

| File | Owner | Use cases | User stories |
|---|---|---|---|
| `UC06.docx` | Project team | UC06 | See document |
| `UC09.docx` | Project team | UC09 - Register | See document |
| `UC10.docx` | Project team | UC10 - Login | See document |
| `SCRUM-19_Authentication_Notification_Reporting_Check-in_Use_Cases_User_Stories.docx` | Project team | Authentication, notification, reporting and check-in | See document |
| [admin-operation.md](requirements/admin-operation.md) | Phan Thành Lộc (M5) | UC14, UC17 (UI data: UC13, UC15, UC16, UC18–UC21) | US22, US26 |

Templates are in `requirements/templates/`. Use them for every new use case and user story.
