# Quy tắc nghiệp vụ và dữ liệu

Tài liệu này mô tả quy tắc hiện thực trong source của Cỏ & Khói, phạm vi một chi nhánh. Kết quả chạy theo từng môi trường được ghi riêng trong [Kiểm thử](Kiem-thu.md). Nội dung trong đặc tả gốc hoặc đề xuất mở rộng không tự trở thành chức năng đã triển khai.

## 1. Vai trò và ranh giới dữ liệu

| Vai trò | Phạm vi |
| --- | --- |
| ADMIN | Quyền vận hành của nhân viên; quản lý tài khoản, thực đơn, kho, ưu đãi, cấu hình, ca/lịch làm và báo cáo; duyệt nạp ví thủ công |
| STAFF | Quản lý bàn và lịch, POS, trạng thái đơn, pha chế, thu tiền đơn/cọc và xác nhận hoàn tiền |
| CUSTOMER | Tài khoản, lịch sử, ví, điểm và voucher của chính mình; đặt món/đặt bàn theo các điều kiện nghiệp vụ |

Source không tách quyền thành các vai trò Lễ tân, Thu ngân và Pha chế. Việc seed chuyển dữ liệu vai trò cũ RECEPTION/CASHIER/BARISTA về STAFF; cần đối chiếu điều này nếu nâng cấp database cũ. Quyền được kiểm tra tại API, không chỉ qua menu giao diện.

Lịch sử thành viên lấy đơn qua `orders.uid` và lịch đặt qua `member_bookings.uid`. Hệ thống không tự ghép đơn hoặc booking vãng lai vào tài khoản chỉ vì trùng số điện thoại. Tra cứu vãng lai dùng mã đơn/lịch cùng số điện thoại đã ghi trên giao dịch; đây là luồng khác với lịch sử tài khoản.

## 2. Bàn và tiền cọc

Database mẫu có 12 bàn ở hai khu vực, sức chứa từ 2 đến 6 người. Mỗi lịch dùng khoảng thời gian nửa mở `[bắt đầu, kết thúc)`, nên hai lượt liền giờ có thể dùng cùng bàn. Thời điểm lưu theo UTC và hiển thị theo `Asia/Ho_Chi_Minh`. Thời lượng gợi ý theo cấu hình `duration`, mặc định 120 phút; lịch đặt tối đa 8 giờ, trong phạm vi 180 ngày tới.

Thời hạn giữ cọc tính bằng **`cfg.hold` phút**, mặc định **10 phút**, giới hạn cấu hình từ 1 đến 60 phút. Thông báo UI và `bookings.expiry` dùng cùng cấu hình. Lịch `HOLD` còn hạn chặn các lịch giao nhau; thanh toán hợp lệ xác nhận lịch thành `CONFIRMED`. Hết hạn chưa trả tiền thì lịch được giải phóng, phiếu chưa thu bị vô hiệu hóa.

Các trạng thái vật lý của bàn là AVAILABLE, OCCUPIED, CLEANING và MAINTENANCE. Lịch đã xác nhận tới giờ có thể làm ô bàn hiển thị RESERVED, nhưng không tự thay trạng thái vật lý của bàn đang có khách. Nhân viên xử lý lượt cũ, trả bàn, dọn rồi check-in lượt mới. Check-in yêu cầu lịch đã xác nhận, đang trong khung giờ và bàn thực sự trống.

POS tại bàn bắt buộc gửi `tableid` hợp lệ. Khi bàn trống, đơn tạo lượt phục vụ mới; khi bàn đang phục vụ và thỏa điều kiện, đơn gắn vào lượt hiện tại. API chặn bàn đang dọn, bảo trì hoặc xung đột lịch đang cần giữ chỗ. Bàn và lịch hiển thị độc lập; không có lịch đặt vẫn phải thấy sơ đồ bàn.

Khách tự đặt món tại quán chỉ được chọn bàn khi phiếu thanh toán của đơn ở `PAID`, đơn chưa kết thúc và bàn hợp lệ. Yêu cầu chọn lại cùng bàn trả về lượt hiện tại; không tạo thêm lượt phục vụ. Việc ẩn nút ở UI chỉ là hỗ trợ thao tác, điều kiện vẫn được kiểm tra trên server.

Muốn trả bàn phải hoàn tất hoặc hủy toàn bộ đơn trong lượt. Trả bàn chuyển sang CLEANING; xác nhận đã dọn mới chuyển về AVAILABLE. API kiểm tra `version` của bàn để từ chối thao tác dựa trên dữ liệu đã cũ.

Cọc đặt bàn được theo dõi riêng, không tự trừ vào tiền món. Khi kết thúc lượt hoặc hủy lịch đã cọc, phiếu chuyển sang nghĩa vụ hoàn tiền theo phương thức đã thu; nhân viên xác nhận tiền hoàn thực tế. NO_SHOW chỉ thực hiện sau thời gian ân hạn `grace`, mặc định 15 phút; quy ước demo giữ cọc cho trường hợp này. Chuyển khoản đến sau khi lịch bị hủy/hết hạn được ghi `REFUND_DUE`, không mở lại lịch hoặc chiếm bàn đang dùng cho khách khác.

Trên Vercel, việc hết hạn được xử lý khi có yêu cầu API tiếp theo, còn giao diện dùng cập nhật định kỳ. Không coi đây là lịch tác vụ chạy liên tục đúng từng giây khi ứng dụng không có lưu lượng.

## 3. Đơn hàng, thanh toán và điểm

Máy chủ đọc lại giá món, phụ thu size, topping, phí khu vực và ưu đãi. Client không quyết định số tiền phải thu. Mỗi dòng đơn lưu ảnh chụp tên món, đơn giá, tùy chọn và định lượng tại thời điểm mua. Yêu cầu tạo giao dịch có khóa chống ghi trùng để xử lý gửi lại sau mất kết nối.

Đơn giao hàng đi qua PENDING → CONFIRMED → PREPARING → READY → SHIPPING → COMPLETED. Đơn tại quầy/tại bàn bỏ SHIPPING. Chuyển sang COMPLETED bắt buộc phiếu thanh toán đã `PAID`. Hủy đơn đã COMPLETED yêu cầu ADMIN.

| Sự kiện | Thay đổi dữ liệu chính |
| --- | --- |
| Thu tiền đơn thành công | Phiếu ORDER chuyển `PAID`; đơn có chủ tài khoản hợp lệ được cộng điểm một lần |
| Cộng điểm mua hàng | `floor((total - fee) / cfg.earn)`; mặc định `earn` là 10.000 đồng mỗi điểm; tiền món đã trừ giảm giá, không gồm phí giao |
| Hoàn tất đơn | Ghi bút toán doanh thu; số tiền món của đơn COMPLETED được dùng tính hạng thành viên |
| Nạp ví được xác nhận | Ghi có WALLET theo tham chiếu phiếu TOPUP; gửi lại webhook không ghi có lần nữa |
| Thanh toán ví | Tạo đơn, trừ ví và thu tiền nằm trong cùng giao dịch DB |
| Đổi điểm | Ghi giảm POINTS và sinh voucher dùng một lần |
| Hủy đơn đã thu | Khôi phục voucher đã dùng, đảo điểm đã cộng, hoàn ví hoặc tạo nghĩa vụ hoàn tiền bên ngoài |

**Điểm được cộng khi `PAID`, không đợi `COMPLETED`.** Doanh thu và hạng thành viên có thời điểm ghi nhận khác. Nếu người dùng đã đổi điểm trước khi hủy đơn nguồn, sổ điểm có thể âm; điểm từ lần mua tiếp theo bù phần âm này. Tham chiếu ledger duy nhất ngăn ghi cộng/trừ cùng nghiệp vụ nhiều lần.

Phiếu thanh toán có mục đích ORDER, BOOKING hoặc TOPUP. Trạng thái gồm PENDING, PAID, VOID, REFUND_DUE và REFUNDED. Ví được hoàn trong hệ thống; tiền mặt/chuyển khoản cần đối soát và xác nhận hoàn thực tế. VietQR chỉ biểu diễn thông tin thanh toán. Hệ thống chỉ xác nhận thu qua thao tác có quyền hoặc webhook đã được kiểm tra.

Webhook SePay kiểm tra khóa, loại tiền vào, mã phiếu, tài khoản nhận, số tiền và mã giao dịch nhà cung cấp. Giao dịch lặp không ghi thu thêm. Giao dịch không khớp cần đối soát, không tự coi là đã thanh toán đúng đơn.

## 4. Khuyến mại và thành viên

Ưu đãi theo giờ chọn chương trình có số tiền giảm lớn nhất, sau đó áp dụng voucher của thành viên. Tổng giảm không vượt quá tiền món. Mua 2 tặng 1 tính theo số lượng và miễn các món đủ điều kiện có giá thấp nhất.

Hạng thành viên dựa trên tổng `total - fee` của các đơn hiện ở COMPLETED; ngưỡng Bạc/Vàng đọc từ cấu hình. Quà sinh nhật nhận một lần mỗi năm trong tháng sinh, theo giờ Việt Nam. Đây là quy tắc của bản demo và có thể điều chỉnh qua cấu hình/phần phát triển tiếp theo.

## 5. Kho, doanh thu và ca

Khi chuyển đơn sang PREPARING, server thực hiện trừ nguyên liệu theo định lượng đã chụp trong đơn. Nếu thiếu một nguyên liệu, giao dịch rollback toàn bộ thay đổi kho, sổ kho và trạng thái đơn. Giá vốn ghi theo đơn giá bình quân của nguyên liệu tại thời điểm xuất. Hủy đơn đã pha không tự cộng lại nguyên liệu đã dùng.

Phiếu nhập lưu nhà cung cấp, đơn giá và người thao tác. Điều chỉnh âm dùng cho kiểm kê hoặc hao hụt. Thay đổi công thức sau khi tạo đơn không thay định lượng đã lưu trên đơn cũ.

Doanh thu ghi tại lúc hoàn tất. Hủy đơn đã hoàn tất tạo bút toán đảo vào ngày hủy. Doanh thu thuần gồm tiền món sau giảm và phí giao. Ước tính lợi nhuận bằng doanh thu thuần trừ giá trị nguyên liệu xuất trong kỳ và chi phí vận hành; không phải báo cáo kế toán đã kiểm toán. Nạp ví, cọc và nhập kho chưa tiêu hao được theo dõi theo bản chất riêng, không tự biến thành doanh thu bán hàng.

Quỹ dự kiến cuối ca gồm tiền đầu ca và các khoản thu/hoàn tiền mặt của người đang giữ ca. Ca, lịch làm, lương, chi phí và việc xác nhận tiền ngoài hệ thống còn dựa trên thao tác nhân viên. Giao hàng được cập nhật trạng thái thủ công, chưa tích hợp vị trí GPS hoặc hãng vận chuyển.

## 6. Nhóm dữ liệu và cơ chế nhất quán

Schema khởi tạo đầy đủ là `server/schema.sql`. `server/prisma/schema.prisma` chỉ chứa các model đã ánh xạ; adapter dùng Prisma raw SQL tham số hóa cho PostgreSQL. Không lấy riêng số model Prisma để kết luận số bảng nghiệp vụ.

| Nhóm | Các bảng chính | Quan hệ và mục đích |
| --- | --- | --- |
| Tài khoản và phiên | `users`, `sessions`, `profiles` | Danh tính, vai trò, phiên và ngày sinh |
| Bảo mật tài khoản | `login_failures`, `captchas`, `password_resets`, `member_contact_changes`, `email_otp_attempts`, `rate_limits` | CAPTCHA, OTP, đổi liên hệ và giới hạn yêu cầu |
| Thực đơn và kho | `products`, `ingredients`, `stocklog` | Sản phẩm/công thức, tồn và lịch sử biến động |
| Bàn và lịch | `tableshop`, `bookings`, `member_bookings` | Trạng thái bàn, khung đặt và chủ tài khoản của booking |
| Bán hàng và thanh toán | `orders`, `payments`, `requests` | Đơn, phiếu theo mục đích và kết quả chống ghi trùng |
| Thành viên | `ledger`, `rewards`, `vouchers`, `promos`, `member_original_phone` | Sổ ví/điểm, quà/voucher, chương trình và dữ liệu liên hệ cũ; lịch sử tài khoản không ghép theo điện thoại |
| Quản trị | `saleslog`, `expenses`, `shifts`, `roster`, `config`, `audit`, `feedback` | Doanh thu, chi, ca/lịch, cấu hình, nhật ký và góp ý |
| Email | `mail_templates`, `gmail_settings` | Mẫu thư và thông tin gửi được bảo vệ bằng khóa mã hóa ngoài DB |
| Điều phối giao dịch | `gate` | Khóa hàng dùng để tuần tự hóa giao dịch ghi của một cửa hàng trên PostgreSQL |

SQLite dùng `BEGIN IMMEDIATE` và hàng đợi trong tiến trình. PostgreSQL dùng transaction và khóa hàng `gate` cho giao dịch ghi. Cách này bảo vệ các cập nhật nhiều bảng trong phạm vi thiết kế một cửa hàng; chưa phải kết luận về khả năng mở rộng nhiều chi nhánh hoặc tải lớn. SQLite và PostgreSQL không đồng bộ dữ liệu tự động khi đổi `DATABASE_URL`.

## 7. Phiên, email và vận hành

Mật khẩu được băm bằng scrypt với salt riêng; phiên dùng cookie HttpOnly. API kiểm tra quyền, kiểm tra nguồn yêu cầu thay đổi dữ liệu và dùng truy vấn tham số hóa. Cookie thêm Secure trên Vercel hoặc khi bật `COOKIE_SECURE` cho HTTPS. Khóa rate limit lưu dưới dạng digest cùng thời hạn, không dùng địa chỉ client thô làm bản ghi.

Đổi/đặt lại mật khẩu thành công thu hồi phiên cũ. Cấu hình và mẫu email thông báo được đọc trước commit; SMTP chạy sau commit với thời gian chờ giới hạn. Gửi thông báo thất bại ghi `PASSWORD_NOTICE_UNAVAILABLE` và không rollback mật khẩu. Thư OTP phục vụ xác thực phải gửi thành công, không được bỏ qua như thư thông báo.

`GMAIL_CONFIG_KEY` bảo vệ cấu hình Gmail lưu DB và phải được giữ ổn định. Bản SQLite có thể lưu khóa trong thư mục dữ liệu; không đưa khóa này, database, session, OTP hoặc `.env` vào Git/gói phát hành. Với Vercel, sử dụng PostgreSQL bên ngoài và biến môi trường của đúng project. Sao lưu phải kiểm thử khôi phục ở môi trường riêng theo [README](../README.md).
