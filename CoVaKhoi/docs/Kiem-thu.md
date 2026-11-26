# Kiểm thử và bằng chứng phát hành

Tài liệu này mô tả cách kiểm tra mã nguồn hiện tại và nơi chốt bằng chứng của lần phát hành. **Có kiểm thử trong repository không đồng nghĩa kiểm thử đã đạt trên bản đang triển khai.** Mỗi kết luận cần gắn với commit, môi trường, lệnh chạy và kết quả thực tế.

## 1. Chuẩn bị

Dùng **Node.js 24.x**. Từ thư mục có `package.json`, chạy:

```powershell
node -v
npm ci
npm run db:generate
npm run build
npm test
```

`npm ci` cài dependency theo `package-lock.json`. Phải build lại giao diện sau khi sửa `client/src`; server chỉ phục vụ `client/dist`, còn `client/offline` là bản xuất cũ đã được loại khỏi source phát hành.

`npm test` chạy các file `tests/*.test.js`. Bộ HTTP khởi động server thật, dùng dữ liệu tổng hợp trong thư mục tạm, tạo mật khẩu thử riêng và dọn dữ liệu sau kiểm thử. Không trỏ các fixture này vào database vận hành hoặc dùng dữ liệu trong ZIP làm dữ liệu thử.

### Kiểm thử trình duyệt

```powershell
npx playwright install chromium
npm run test:e2e
```

Script `test:e2e` build giao diện rồi chạy `tests/e2e/*.test.js`. Nếu Chromium có sẵn ở một vị trí khác, khai báo `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH`. Có thể đặt `E2E_ARTIFACT_DIR` để lưu screenshot. Thiếu Chromium có thể làm ca kiểm thử được ghi `SKIP`; chỉ ghi nhận đạt khi kết quả có **0 lỗi và 0 ca bị bỏ qua**.

### Kiểm thử PostgreSQL thực

Harness `tests/postgres.test.js` tự tạo cluster tạm trên localhost, tạo mật khẩu thử, rồi dừng/xóa cluster sau kiểm thử. Harness không dùng `DATABASE_URL` kế thừa từ shell. Cần môi trường Linux có các binary `initdb`, `pg_ctl`, `postgres`, chạy dưới tài khoản cho phép khởi tạo PostgreSQL; khai báo `PG_TEST_BIN` là thư mục chứa các binary đó:

```bash
PG_TEST_BIN=/path/to/postgresql/bin node --test tests/postgres.test.js
```

Nếu không đặt `PG_TEST_BIN`, suite PostgreSQL ghi `SKIP`. Vì `npm test` tìm tất cả `tests/*.test.js`, một lần chạy lệnh này có thể đạt các ca SQLite nhưng bỏ qua PostgreSQL; luôn đọc số ca và trạng thái riêng. Harness hiện đã được chạy với PostgreSQL 17.12 trên Linux, chưa chứng minh tương thích launcher Windows hoặc Docker Compose PostgreSQL 16.

## 2. Phạm vi bộ kiểm thử hiện có

| Bộ kiểm thử | Môi trường được fixture chọn | Hành vi được kiểm tra |
| --- | --- | --- |
| `tests/cafe.test.js` | HTTP tới server Node.js; SQLite tạm | 48 món mẫu và tài nguyên; phiên, quyền và nguồn yêu cầu; giá server, idempotency, tra cứu; tranh chấp lịch; bàn và cọc; ví, điểm, voucher, webhook mô phỏng; rollback kho; ca và báo cáo; dữ liệu sau khởi động lại; marketing; CAPTCHA; mã email; quyền cấu hình Gmail |
| `tests/deploy-regression.test.js` | HTTP tới server Node.js; SQLite tạm; SMTP mô phỏng | Lịch sử gắn đúng `uid`; POS tại bàn cần bàn hợp lệ; khách chưa trả tiền không chiếm bàn; chọn lại không tạo lượt mới; thời hạn cọc theo `hold`; SMTP lỗi không đảo mật khẩu; chuẩn bị thư trước commit và gửi sau commit |
| `tests/rate-limit.test.js` | Unit và SQLite tạm | Chọn địa chỉ client đúng nguồn; bộ đếm giới hạn yêu cầu dùng chung, chịu yêu cầu đồng thời, tách theo tuyến, hết hạn và tồn tại qua việc mở lại DB |
| `tests/postgres.test.js` | PostgreSQL tạm thực; hai adapter Prisma; `index.js` và cầu HTTP gọi `api/handler.js` với `VERCEL=1` | Bootstrap/login; retry đơn; webhook/ví/hoàn tiền; tranh chấp và ranh giới lịch; dữ liệu thành viên; rollback POS/ví; chọn bàn sau trả tiền; rate limit dùng chung; hết hạn cọc khi chỉ còn điểm vào serverless |
| `tests/e2e/frontend.test.js` | Chromium; giao diện build mới; HTTP và SQLite tạm | Sơ đồ bàn khi chưa có lịch và khi có lịch; POS gửi đúng bàn/lượt; checkout và chọn bàn sau thanh toán; nội dung thời hạn cọc đồng bộ cấu hình; thực đơn ở chiều rộng 390 px |

Các bộ SQLite và E2E trên chủ động dùng SQLite, kể cả khi shell có `DATABASE_URL` PostgreSQL. Vì vậy, kết quả của riêng các bộ đó **không phải kết quả PostgreSQL**. Suite PostgreSQL có kết nối thực và cluster riêng. Cầu HTTP gọi handler kiểm tra logic điểm vào serverless ở máy cục bộ; không thay thế smoke test trên hạ tầng Vercel.

## 3. Đối chiếu phát hiện F01–F10

Các mã dưới đây nối báo cáo đánh giá với phần sửa và cách xác minh. Trạng thái đạt của lần phát hành được chốt ở mục 4, không suy ra từ bảng này.

| Mã | Vấn đề cần loại bỏ | Vị trí đối chiếu | Bằng chứng cần có |
| --- | --- | --- | --- |
| F01 | Sơ đồ bàn mất khi không có booking hoặc lặp theo số booking | `client/src/pages/Staff.jsx` | E2E thấy đúng 12 bàn khi 0 booking và sau khi có booking |
| F02 | POS tại bàn tạo đơn không gắn bàn/lượt | `Staff.jsx`, `server/src/orders.js` | UI yêu cầu bàn; API từ chối thiếu/sai bàn và không để lại đơn dở; bàn hợp lệ có `tableid` và `visit` |
| F03 | Khách tự chọn bàn trước khi trả tiền | `Public.jsx`, `orders.js` | Trước `PAID` không có thao tác chọn bàn và API từ chối; sau `PAID` chọn được; gửi lại không sinh lượt mới |
| F04 | Lịch sử thành viên ghép đơn/booking theo số điện thoại chưa xác minh | `server/src/operations.js` | Khách có cùng số điện thoại không nhận lịch sử vãng lai; lịch sử hợp lệ gắn `orders.uid` hoặc `member_bookings.uid` |
| F05 | Lỗi gửi email thông báo làm rollback đổi/đặt lại mật khẩu | `server/src/account-security.js`, `server/src/api.js` | SMTP mô phỏng lỗi nhưng mật khẩu mới có hiệu lực, phiên cũ bị thu hồi; callback gửi sau commit không truy vấn transaction đã kết thúc |
| F06 | Dữ liệu và khóa cục bộ đi vào gói phát hành | Quy tắc loại trừ Git/build; danh sách file phát hành | Kiểm tra file được theo dõi/đóng gói; không có SQLite/WAL/SHM, `gmail.key`, `.env` chứa secret hoặc dữ liệu khách. Chỉ xem tên file khi không cần nội dung |
| F07 | UI nói một thời hạn cọc, API tính thời hạn khác | `server/src/booking.js`, `Public.jsx`, `server/src/seed.js` | Đổi `hold` sang 7 phút trong fixture; UI và `expiry` cùng theo 7 phút; mặc định source là 10 phút |
| F08 | Tài liệu sai vai trò và thời điểm cộng điểm | `server/src/common.js`, `server/src/payments.js`, `server/src/operations.js` | Đối chiếu ADMIN/STAFF/CUSTOMER; điểm khi `PAID`; doanh thu/hạng theo đơn `COMPLETED`; kiểm tra đảo điểm khi hủy |
| F09 | Hướng dẫn chạy thiếu dependency hoặc sai Node | `package.json`, lockfile, `README.md`, `Start-Windows.cmd` | Cài sạch bằng `npm ci` trên Node 24.x, tạo Prisma Client, build và khởi động thành công |
| F10 | Dependency có cảnh báo hoặc bản vá chưa được xác minh | `package.json`, `package-lock.json` | Audit mới của đúng lockfile, ghi phạm vi production/toàn bộ và kiểm thử sau nâng phiên bản; không tái dùng số liệu audit của ZIP cũ |

## 4. Bảng bằng chứng của lần phát hành

**Đã đối chiếu log kiểm thử cục bộ của working tree sau sửa. Định danh commit và deployment: TBD.** Các ô chưa chốt không được diễn giải thành PASS. Khi chốt phát hành, nối các log với commit thực tế; không dùng kết quả của `CoVaKhoi(1)` để chứng nhận revision này.

| Hạng mục | Kết quả của revision này | Bằng chứng cần ghi |
| --- | --- | --- |
| Định danh mã nguồn | TBD | URL repository; nhánh; commit SHA đầy đủ |
| Runtime và cài sạch | Node 24.22.3; npm 11.19.1; trạng thái cài sạch/generate chờ log phát hành | Ngày giờ và log `npm ci`, `npm run db:generate`: TBD |
| Build giao diện | Bản E2E cuối dùng Vite 6.4.6; log build độc lập: TBD | Chốt lệnh, exit code và log build của commit phát hành |
| API và regression SQLite | **24 PASS, 0 FAIL, 0 SKIP**; khoảng 2,30 giây | `node --test tests/cafe.test.js tests/deploy-regression.test.js tests/rate-limit.test.js`; log `sqlite-final.log`; commit: TBD |
| E2E Chromium | **4 PASS, 0 FAIL, 0 SKIP**; khoảng 14,12 giây | `tests/e2e/frontend.test.js`; log `browser-final.log`; desktop 1440×900 và mobile 390×844; screenshot trong hồ sơ kiểm thử; commit: TBD |
| PostgreSQL thực | **8 PASS, 0 FAIL, 0 SKIP**; PostgreSQL **17.12** cục bộ; khoảng 3,01 giây | `tests/postgres.test.js`; hai adapter/điểm vào; log `postgres-test.log`; không phải PostgreSQL production/Vercel thực; commit: TBD |
| Audit dependency | Audit JSON trước sửa có 5 mục high; sau sửa có **0 mục cảnh báo** | `covakhoi-audit-before.json`, `covakhoi-audit-after.json`; chốt lệnh/phạm vi và ngày giờ trong hồ sơ phát hành. Audit là ảnh chụp dữ liệu advisory tại lần chạy, không chứng minh không có mọi lỗ hổng |
| Gói Git/build không chứa dữ liệu nhạy cảm | TBD | Danh sách kiểm tra file; phạm vi quét; không lưu nội dung secret vào báo cáo |
| GitHub | TBD | Commit đã push; liên kết đối chiếu |
| Vercel | TBD | Project; deployment ID; URL; commit; trạng thái build/deployment |
| Smoke test trên URL triển khai | TBD | HTTP trang chủ/asset/API; DB provider; quyền; cookie; hành vi nghiệp vụ đã kiểm tra |
| Windows launcher | Chưa chạy trên Windows | Khi chạy thực tế: phiên bản Node/npm; exit code từng bước. Rà soát script không thay thế kiểm thử Windows |
| Gmail và thanh toán thật | Chưa được chứng minh bằng fixture mô phỏng | Chỉ bổ sung nếu đã gửi thư tới hộp thư thử hoặc đối soát giao dịch thật có ủy quyền |

## 5. Tiêu chí kiểm tra deployment

Deployment Vercel sử dụng Node.js 24.x và PostgreSQL bên ngoài. Trước khi kết luận deployment hoạt động, cần nối bằng chứng từ trang web tới API và dữ liệu:

1. Trang chủ, route SPA và tài nguyên tải được trên URL chính thức; lỗi console không được bỏ qua.
2. Bootstrap/API trả đúng môi trường database. Đọc được cấu hình không đủ để chứng minh giao dịch ghi hoạt động.
3. Đăng nhập tài khoản thử và gọi API ngoài quyền phải nhận kết quả từ chối phù hợp. Cookie phiên trên HTTPS có thuộc tính bảo vệ theo cấu hình.
4. Một luồng nghiệp vụ thử phải ghi dữ liệu, đọc lại được kết quả và thể hiện đúng trên UI. Dữ liệu thử phải được đánh dấu để tránh lẫn dữ liệu vận hành.
5. Các thay đổi không mất khi Function khởi động lại; không coi file SQLite tạm của Function là lưu trữ bền vững.
6. Ghi commit và deployment ID cùng log. Nếu rebuild hoặc sửa env sau kiểm thử, xác định lại deployment cần kiểm tra.

## 6. Giới hạn và cách đọc kết quả

- Phạm vi sản phẩm là một chi nhánh, ba vai trò ADMIN/STAFF/CUSTOMER. Không ghi nhận các vai trò Lễ tân/Thu ngân/Pha chế độc lập nếu source chưa có chính sách đó.
- Kiểm thử tranh chấp bằng vài yêu cầu song song chứng minh trường hợp cụ thể; chưa đo năng lực chịu tải, độ trễ cao điểm hoặc vận hành nhiều chi nhánh.
- SMTP giả lập và webhook mô phỏng kiểm tra logic ứng dụng. Chúng không xác nhận cấu hình Gmail, SePay, tài khoản ngân hàng hoặc luồng tiền thực.
- E2E dùng Chromium và dữ liệu tổng hợp. Kiểm tra ở 390 px không bao phủ mọi thiết bị, trình duyệt, khả năng tiếp cận hay đường truyền.
- Build thành công không chứng minh backup khôi phục được. Kiểm tra phục hồi cần database trống riêng và đối chiếu dữ liệu sau phục hồi.
- Ca làm, lương và hoàn tiền ngoài ví được ghi nhận thủ công. Giao hàng chưa có GPS/API hãng vận chuyển. Hình thực đơn là tài nguyên minh họa, không phải chứng cứ về sản phẩm bán thực tế.
