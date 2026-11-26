# Nguồn tài nguyên và giấy phép

Tài liệu ghi nguồn có thể đối chiếu từ gói source, giấy phép kèm theo và tài liệu gốc. Những tài nguyên thiếu hồ sơ nguồn được nêu rõ để không gán nhầm quyền sử dụng.

## 1. Ảnh và đồ họa

| Tài nguyên | Nguồn/ghi nhận | Phạm vi đã xác minh |
| --- | --- | --- |
| `client/public/images/cafe.webp` | Tài liệu dự án xác định là ảnh `coffee` của scikit-image, Rachel Michetti chụp tại Pikolo Espresso Bar; bản đóng gói đã chuyển WebP | [Tài liệu scikit-image](https://scikit-image.org/docs/0.21.x/api/skimage.data.html#skimage.data.coffee) ghi ảnh gốc CC0 bởi tác giả. Việc nhận diện file WebP trong dự án theo hồ sơ nguồn đi kèm, không có manifest chuyển đổi riêng |
| `berry.webp`, `cacao.webp`, `cake.webp`, `espresso.webp`, `juice.webp`, `latte.webp`, `matcha.webp`, `milk.webp`, `smoothie.webp`, `tea.webp` trong `client/public/images/` | Tài liệu cũ của dự án ghi là các minh họa dựng riêng cho đồ án | Gói source không kèm hồ sơ tác giả/giấy phép riêng cho từng ảnh. Không suy ra các ảnh này có cùng giấy phép CC0 với ảnh `coffee` |
| `client/public/images/booking-illustration.jpg` | Ảnh minh họa luồng đặt bàn trong gói source | Chưa có ghi nguồn và giấy phép riêng trong tài liệu được cung cấp; cần bổ sung hồ sơ nguồn hoặc thay bằng tài nguyên có quyền sử dụng rõ trước khi tái sử dụng ngoài phạm vi đã được chủ dự án cho phép |
| Biểu tượng thương hiệu và nét vẽ giao diện | Được thể hiện trực tiếp trong mã nguồn dự án | Giữ trong phạm vi tài sản của dự án; không gán giấy phép của thư viện cho các tài nguyên này |

Ảnh món là minh họa. Nếu thay bằng ảnh thật, ghi lại tác giả, URL nguồn hoặc hợp đồng/quyền sử dụng, ngày nhận và tên file để giữ được lịch sử nguồn.

## 2. Font

| Font | Chủ thể ghi trong giấy phép | Giấy phép kèm source |
| --- | --- | --- |
| Be Vietnam Pro | The Be Vietnam Pro Project Authors, 2021; [repository tác giả](https://github.com/bettergui/BeVietnamPro) | SIL Open Font License 1.1, [BeVietnamPro-OFL.txt](../client/public/fonts/BeVietnamPro-OFL.txt) |
| Poppins | The Poppins Project Authors, 2020; [repository tác giả](https://github.com/itfoundry/Poppins) | SIL Open Font License 1.1, [OFL.txt](../client/public/fonts/OFL.txt) |

Cả hai font được đóng gói cục bộ. Khi phân phối lại font, giữ thông tin bản quyền và giấy phép đi kèm; không coi giấy phép font là giấy phép cho toàn bộ ứng dụng.

## 3. Thư viện đóng gói cục bộ

| Thành phần | Cách dùng | Hồ sơ giấy phép |
| --- | --- | --- |
| React 18.2.0, ReactDOM 18.2.0, React Router DOM 5.3.4 | Dependency ứng dụng và bản trình duyệt nằm trong `client/public/vendor` cho giao diện đóng gói cũ | MIT; bản ghi kèm [MIT-LICENSES.txt](../client/public/vendor/MIT-LICENSES.txt) |
| JSZip | `client/src/export.js` tải bản vendor để tạo gói XLSX | Có lựa chọn MIT hoặc GPLv3 theo [JSZip-LICENSE.md](../client/public/vendor/JSZip-LICENSE.md); giữ nguyên hồ sơ giấy phép kèm bản phân phối |

Phiên bản dependency phục vụ build/runtime được khóa trong `package-lock.json`; danh sách trên chỉ nêu các bản vendor và tài nguyên cần ghi nguồn. Không dùng phiên bản vendor để suy ra phiên bản hoặc mức an toàn của mọi dependency trong ứng dụng. Kết quả audit phải gắn với lockfile và ngày chạy trong [Kiểm thử](Kiem-thu.md).

## 4. Tài nguyên và dịch vụ bên ngoài

VietQR được tạo từ URL dịch vụ `img.vietqr.io`; SePay xử lý webhook khi chủ dự án cấu hình tài khoản; Gmail gửi thư tài khoản qua SMTP. Các dịch vụ này không phải dữ liệu hoặc thư viện đã được sao chép đầy đủ vào repository. Chủ dự án cần dùng tài khoản và cấu hình thuộc quyền quản lý của mình.

Không ghi giá trị `DATABASE_URL`, `GMAIL_CONFIG_KEY`, `GMAIL_APP_PASSWORD`, `SEPAY_API_KEY`, mật khẩu seed hoặc thông tin khách hàng trong danh mục nguồn. Báo cáo kiểm thử chỉ ghi tên biến, kết quả và phạm vi đã đối chiếu.
