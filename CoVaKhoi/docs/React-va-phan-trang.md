# ReactJS và phân trang — Cỏ & Khói

- JSX/Props/State/Function Component: Card, Menu, Staff, DataTable, PageBar.
- Hooks: useState, useEffect, usePage và useRemotePage; lọc trước khi phân trang, về trang đầu khi đổi bộ lọc/kích thước, tự giới hạn trang khi dữ liệu giảm.
- Context API: Store/useStore trong Common.jsx và Provider trong main.jsx.
- React Router DOM: BrowserRouter, Route, Switch, Link.
- Class Component: ErrorBoundary, dùng lifecycle để hiển thị phương án tải lại khi render lỗi.
- Styling: CSS gốc, responsive, điều khiển MUI giới hạn trong component mới.
- Material UI: Pagination, TextField, Button.
- Working with Form: form góp ý dùng React Hook Form + Yup, xác thực và thông báo lỗi.
- Call API: Axios POST /api/feedback; API fetch hiện có được giữ cho các chức năng còn lại.

Phân trang menu 12 món (12/24/48), POS 6 món (6/12/24), bảng 10 dòng (10/20/50).
Các danh sách lớn ở Staff, lịch sử thành viên và nhật ký/chi phí/ca làm ở Admin gọi GET /api/list với resource, page, pageSize.
API kiểm tra quyền, COUNT, LIMIT/OFFSET, thứ tự xác định và giới hạn kích thước.
Bảng danh mục sản phẩm/nhân sự và voucher/phần thưởng sử dụng phân trang client trên bộ dữ liệu hiện có.
API tổng hợp cũ vẫn tương thích; giao diện mới dùng compact=1 cho phần tổng hợp.
Không phân trang sơ đồ bàn, giỏ hàng, chi tiết hóa đơn, thống kê hoặc các danh sách cấu hình cố định.
Không thay đổi cấu trúc cơ sở dữ liệu, dữ liệu, Gmail hoặc thanh toán.
