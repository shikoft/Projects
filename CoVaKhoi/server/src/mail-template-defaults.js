export const mailTemplateDefaults = {
  reset: {
    subject: 'Cỏ & Khói · Đặt lại mật khẩu',
    body: 'Chào bạn,\n\nBạn vừa yêu cầu đặt lại mật khẩu tài khoản Cỏ & Khói.\n\nMã xác nhận: {{otp}}\nMã có hiệu lực trong 15 phút.\n\nNếu bạn không yêu cầu đặt lại mật khẩu, hãy bỏ qua thư này.\n\nCỏ & Khói',
  },
  contact: {
    subject: 'Cỏ & Khói · Xác nhận đổi thông tin',
    body: 'Chào bạn,\n\nBạn vừa yêu cầu đổi email hoặc số điện thoại của tài khoản Cỏ & Khói. Đây là mã gửi đến {{label}}.\n\nMã xác nhận: {{otp}}\nMã có hiệu lực trong 15 phút.\n\nNếu bạn không yêu cầu thay đổi, hãy bỏ qua thư này.\n\nCỏ & Khói',
  },
  notice: {
    subject: 'Cỏ & Khói · Mật khẩu đã thay đổi',
    body: 'Chào bạn,\n\nMật khẩu tài khoản Cỏ & Khói của bạn vừa được thay đổi.\n\nNếu bạn không thực hiện thao tác này, hãy dùng chức năng Quên mật khẩu và liên hệ quán.\n\nCỏ & Khói',
  },
};
