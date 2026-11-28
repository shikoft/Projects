# Luồng phục vụ tại bàn (bản sửa tối thiểu từ CoVaKhoi(2))

- Nhân viên mở bàn hoặc check-in; trạng thái OCCUPIED có visit. Chỉ API work dành cho nhân viên/quản trị trả mã visit.
- Khách chọn bàn đã mở ở giỏ hàng, nhập mã phục vụ do nhân viên cấp; thành viên sở hữu booking CHECKED_IN không cần nhập mã. Đơn mang tableid và visit ngay từ khi tạo, kể cả tiền mặt chưa thu. Không tự chiếm bàn trống.
- Gọi thêm món tạo đơn mới cùng visit. POS phải chọn bàn khi DINE_IN; bàn trống được nhân viên mở, bàn đang dùng giữ visit cũ. TAKEAWAY và DELIVERY không cần bàn.
- Đơn cũ chưa gắn bàn có thể được gắn bằng mã đơn, số điện thoại và mã phục vụ; nhân viên có thể sửa liên kết cũ không còn active. Không chuyển đơn đã hoàn tất/hủy hoặc lượt đang hoạt động.
- Chỉ hoàn tất khi PAID và có liên kết bàn hợp lệ; còn đơn mở thì không trả bàn. Sau khi trả và dọn bàn, mã cũ hết hiệu lực.
- Cọc dùng cfg.hold và không vượt giờ kết thúc. Giữ quy tắc cọc/hoàn cọc, VietQR, ví, Gmail và cơ sở dữ liệu cũ; không thay đổi schema. QR nhận diện bàn chưa triển khai; QR thanh toán không đổi.
- Kiểm thử: node --test tests/table-visit.test.js; npm test; npm run test:e2e. PostgreSQL test chỉ dùng TEST_DATABASE_URL riêng, không chạy vào production.
