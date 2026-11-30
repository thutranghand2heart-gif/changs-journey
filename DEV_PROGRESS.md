# Tiến độ V1.4.0-dev.3

Nhánh `develop/v1.4.0`, điểm nối `4079f2e`. Đã kiểm tra toàn bộ diff và script chưa theo dõi sau khi nối phiên. Không có thay đổi đã stage. Giữ các token, bố cục và phép đo đang làm dở.

## Giai đoạn 1 — Chủ đề, bố cục, phép đo nền (`75df603`)

- Năm bảng màu, token cho các surface và sheet, tùy chỉnh màu theo từng chủ đề và giữ bảng màu cũ của chế độ Custom. Global Home tách vùng tiêu đề khỏi menu và ngôn ngữ. Nút Chỉnh thiết kế nằm trong luồng trang.
- Dev.2, Chromium cô lập 390 × 844 @2, 3,5 giây mỗi chế độ, không quay phim. Baseline 16,70/16,70 ms, seasonal 16,70/16,70 ms, flight 16,70/16,70 ms, kết hợp 16,70/16,80 ms (median/p95). Đây là mẫu Linux, khác điều kiện ghi hình/chạy đồng thời của dev.2 trước đó.

- Typecheck, build và các unit test V1.4 đạt trước khi commit giai đoạn 1.

## Giai đoạn 2 — Canvas thiết kế, cây và hoạt ảnh (`e2c3b12`)

- Canvas lớn, chọn/chạm và kéo trực tiếp, tay nắm hai trục, khóa tỷ lệ, lịch sử hoàn tác/làm lại và thông số trong Nâng cao. Cây ở vị trí cấu hình giữ tỷ lệ artwork mặc định, giữ dạng trang trí xuyên suốt trang và không nhận sự kiện trỏ.
- Cánh hoa và lá có quỹ đạo xoay, hướng gió và kích thước khác nhau. Hoa phượng có chuyển động từ nụ sang nở. Magical Flight dùng transform cho kích thước/vị trí, sprite bụi sao dùng lại và bộ đệm hạt cố định. Phân giải canvas giảm khi liên tục trễ khung hình. Chế độ tiết kiệm giảm tần suất vẽ và giữ tiến độ thời gian.
- Node.js 22 typecheck và build đạt. Đo riêng bản tối ưu lần đầu: baseline 16,70/16,70, seasonal 16,70/16,70, flight 16,70/16,80, kết hợp 16,70/16,70 ms và 59,1 FPS (median/p95). Cần đo lặp lại trên bản bàn giao cuối.

## Giai đoạn 3 — Music Studio (`d79f9f4`)

- Trình phát có ảnh bìa playlist, tên bài, thời gian, thanh tua khi browser báo có vùng seek và mini player trong chuyến đi. Mini player nằm trong luồng trang và có thể ẩn. Giữ một phần tử audio cho nhạc qua các tab và kênh môi trường riêng.
- Ảnh bìa dùng blob cục bộ, được tính vào tài nguyên ngoại tuyến và đi cùng playlist khi xuất Share. Typecheck, build và 9 unit test V1.4 đạt. Chờ E2E tương tác cuối.

## Giai đoạn 4 — Share Fidelity và khả năng chỉnh các trang con (`1a37646`)

- Chỉ xem dùng giao diện gốc ở tổng quan Journey, Pose, Storybook, Memory Book, Gallery, Keepsakes, Food Passport và Time Capsule. Chỉ nút xem và điều hướng phù hợp được giữ. Trang chi tiết Journey và một số nội dung như bưu thiếp vẫn có chế độ đọc riêng.
- Share gửi bảng màu, ảnh bìa và cấu hình đã áp dụng. Giao diện bản sao giữ các khóa thiết kế của nguồn, cách ly các override toàn cục của thiết bị nhận. Time Capsule mặc định tắt và chỉ gửi mục đã qua ngày mở, kể cả khi thiết bị nguồn đã chọn mở sớm mục khác. Các chính sách dữ liệu nhạy cảm và Két giữ nguyên.
- Thêm điểm vào chỉnh tiêu đề/ảnh trên Storybook, Pose, Memory, Food, Postcards, Time Capsule và Magic. Typecheck, build, unit test V1.4 và E2E giữa hai BrowserContext đạt với cả Chỉ xem và Bản sao có thể sửa.
- Ma trận có fixture đại diện cho cấu hình, cây/hình nền/sticker, thanh tab, ảnh bìa nhạc, Journey, Pose, Storybook, Memory, Gallery, Keepsakes, Food, Postcards và Capsule. Đây là so sánh thuộc tính và luồng xem, chưa có đối chiếu pixel cho mọi màn hình.

## Giai đoạn 5 — Xác minh giao diện, chia sẻ, hiệu năng và bàn giao

- Kiểm tra lại giai đoạn 4 với fixture settings có đủ trường bắt buộc: typecheck, build và 11 unit test V1.4 đạt. Ma trận Share Chromium đạt cho cả hai chế độ.
- Visual QA Chromium quay 1× và chụp đủ 20 màn hình 390 × 844. Không phát hiện tràn ngang ở hai độ rộng bổ sung 320 và 430 cho năm chủ đề.
- Phép đo cô lập cuối trên build `8b034db7e7`: cả bốn kịch bản có median/p95 16,70/16,70 ms và 60,0 FPS, làm tròn. Mỗi mẫu 3,5 giây. Không suy rộng kết quả Linux ra iPhone.
- Bản dựng giữ dev.3. Tiếp tục cần kiểm chứng iPhone thật, pinch hai ngón, chỉnh tại chỗ tất cả thành phần đặc thù và đối chiếu pixel các màn hình Share còn dùng giao diện đọc riêng.

- Hồi quy Chromium hiện có 79/79; V1.4 và WebKit Linux đạt. Đã bổ sung nhãn Nâng cao còn thiếu và chạy lại 45/45 unit test. Privacy Guard kiểm tra repo và dist đạt ở các lớp khả dụng, trạng thái PARTIAL do chưa có khóa.

## Tiếp tục từ f28c8e3 — bản thử nghiệm 1.4.0-test.1

- E2E mặc định chạy trình duyệt do Playwright quản lý. Có thể đặt CHROME hoặc WEBKIT_EXECUTABLE khi cần executable riêng. Chromium Linux đã kiểm chứng mặc định, Windows và macOS chưa chạy trong phiên này.
- Bổ sung pinch hai ngón trên canvas. Chromium kiểm chứng kích thước, hoàn tác, làm lại và lưu. Journey và Postcards dùng giao diện gốc khi Chỉ xem. Ma trận Share chạy hai chế độ với BrowserContext độc lập.
- Privacy Guard kiểm tra khóa và verifier trước khi cho xuất bản. Thiếu khóa thật hiện trả PARTIAL ở máy phát triển và chặn CI phát hành. Workflow Pages yêu cầu chạy thủ công trên main với xác nhận đã sao lưu.
- GitHub có nhánh test/codex-write-access. Dry-run push nhánh phát triển thành công. Bản thử nghiệm vẫn ở workspace, GitHub Pages chưa cập nhật.

### Kết quả kiểm tra bản 1.4.0-test.1

- Node.js 22: typecheck, build và 46 unit test đạt. Chromium quản lý bởi Playwright: bảy bộ hồi quy 79/79. Bộ v101 từng hết giới hạn thời gian khi chạy đồng thời, sau đó đạt 15/15 khi chạy riêng.
- E2E V1.4 đạt trên Chromium và WebKit Linux. Cả hai chạy fixture WAV, MP3 và M4A/AAC tổng hợp. Chromium kiểm tra pinch qua giao thức DevTools. Cả hai kiểm tra audio qua tab, Share, mở lại offline, xem trước và restore backup.
- Migration và rollback service worker được kiểm tra với bản V1.3.0 và V1.4.0-dev.3 trên cùng origin mô phỏng, giữ bản ghi hành trình và hoạt động giả lập.
- Visual QA có 20 ảnh giao diện Chromium và video ở tốc độ ghi thật. Cả năm chủ đề qua kiểm tra tràn ngang ở 320×568 và 430×932. Các thao tác iPhone thật vẫn cần kiểm chứng.
- Đọc service worker production xác nhận GitHub Pages vẫn phục vụ 1.3.0. Chưa có phiên chạy CI với khóa gốc và verifier, chưa push hoặc triển khai phiên bản thử nghiệm.
- Đo hiệu năng riêng trên Chromium Linux 390×844 @2×, mỗi kịch bản 3,5 giây. Median/p95 (ms) là 16,7/16,7 cho baseline, 16,7/16,7 cho seasonal, 16,7/16,8 cho flight và 16,7/16,7 khi chạy đồng thời. Kết quả chỉ áp dụng cho cấu hình thử.

## Tiếp tục từ 028b81d — hoàn thiện luồng thử nghiệm

- Gắn Design Studio vào tiêu đề trang chuyên biệt, riêng Advent và Quả cầu tuyết có mục chọn độc lập. Các trang Backup, Vault, Offline, Translate và Artwork có thể mở từ Thư viện tính năng của chuyến đi với thiết kế tương ứng. Đường dẫn toàn cục cũ vẫn được hỗ trợ.
- Chế độ Chỉ xem dùng Bản đồ và Thư viện tính năng gốc. Các chức năng chỉnh sửa hoặc nhạy cảm bị loại khỏi luồng này. Bản đồ chọn thành phố nhất quán sau nhập bản sao. E2E đối chiếu nội dung, thuộc tính trình bày và SHA-256 ảnh mẫu giữa người gửi và hai chế độ người nhận.
- `e2e:release` và `e2e:upgrades` tự khởi động máy chủ thử trên cổng trống. Runner migration lấy bản dựng lịch sử từ Git trong thư mục tạm. Đã sửa trường hợp WebKit tải lại khi bài kiểm thử mở cùng route Magic hai lần và giới hạn bộ đệm khi Git xuất archive.
- Workspace thiếu khóa gốc. GitHub trả HTTP 403 khi tích hợp liệt kê Actions secrets, trong khi dry-run push nhánh phát triển thành công. Hướng dẫn PowerShell xác minh khóa với dữ liệu riêng và chỉ chép verifier sau khi kiểm tra release FULL. GitHub Pages hiện vẫn ở 1.3.0.
- Visual QA phát hiện nền emerald còn sót ở thẻ đếm ngược và biểu tượng thư viện. Đã dùng token chủ đề cho các mùa ngoài Christmas Emerald, kiểm tra màu nền qua DOM và chụp lại 20 màn hình.
- Node 22: typecheck, build `319c0e0a23` và 46/46 unit test đạt. Các kịch bản hồi quy Chromium báo 79/79, V1.4 Chromium/WebKit và đối chiếu Share chạy bằng fixture. Các bài từ V1.3.0 và dev.3 xác nhận nâng cấp rồi rollback service worker giữ nguyên hành trình và hoạt động.
- Đo riêng Chromium desktop mô phỏng 390×844 @2×, median/p95 lần lượt 16,7/16,8 ms (baseline), 16,7/16,8 ms (seasonal), 16,7/16,8 ms (flight), 16,7/16,7 ms (combined). Chưa kiểm thử iPhone thật hoặc chạy runner trên Windows/macOS.

## Claude tiếp quản từ ebcb067 (30/11/2026)

- Xác nhận HEAD `ebcb0671facf6b3462d067f74b423d1ff3905555` trên `develop/v1.4.0`, CI run 46335840691 đạt: Privacy Guard FULL ở cả mã nguồn và bản dựng (45 fingerprint, verifier khớp). Không dùng bản nháp V1.4 cũ của Claude.
- **Wallet Chỉ xem** (`cc3e598`): tab Ví của bản Chỉ xem dùng `WalletTab viewOnly`, cùng thẻ, bộ lọc, trình xem tệp như người tạo. Bỏ mọi nút thêm/liên kết/sửa/xóa; `RecordView` hiển thị hồ sơ chỉ đọc (trạng thái, chuyến bay/tàu/khách sạn, hoạt động liên kết, ghi chú, tệp đính kèm); chi phí được chia sẻ hiện ở dạng chỉ đọc. E2E v14 kiểm tra không còn input và nút sửa.
- **Chỉnh trực tiếp thành phần con** (`8a1ebb0`): `DesignCards` trong `src/ui/design.tsx`. Mỗi danh sách con có một bút chì và target `card:*` (hoạt động, địa điểm, tạo dáng, trang Storybook, trang kỷ niệm, Food Passport, chi phí, hộp thời gian, câu nói, di chuyển, checklist). Màu nền, viền, bo góc, ánh sáng, độ trong suốt áp qua token `--card`/`--card-border` của chủ đề. Target không thể ẩn, đi kèm Share. E2E v14 mở đúng target, lưu và đo màu viền; fidelity-v14 so nền/viền/bo góc giữa người tạo và người nhận ở cả hai chế độ, và đã làm phép đọc giao diện chịu được việc React thay nút giữa chừng (trước đây thỉnh thoảng lỗi ở Postcards).
- **Bốn ngôn ngữ**: 1416/1416 khóa có bản dịch en/zh/ko, không còn chuỗi tiếng Việt cứng trong JSX. Quét Chromium 34 màn hình × vi/en/zh/ko ở 390 px và en/ko ở 320 px: không trang nào tràn ngang, không sót tiếng Việt ngoài tên ứng dụng và tên ngôn ngữ "Tiếng Việt" (cố ý). Ở 320 px, thanh chọn dạng `.seg` (Thẻ nhập cảnh, Kỷ niệm) phải vuốt ngang để thấy mục cuối, đúng thiết kế cuộn hiện có; iPhone hiện hành rộng tối thiểu 375 px.
- **Nghiệm thu iPhone thật**: `docs/v1.4-iphone-acceptance.md`, có cổng sao lưu bắt buộc trước khi phát hành.
- Cổng mỗi thay đổi (máy phát triển Linux, Chromium hệ thống): typecheck, 46/46 unit, build, `run`/`v105`/`v11`/`v13`/`v14`/`fidelity-v14` Chromium, `e2e:upgrades` 15/14/19 bước, Privacy Guard FULL repo + dist. WebKit chạy trong CI.
