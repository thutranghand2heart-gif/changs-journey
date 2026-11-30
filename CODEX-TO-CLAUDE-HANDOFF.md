# Bàn giao Những bước chân của Chang V1.4 cho Claude

Claude tiếp quản phát triển và bảo trì. Codex phụ trách kiểm định khi được yêu cầu. Nhánh bàn giao là `develop/v1.4.0`, phiên bản `1.4.0-test.1`. Mốc ứng dụng và công cụ trước bàn giao là `f9522c2`. SHA cuối là SHA của commit chứa tệp này trên nhánh bàn giao, xem ở tiêu đề commit của GitHub hoặc trong run CI tương ứng. Bản này dành cho nghiệm thu thử nghiệm.

## Kiến trúc và chỉ giới được duyệt

- PWA tĩnh local-first, React và TypeScript. `scripts/build.mjs` dùng esbuild để tạo `dist`. `src/App.tsx` điều phối tuyến hash. `public/sw.js` cache app shell và xử lý cập nhật. Global Home chỉ hiển thị chuyến đi và thao tác thêm.
- Giữ URL `https://thutranghand2heart-gif.github.io/changs-journey/`, tên Những bước chân của Chang, subtitle Every step has a story, biểu tượng, identity manifest và năm tab Home, Journey, Map, Pose, Wallet. Tính năng phụ nằm trong Feature Library và menu. Giữ artwork cá nhân đã duyệt, gồm cây thông và xe tuần lộc.
- `src/features/journey` và `wallet` chứa hành trình, điều hướng, countdown, hồ sơ và tài liệu. `src/features/extras` chứa Design Studio, chuyến bay, nhạc và các tiện ích. `src/features/memories` chứa Storybook, ảnh và kỷ niệm. `src/features/global` chứa sao lưu, Share, thư viện, Két và kiểm tra offline.
- `src/art`, `src/ui`, `src/styles.css` và `src/lib/themes.ts` điều khiển artwork, token mùa và hiệu ứng. Giữ cả bốn mùa và Celestial Night, chế độ tiết kiệm, Reduced Motion và tùy chỉnh độc lập. `src/i18n` chứa từ điển Anh, Trung giản thể và Hàn, cùng nhãn nguồn tiếng Việt.
- Quy tắc ưu tiên thiết kế là thành phần → chuyến đi → chủ đề → toàn ứng dụng → mặc định. Giữ các nút thiết yếu và ID chức năng. Giữ dữ liệu của từng chuyến độc lập.

## Tính năng bàn giao

| Phạm vi | Có trong bản thử nghiệm |
|---|---|
| Hành trình | Timeline, Smart Today, countdown, sơ đồ địa điểm/Amap, Đi lại, Thời tiết, Checklist, Khẩn cấp, Nhập cảnh, Wallet nhiều tệp |
| Thiết kế | Điểm vào theo thành phần, canvas kéo/chụm, hoàn tác/làm lại, preset, tùy biến artwork và bốn chế độ cây |
| Chủ đề và nhạc | Token năm chủ đề, các lớp hiệu ứng phối hợp, Magical Flight, Music Studio với playlist và ảnh bìa, âm thanh môi trường độc lập |
| Kỷ niệm | Pose Book, Storybook, Gallery, Memory Book, Keepsakes, Postcards, Food Passport, Time Capsule, Travel Library, Travel World, Advent và Snow Globe |
| Chia sẻ và dữ liệu | Gói cá nhân `.changshare` có Chỉ xem và Bản sao có thể sửa, tùy chọn AES-GCM, loại trừ nhạy cảm theo mặc định, Private Vault riêng, sao lưu và khôi phục, kiểm tra offline |

Phạm vi còn mở gồm chỉnh tại chỗ mọi thành phần con, giao diện Ví bản Chỉ xem, đối chiếu pixel mọi trạng thái Share, phủ toàn bộ tổ hợp dịch và đặc tính Safari PWA. Một số tác vụ trực tuyến như điều hướng ngoài ứng dụng, cập nhật hoặc dịch theo yêu cầu cần mạng. Bảng chi tiết tại [docs/v1.4-acceptance.md](docs/v1.4-acceptance.md).

## Dữ liệu, migration và rollback

- IndexedDB `chang-journeys`, schema vật lý **4**, mở từ `src/db/idb.ts`. Hợp đồng kiểu ở `src/db/schema.ts`, thao tác dữ liệu ở `src/db/repo.ts`, migration ở `src/db/migrate.ts`. Các bước lịch sử thêm attachments (v2), translations (v3) và storypages (v4). Thay đổi V1.4 chủ yếu bổ sung thuộc tính tùy chọn trong bản ghi hiện hữu.
- Giữ ID, tệp nhị phân trong store `blobs` và dữ liệu cá nhân tại thiết bị. `src/lib/backup.ts`, `backupIo.ts`, `share.ts` xử lý định dạng, xác minh, ánh xạ ID khi nhập bản sao và giao dịch khôi phục. `.changshare` và `.changbackup` có mục đích riêng. Giữ Vault, PIN và khóa xác thực ngoài Share. Mọi bài kiểm thử chỉ dùng fixture.
- Kiểm thử nâng cấp/rollback service worker trên cùng origin với bản dựng V1.3.0 và dev.3 bảo toàn bản ghi hành trình và hoạt động giả lập. Khi thật sự rollback, giữ nguyên URL/app identity và workflow có cổng bảo mật. Dùng commit hồi phục bản dựng tốt, giữ IndexedDB; xuất thêm bản backup V1.4 nếu có dữ liệu mới. Bản cũ có thể không hiểu chủ đề hoặc trường mới. Xem [docs/v1.4-handoff.md](docs/v1.4-handoff.md).

## Privacy Guard và CI/CD

- Giữ nguyên manifest gốc `privacy-fingerprints.json` với **45 fingerprint**. Không đưa dữ liệu nguồn, ảnh, vé, QR, nhạc cá nhân, backup, share hoặc khóa vào Git. Chỉ đặt secrets qua giao diện quản trị hoặc môi trường riêng được ủy quyền.
- Workflow `.github/workflows/deploy.yml` truyền `PRIVACY_GUARD_KEY` và `PRIVACY_GUARD_KEY_VERIFIER` riêng vào hai bước nghiêm ngặt cho mã nguồn và bản dựng. Thiếu hoặc sai verifier, hay gặp nội dung trùng fingerprint, đều chặn phát hành. Cú pháp công thức ở `scripts/check-repo.mjs`; quy trình Windows ở tài liệu bàn giao. Dùng dòng FULL ở cả hai bước và SHA đúng để xác minh.
- Push nhánh phát triển chạy CI. Upload artifact Pages và triển khai bị giới hạn ở lần chạy thủ công trên `main` với `backup_confirmed`. Chỉ sau khi chủ dự án xác nhận đã xuất và kiểm tra backup trên iPhone mới xử lý PR/merge và triển khai. Xác minh phiên bản và build ID thực tế từ service worker trên URL hiện tại sau khi phát hành.

## Kiểm thử và cách tiếp tục

- Dùng Node.js 22. Các lệnh CI gồm `npm run typecheck`, `npm test`, `npm run build`, `npm run e2e:release`, `npm run e2e:upgrades`. Hai runner E2E tự chọn cổng và dùng Chromium/WebKit do Playwright quản lý. Runner lịch sử cần đầy đủ Git history và `tar`. Máy phát triển cần chạy `npx playwright install chromium webkit` trước E2E.
- Chạy Visual QA và performance trong phiên riêng với fixture, phần đo hiệu năng không quay màn hình. Dùng `tests/e2e/fidelity-v14.mjs` để xác minh Share ở hai BrowserContext. Kiểm chứng âm thanh trên thiết bị thật trước khi cam kết hỗ trợ codec/khóa màn hình.
- Trên iPhone thật, kiểm tra PWA từ biểu tượng hiện có, safe area, dọc/ngang, tiếng Việt/Anh/Trung/Hàn, kéo và chụm, Photos/Files, âm lượng/autoplay, mở lại ngoại tuyến, nâng cấp worker và quá trình nhập/xuất. Dùng bản thử giả lập cho các thao tác có thể thay đổi dữ liệu. Không gỡ PWA hoặc xóa cache/IndexedDB.
- Ưu tiên chỉnh sửa nhỏ theo fixture, cập nhật ma trận nghiệm thu và kiểm thử lại các lớp bị ảnh hưởng. Đọc `DEV_PROGRESS.md` để xem các mốc và giới hạn đã biết. Ghi riêng kết quả iPhone thật và xác nhận backup vào biên bản nghiệm thu.
