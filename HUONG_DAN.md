# Hướng dẫn dùng app Sinh hoạt lớp 1/8

Chị làm 2 việc một lần đầu tiên, sau đó mỗi tuần chỉ mở app và bấm điều hành.

## Việc 1 (một lần): bật GitHub Pages

1. Vào repo **UngDungSinhHoatLop** trên GitHub → **Settings** → **Pages**.
2. Mục *Build and deployment*: chọn **Deploy from a branch**, nhánh **main**, thư mục **/ (root)** → **Save**.
3. Chờ khoảng 1 phút, GitHub hiện link dạng
   `https://ngahuynhthispth-beep.github.io/UngDungSinhHoatLop/`
   Đó là link trang giáo viên của chị.

## Việc 2 (một lần): Publish bộ khóa Firebase

App dùng chung Firebase với Magic Class. File `database.rules.json` trong repo này
đã giữ nguyên toàn bộ khóa cũ của app quản lí lớp và thêm khóa cho app sinh hoạt.

1. Mở [Firebase Console](https://console.firebase.google.com) → dự án **quanlylophocconga**.
2. Menu trái: **Build → Realtime Database** → thẻ **Rules**.
3. Xoá nội dung cũ, dán toàn bộ nội dung file `database.rules.json` trong repo này vào.
4. Bấm **Publish**. (Không Publish thì app sinh hoạt chưa đọc/ghi được dữ liệu.)

## Lần đầu mở app

1. Mở link trang giáo viên, đăng nhập bằng email/mật khẩu Magic Class của chị.
2. App tự tạo sẵn 35 bạn chia 4 tổ, 10 nhóm iPad, tiêu chí mặc định và link riêng từng nhóm.
3. Vào **⚙️ Cài đặt + QR**: kiểm tra cách xếp tổ/nhóm, chọn tổ trưởng,
   rồi bấm **In thẻ QR** để in thẻ dán ở bàn từng nhóm
   (hoặc mở link từng nhóm trên iPad một lần và lưu vào màn hình chính).
   Link nhóm là link riêng — **đừng gửi vào nhóm phụ huynh**.

## Mỗi buổi sinh hoạt (khoảng 13–15 phút)

Máy của chị mở sẵn trang điều hành trong suốt buổi để nhận bài các nhóm gửi lên.

1. **Chuẩn bị:** ở **🎛 Điều hành**, đặt tên tuần (trong Cài đặt), chọn 3–5 tiêu chí tuần này,
   chiếu tiêu chí cho lớp đọc, rồi bấm **Chuyển sang: Tự đánh giá**.
2. **Tự đánh giá:** các nhóm dùng iPad quét QR của nhóm, từng bạn chạm tên mình,
   chạm mặt cho từng tiêu chí, khen bạn (bao nhiêu bạn cũng được, mỗi bạn chọn một lí do),
   bấm **Gửi cho cô**. Chị xem bản đồ tiến độ, bạn nào bấm nhầm thì chị bấm **Mở lại**.
3. **Tổ đánh giá:** bấm **Chuyển sang: Tổ đánh giá**. Bốn tổ họp cùng lúc trên iPad của tổ:
   bạn nào không ai có ý kiến thì bấm **Thống nhất** ngay; bạn nào có ý kiến thì tổ trao đổi
   lí do cụ thể rồi đánh giá lại. Tự đánh giá gốc của bạn vẫn được giữ để chị xem.
4. **Chiếu kết quả:** bấm **Chuyển sang: Chiếu kết quả**, mở thẻ **📺 Chiếu TV** chiếu lên tivi:
   kết quả đầy đủ 4 tổ, Gương sáng được khen nhiều và gợi ý bạn nói lí do khen.
5. **Kết thúc:** bấm **Chuyển sang: Kết thúc** để lưu tuần vào **🗓 Lịch sử tuần**
   (chỉ mình chị xem, có cả bạn lâu chưa được khen).

## Khi wifi yếu

iPad vẫn gửi được: bài được lưu tạm trên máy, góc trên màn hình hiện
“Wifi yếu — lưu tạm trên máy · chờ gửi …”. Khi có mạng lại, máy tự gửi lên,
chị không cần làm gì. Chỉ cần máy của chị mở trang điều hành lúc mạng trở lại
để nhận bài vào kết quả.

## Đổi cách xếp lớp

Trong **⚙️ Cài đặt + QR**: chuyển bạn sang nhóm khác bằng ô chọn cạnh tên,
thêm/xoá nhóm, đổi tổ trưởng, thêm/xoá tiêu chí trong ngân hàng.
Nhóm nằm trọn trong một tổ; thiếu iPad thì một nhóm 5 bạn vẫn được.
Nếu link QR của nhóm bị lộ, bấm **Tạo link mới** rồi in lại thẻ QR của nhóm đó.
