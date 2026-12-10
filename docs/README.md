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

### SCRUM-39 giai đoạn 2 — email vé sau thanh toán

- [SCRUM-38](https://github.com/Jukati18/cinema-ticket-booking/pull/19) cung cấp API đặt vé và gắn `bookings.user_id` cho customer. [SCRUM-36](https://github.com/Jukati18/cinema-ticket-booking/pull/20) cung cấp luồng xác nhận thanh toán từ webhook. Cả hai đã merge.
- Core ghi một tác vụ trong `email_deliveries` khi booking chuyển sang `confirmed`. Worker lấy QR từ vé đã lưu và gửi qua Notification sau commit. Trạng thái `accepted` nghĩa là SMTP đã nhận thư.
- Worker thử lại lỗi tạm thời sau 30 giây, 2 phút và 10 phút. Lỗi dữ liệu/cấu hình chuyển sang `failed`. Lỗi gửi giữ nguyên booking đã xác nhận. Nếu SMTP nhận thư nhưng mất phản hồi, lần thử sau có thể tạo thêm email.
- Sau khi chạy Docker Compose và cài dependency Notification, dùng `node services/notification/scripts/check-booking-email-flow.js` để xác nhận guest và customer nhận QR đúng vé, và chỉ booking của customer có trong lịch sử.
- Nếu `.env` cũ đặt `PAYMENT_SERVICE_URL` hoặc `NOTIFICATION_SERVICE_URL` về `localhost`, bỏ các dòng đó khi chạy cả hệ thống bằng Compose để Core dùng địa chỉ nội bộ mặc định.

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
