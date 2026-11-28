# Thực đơn, topping và kiểm tra giá

48 mã món có chính sách tùy chỉnh riêng. Cà phê, trà trái cây, matcha/sữa, nước ép/sinh tố và bánh ngọt có lựa chọn khác nhau. M01 Espresso chỉ có S, không đá; bánh theo phần, không topping, đường hay đá. Các món mới không tự nhận topping chung. Mỗi ly tối đa một topping.

Khách hàng, POS và giỏ hàng sửa lại cùng dùng Customize; Bootstrap cung cấp lựa chọn và giá công khai. Backend đọc chính sách trực tiếp từ sản phẩm và config, xác thực size/đường/đá/topping, tính lại giá, ghi snapshot công thức và định lượng. Không chấp nhận giá do client gửi. Phiếu nhân viên và tra cứu hiển thị tùy chỉnh. API quote trả tổng và các dòng đã tính giá (không trả công thức kho). POS cũng xác nhận expectedTotal.

Admin > Thực đơn > Topping: cấu hình tên, phụ thu và định lượng một nguyên liệu có thật trong kho cho từng món; tối đa 12 lựa chọn. Lưu cấu hình trong JSON của config, không đổi schema, không reset dữ liệu. Khôi phục mặc định chỉ xóa override của món. Giá mặc định +5.000đ/topping và phụ phí size giữ nguyên. Không tự thêm tồn kho hoặc gán trân châu vào syrup: thêm nguyên liệu thực vào kho rồi cấu hình nếu quán muốn bán trân châu/kem. Định lượng mặc định là đề xuất dựa trên các nhóm nguyên liệu hiện có; trái cây và syrup vẫn là kho gộp, chưa phân riêng từng hương vị. Nguyên liệu được kiểm tra và trừ ở PREPARING như trước; chưa giữ kho ở checkout. Voucher TOPPING chỉ giảm tối đa giá một topping thực tế và mệnh giá voucher. Đơn hàng cũ giữ snapshot trước đây; giỏ hàng cũ có thể sửa tùy chỉnh nếu bị từ chối.

Ảnh sản phẩm và dữ liệu kinh doanh hiện tại được giữ nguyên trong bản sửa logic này.
