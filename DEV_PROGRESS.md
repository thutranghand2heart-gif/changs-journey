# Tiến độ V1.4.0-dev.3

Nhánh `develop/v1.4.0`, điểm nối `4079f2e`. Đã kiểm tra toàn bộ diff và script chưa theo dõi sau khi nối phiên. Không có thay đổi đã stage. Giữ các token, bố cục và phép đo đang làm dở.

## Giai đoạn 1 — Chủ đề, bố cục, phép đo nền

- Năm bảng màu, token cho các surface và sheet, tùy chỉnh màu theo từng chủ đề và giữ bảng màu cũ của chế độ Custom. Global Home tách vùng tiêu đề khỏi menu và ngôn ngữ. Nút Chỉnh thiết kế nằm trong luồng trang.
- Dev.2, Chromium cô lập 390 × 844 @2, 3,5 giây mỗi chế độ, không quay phim. Baseline 16,70/16,70 ms, seasonal 16,70/16,70 ms, flight 16,70/16,70 ms, kết hợp 16,70/16,80 ms (median/p95). Đây là mẫu Linux, khác điều kiện ghi hình/chạy đồng thời của dev.2 trước đó.

- Typecheck, build và các unit test V1.4 đạt trước khi commit giai đoạn 1.
