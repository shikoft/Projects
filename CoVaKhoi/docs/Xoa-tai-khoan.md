# Xóa tài khoản

Khách: tài khoản > Xóa tài khoản > mật khẩu > OTP Gmail (6 số/15 phút, cooldown và 5 lần sai) > xác nhận XOA. Backend đặt deadline 240 giờ, thu hồi tất cả phiên, khóa hoạt động mua hàng/đặt bàn/đổi thông tin/ví, nhưng cho phép khách trước đó hoạt động đăng nhập giới hạn để hủy. Hủy phải xác nhận mật khẩu trước hạn. Sau hạn, xử lý tự động khi có API request hoặc cron /api/health hằng ngày; gói Hobby không bảo đảm chạy đúng từng phút. Không xóa sớm.

Admin: Nhân sự/Thành viên có thao tác xóa; nhập mật khẩu quản trị và XOA. Khách cũng có 10 ngày; quản trị có thể hủy khi cần đối soát. Nhân viên xóa ngay sau kết ca; hủy lịch phân ca tương lai, không xóa lịch sử. Không cho xóa ADMIN, không cho kích hoạt lại tài khoản đã xóa.

Bảo vệ giao dịch: từ chối khi ví khác 0, đơn/lịch đặt còn mở, phiếu PENDING/REFUND_DUE hoặc ca nhân viên còn mở. Kiểm tra lại lúc hết hạn; nếu phát sinh vấn đề, giữ chờ xử lý và thử lại. Ví hoàn cho đơn đã xóa tài khoản chuyển sang hoàn tiền thủ công. Lưu tombstone ẩn danh trong users để giữ khóa ngoại của sổ cái, ca làm và lịch sử; xóa hồ sơ, mã, phiên, thông tin đăng nhập và phản hồi cá nhân. Hóa đơn, thông tin giao nhận đã ghi nhận trong chứng từ và audit vẫn giữ phục vụ đối soát; đây không phải xóa mọi dữ liệu giao dịch/backups. Điểm/voucher không còn sử dụng. Email được giải phóng để đăng ký mới, không tự khôi phục quyền lợi cũ.

Migration chỉ thêm bảng account_deletions, account_delete_codes và index. Không reset dữ liệu hay thay cấu hình Gmail/thanh toán. Không rollback sang mã trước tính năng khi có yêu cầu đang chờ xóa (mã cũ không hỗ trợ hủy/giám sát deadline).
