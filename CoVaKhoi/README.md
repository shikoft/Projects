# Cỏ & Khói

Cỏ & Khói là đồ án React quản lý bán cà phê và đặt bàn cho một chi nhánh. Website khách hàng, khu vực nhân viên và khu vực quản trị dùng chung API và cơ sở dữ liệu. Giao diện giữ màu navy, kính mờ, font tiếng Việt và bố cục co giãn theo màn hình.

Mã nguồn dùng React/Vite, Node.js, Express và Prisma. SQLite phục vụ phát triển cục bộ; deployment Vercel sử dụng PostgreSQL bên ngoài. Quy tắc nghiệp vụ nằm trong [Quy tắc và dữ liệu](docs/Quy-tac-va-du-lieu.md). Kết quả chạy của từng revision được ghi riêng tại [Kiểm thử](docs/Kiem-thu.md).

## Cài đặt và chạy trên Windows

Cần **Node.js 24.x**, npm và kết nối mạng để cài dependency. Mở PowerShell tại thư mục chứa `package.json`:

```powershell
node -v
npm ci
npm run db:generate
npm run build
npm start
```

Mở **http://127.0.0.1:3000** và giữ terminal backend chạy. Dừng bằng **Ctrl+C**. `npm ci` dùng phiên bản đã khóa trong `package-lock.json`; chạy lại bước này sau khi thay lockfile hoặc nhận một bản source mới.

Có thể nhấp đúp **Start-Windows.cmd**. Launcher kiểm tra Node.js 24.x, chạy các bước cài dependency, tạo Prisma Client, build giao diện rồi khởi động server; nếu một bước lỗi, launcher dừng tại bước đó. Những lần chạy tiếp theo, dùng `npm start` nếu dependency và bản build chưa thay đổi.

Trước lần khởi tạo dữ liệu đầu tiên, có thể sao chép `.env.example` thành `.env` và đặt `ADMIN_PASSWORD`, `STAFF_PASSWORD` riêng biệt, ít nhất 10 ký tự. Nếu không đặt khi chạy cục bộ, ứng dụng tạo mật khẩu ngẫu nhiên và chỉ in trong terminal lần seed đầu tiên. Thay hai biến này về sau không tự đổi mật khẩu của tài khoản đã tồn tại; dùng chức năng đổi mật khẩu sau đăng nhập.

Nếu `DATABASE_URL` không được đặt, ứng dụng tạo `data/cafe.sqlite`. Không sao chép dữ liệu, phiên đăng nhập hoặc `gmail.key` từ một ZIP cũ vào môi trường demo công khai.

| Khu vực | Đường dẫn | Tài khoản khởi tạo hoặc điều kiện |
| --- | --- | --- |
| Khách vãng lai | `/`, `/menu`, `/checkout`, `/track-order` | Đặt giao hàng không cần tài khoản; tra cứu bằng mã đơn và điện thoại |
| Thành viên | `/account`, `/booking` | Đăng ký tài khoản; đặt cọc bàn yêu cầu đăng nhập |
| Nhân viên | `/staff` | `staff@covakhoi.local` |
| Quản trị | `/admin` | `admin@covakhoi.local` |

## Phạm vi phân quyền

Hệ thống hiện thực thi **ADMIN, STAFF, CUSTOMER**. Nhân viên dùng chung quyền vận hành bàn, POS, trạng thái đơn, pha chế và thu tiền. Chưa có các vai trò Lễ tân, Thu ngân và Pha chế độc lập; chức danh không tạo ra quyền khác nhau.

| Thao tác | ADMIN | STAFF | CUSTOMER |
| --- | --- | --- | --- |
| Vận hành bàn, POS, đơn hàng và pha chế | Có | Có | Không |
| Thu tiền đơn, cọc và ghi nhận hoàn tiền | Có | Có | Không |
| Duyệt nạp ví thủ công | Có | Không | Không |
| Quản lý nhân sự, thực đơn, kho, cấu hình và báo cáo | Có | Không | Không |
| Xem lịch sử, ví và điểm của chính mình | Qua tài khoản thành viên riêng | Qua tài khoản thành viên riêng | Có |

Quyền được kiểm tra trong API. Biết hoặc mở trực tiếp `/admin` không cấp quyền quản trị.

## Luồng demo nên kiểm tra

1. Đặt một đơn giao hàng tại `/menu` và giữ mã tra cứu cùng điện thoại. Giá, ưu đãi và phí giao được tính lại ở server.
2. Đăng nhập nhân viên ở cửa sổ khác, xác nhận đơn, chuyển qua pha chế, sẵn sàng, đang giao; ghi nhận đã thu tiền rồi hoàn tất.
3. Tại `/staff`, mở **Bàn & lịch đặt**. Sơ đồ bàn phải xuất hiện cả khi chưa có lịch đặt. POS **Tại bàn** yêu cầu chọn bàn hợp lệ.
4. Dùng tài khoản thành viên đặt cọc. Thời hạn giữ cọc lấy từ cấu hình `hold`, mặc định **10 phút**. Nhân viên chỉ nhận cọc khi đã đối chiếu thực tế.
5. Với khách tự đặt món tại quán, chỉ cho chọn bàn sau khi phiếu thanh toán của đơn đã ở trạng thái `PAID`. Sau phục vụ, đóng các đơn trong lượt, trả bàn, rồi xác nhận đã dọn.
6. Kiểm tra kho, báo cáo và lịch sử thành viên. Điểm mua hàng được cộng khi phiếu thanh toán chuyển `PAID`; doanh thu và hạng thành viên dựa trên đơn hoàn tất.

Dùng dữ liệu thử cho demo. VietQR/SePay và Gmail chỉ hoạt động sau khi cấu hình dịch vụ tương ứng; kiểm thử mô phỏng không chứng minh đã chuyển tiền hoặc gửi email thật.

## Phát triển giao diện

Sau khi cài dependency, mở hai terminal tại thư mục dự án:

```powershell
# Terminal 1
npm start
```

```powershell
# Terminal 2
npm run dev
```

Mở **http://localhost:5173**. Vite chuyển `/api` và Socket.IO tới backend cổng 3000. Lỗi `ECONNREFUSED 127.0.0.1:3000` nghĩa là backend chưa chạy hoặc đang dùng cổng khác; khởi động backend và kiểm tra cấu hình proxy trong `client/vite.config.js`.

Sửa file trong `client/src`, sau đó chạy `npm run build` để tạo lại `client/dist`. Thư mục `client/offline` là bản giao diện đóng gói cũ; luôn build từ source trước khi kiểm thử hoặc phát hành bản mới.

| Tệp hoặc thư mục | Nội dung |
| --- | --- |
| `client/src/main.jsx` | Router, phiên, giỏ hàng, điều hướng và cập nhật dữ liệu |
| `client/src/components/Auth.jsx` | Đăng nhập, đăng ký và bảo mật tài khoản |
| `client/src/components/Shop.jsx` | Thực đơn, size và topping |
| `client/src/pages/Public.jsx` | Giỏ hàng, đặt bàn, tra cứu, hồ sơ, ví và điểm |
| `client/src/pages/Staff.jsx` | Bàn, POS, pha chế, thanh toán và ca làm |
| `client/src/pages/Admin.jsx` | Báo cáo, nhân sự, kho, cấu hình và ưu đãi |
| `server/src/` | API, xác thực và quy tắc nghiệp vụ |
| `server/schema.sql` | Schema SQL đầy đủ được khởi tạo trên SQLite/PostgreSQL |
| `server/prisma/schema.prisma` | Cấu hình Prisma Client và các model đã ánh xạ |
| `api/handler.js`, `vercel.json` | Điểm vào API và định tuyến deployment Vercel |
| `mock-api/db.json` | 48 món mẫu dùng khi seed database trống |
| `tests/` | Kiểm thử tự động và fixture cô lập |

## PostgreSQL

Dùng database trống dành riêng cho môi trường cần triển khai. Đặt `DATABASE_URL` trong môi trường server, rồi chạy:

```powershell
npm ci
npm run db:generate
npm run build
npm start
```

Ứng dụng tạo bảng từ `server/schema.sql` khi khởi động và khóa giao dịch ghi theo một cửa hàng. SQLite và PostgreSQL là hai kho độc lập; đổi URL không tự chuyển dữ liệu. Prisma Client được dùng qua adapter SQL tham số hóa; không coi danh sách model Prisma là toàn bộ schema.

Dự án cũng có Docker Compose với PostgreSQL 16. Đặt `POSTGRES_PASSWORD` riêng trong `.env`, rồi chạy `docker compose up --build`. Bản Compose dùng volume `cafe_db`. Cần truyền thêm các biến Gmail vào dịch vụ `app` nếu chọn gửi email qua biến môi trường; cấu hình Compose hiện tại không tự chuyển mọi biến trong `.env` vào container.

## Triển khai Vercel

Chọn thư mục gốc có `package.json`, dùng **Node.js 24.x**. Cấu hình Vercel build giao diện vào `client/dist` và chuyển API sang Node Function. PostgreSQL phải là dịch vụ bên ngoài; dữ liệu SQLite cục bộ không dùng làm kho bền vững cho deployment này.

| Biến môi trường | Mục đích |
| --- | --- |
| `DATABASE_URL` | Kết nối PostgreSQL của đúng môi trường, theo yêu cầu TLS/pooling của nhà cung cấp |
| `ADMIN_PASSWORD` | Mật khẩu admin dùng khi seed database trống |
| `STAFF_PASSWORD` | Mật khẩu nhân viên dùng khi seed database trống |
| `PUBLIC_ORIGIN` | Origin HTTPS chính thức của ứng dụng khi cần khai báo rõ |
| `COOKIE_SECURE` | Bật cookie Secure khi chạy HTTPS ngoài Vercel; trên Vercel ứng dụng tự thêm thuộc tính này |
| `GMAIL_CONFIG_KEY` | Khóa 32 byte, biểu diễn 64 ký tự hex, dùng mã hóa cấu hình Gmail lưu trong DB |
| `GMAIL_USER`, `GMAIL_APP_PASSWORD` | Cấu hình Gmail qua môi trường nếu chưa lưu cấu hình trong trang quản trị |
| `SEPAY_API_KEY` | Khóa xác thực webhook khi bật SePay |

Không đưa giá trị secret vào Git, log kiểm thử, screenshot hoặc tài liệu. Preview dùng database và mật khẩu riêng, không dùng dữ liệu khách thật. Commit, deployment ID, URL và trạng thái kiểm thử phải được ghi trong `docs/Kiem-thu.md` sau lần chạy thực tế.

Trên Vercel, ứng dụng chọn cập nhật định kỳ thay cho Socket.IO. Các lượt giữ bàn quá hạn được xử lý khi có yêu cầu API tiếp theo. Đây không phải cơ chế cập nhật liên tục từng giây giữa mọi trình duyệt.

## VietQR, SePay và Gmail

**Thanh toán:** admin cấu hình BIN ngân hàng, tài khoản nhận, chủ tài khoản và bật VietQR. Server tạo phiếu riêng cho ORDER, BOOKING hoặc TOPUP. Webhook `/api/webhooks/sepay` kiểm tra API key, mã phiếu, tài khoản, số tiền và mã giao dịch. Thu tiền thủ công chỉ xác nhận sau khi nhân viên đối chiếu. Xem [SePay Webhook](https://docs.sepay.vn/tich-hop-webhooks.html) và [VietQR](https://www.vietqr.io/qr-dong) để cấu hình tài khoản dịch vụ.

**Email:** admin vào **Cấu hình Gmail** để nhập tài khoản gửi, tên hiển thị và App Password. Khi dùng PostgreSQL/Vercel, đặt `GMAIL_CONFIG_KEY` trước khi lưu và giữ khóa ổn định. Bản SQLite cục bộ có thể tạo `gmail.key` trong thư mục dữ liệu; bản sao lưu cấu hình Gmail cần giữ khóa an toàn ngoài mã nguồn. OTP khôi phục và đổi thông tin liên hệ phải gửi thành công. Email thông báo sau khi đổi mật khẩu đã xác thực được xử lý theo cơ chế best effort; lỗi thông báo không đảo ngược mật khẩu.

## Kiểm thử và sao lưu

Chạy các lệnh trong [Kiểm thử](docs/Kiem-thu.md), ghi kết quả của đúng commit. Không dùng kết quả ZIP cũ để chứng nhận revision mới. Các kiểm thử email và webhook mô phỏng dùng tài khoản/secret thử riêng.

`npm run backup` tạo bản sao trong `backups/`: SQLite dùng `VACUUM INTO`; PostgreSQL dùng `pg_dump` và cần PostgreSQL client trên máy chạy. Với DB được quản lý, cấu hình thêm tham số kết nối mà nhà cung cấp yêu cầu và kiểm tra khôi phục vào database trống trước khi sử dụng bản sao để phục hồi.

Khôi phục SQLite bằng cách dừng server, đặt snapshot vào thư mục dữ liệu mới, đổi tên thành `cafe.sqlite` và đặt `DATA_DIR` tới thư mục đó. Với PostgreSQL, dùng `pg_restore` vào database trống rồi trỏ ứng dụng tới DB đã khôi phục. Không phục hồi đè trực tiếp vào môi trường đang phục vụ.


## Demo cục bộ với tài khoản dễ nhớ

Chạy `npm ci`, sau đó `npm run demo` (Node.js 24). Mở địa chỉ localhost do terminal in ra. Mỗi lần chạy tạo một SQLite mới trong thư mục tạm của hệ điều hành, giữ nguyên database của website online và không dùng các khóa Gmail/SePay thật.

| Vai trò | Email | Mật khẩu demo |
| --- | --- | --- |
| Admin | admin@covakhoi.local | admin123 |
| Staff (nhân viên) | staff@covakhoi.local | staff123 |
| Customer (khách hàng) | customer@covakhoi.local | customer123 |

Email OTP được mô phỏng và ghi vào file `mail.jsonl` trong thư mục demo. Không sử dụng tài khoản hoặc mật khẩu này trên Vercel/Production. Các giao dịch ngân hàng thật không được thực hiện. Dừng máy chủ bằng Ctrl+C.
