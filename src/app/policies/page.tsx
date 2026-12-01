export default function Page() {
  return (
    <article className="container page policy">
      <p className="eyebrow">THÔNG TIN DÀNH CHO BẠN</p>
      <h1>Chính sách & điều khoản</h1>
      <h2>Đặt vé và giữ ghế</h2>
      <p>
        Ghế được giữ trong 10 phút kể từ khi xác nhận lựa chọn. Bạn có thể chọn tối đa 8 ghế mỗi
        lần. Đặt vé trực tuyến đóng trước suất chiếu 5 phút. Giá vé và khuyến mãi được hệ thống tính
        và xác minh tại bước tạo đơn.
      </p>
      <h2>Thanh toán</h2>
      <p>
        Chế độ giả lập chỉ dành cho phát triển và không thu tiền. VNPay/MoMo Sandbox chỉ được bật
        khi có cấu hình hợp lệ. Kết quả thanh toán được xác minh tại backend; việc quay về từ cổng
        thanh toán chưa đồng nghĩa với đơn đã thành công.
      </p>
      <h2>Hủy vé và hoàn tiền</h2>
      <p>
        Bạn có thể yêu cầu hủy vé chưa sử dụng trước giờ chiếu ít nhất 2 giờ. Đơn đã trả tiền chuyển
        sang trạng thái chờ đối soát hoàn tiền. Nhân viên xử lý hoàn tiền ngoài hệ thống cổng và ghi
        mã đối soát sau khi hoàn tất. Hệ thống không tuyên bố đã hoàn tiền cho đến khi được xác
        nhận. Điểm tích lũy từ đơn hủy được thu hồi.
      </p>
      <h2>Vé điện tử và check-in</h2>
      <p>
        Mã QR gắn với đơn đã thanh toán. Xuất trình tại rạp trong khoảng 2 giờ trước đến 30 phút sau
        giờ bắt đầu. Mỗi vé chỉ được check-in một lần. Không chia sẻ ảnh vé hoặc QR với người khác.
      </p>
      <h2>Thành viên và đánh giá</h2>
      <p>
        Mỗi 1.000 VNĐ thanh toán thành công được 1 điểm. Hạng Silver dưới 500 điểm, Gold từ 500
        điểm, Platinum từ 2.000 điểm. Khách có vé của phim đã chiếu mới được gửi đánh giá. Đánh giá
        có thể được ẩn khi không phù hợp.
      </p>
      <h2>Quyền riêng tư</h2>
      <p>
        Mật khẩu được băm bằng bcrypt. Phiên đăng nhập sử dụng cookie HttpOnly. Không lưu thông tin
        thẻ ngân hàng. Chỉ nhân viên được phân công rạp và quản trị viên mới được xử lý các nghiệp
        vụ tương ứng.
      </p>
      <h2>Dữ liệu minh họa</h2>
      <p>
        Phim, rạp, diễn viên, địa chỉ, bài viết và doanh thu seed là dữ liệu phục vụ phát triển,
        không phải thông tin kinh doanh hay danh mục phim phát hành thực tế.
      </p>
    </article>
  );
}
