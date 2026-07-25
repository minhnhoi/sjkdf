import React, { useState } from 'react';
import './IntroOverlay.css';

const SESSION_KEY = 'welcomeShown.v1';

const WelcomeOverlay = () => {
  const [show, setShow] = useState(() => {
    try { return sessionStorage.getItem(SESSION_KEY) !== '1'; } catch { return true; }
  });
  const [fading, setFading] = useState(false);

  const close = () => {
    setFading(true);
    try { sessionStorage.setItem(SESSION_KEY, '1'); } catch {}
    setTimeout(() => setShow(false), 500);
  };

  if (!show) return null;

  return (
    <div className={`welcome-overlay ${fading ? 'is-fading' : ''}`} role="dialog" aria-modal="true">
      <div className="welcome-card welcome-card--xl">
        <div className="welcome-badge">✨ Premium Vault Platform</div>
        <h2 className="welcome-title">Chào mừng đến <span>Manage Account VIP</span></h2>
        <p className="welcome-sub">
          Trung tâm quản lý tài khoản – dịch vụ – mật khẩu toàn diện, giúp bạn và đội nhóm
          làm chủ mọi credential ở một nơi duy nhất: bảo mật, tiện lợi và đẹp mắt.
        </p>

        <div className="welcome-grid">
          <div className="welcome-feat">
            <div className="welcome-feat__ico">🔐</div>
            <div>
              <b>Kho tài khoản mã hoá</b>
              <p>Lưu email, mật khẩu, 2FA, IMAP an toàn theo tiêu chuẩn cao. Mask dữ liệu nhạy cảm, chỉ hiển thị khi cần.</p>
            </div>
          </div>
          <div className="welcome-feat">
            <div className="welcome-feat__ico">🗂️</div>
            <div>
              <b>Phân loại theo dịch vụ</b>
              <p>Sắp xếp tài khoản theo dịch vụ, nhóm, tag; tìm kiếm tức thì và mở nhanh chi tiết từng dịch vụ.</p>
            </div>
          </div>
          <div className="welcome-feat">
            <div className="welcome-feat__ico">👥</div>
            <div>
              <b>Chia sẻ &amp; phân quyền</b>
              <p>Cấp quyền truy cập cho thành viên, gửi yêu cầu, quản lý audit log minh bạch mọi thao tác.</p>
            </div>
          </div>
          <div className="welcome-feat">
            <div className="welcome-feat__ico">📬</div>
            <div>
              <b>Đọc mail &amp; nhận OTP</b>
              <p>Tích hợp IMAP để nhận mã OTP, đọc email dịch vụ ngay trong ứng dụng mà không cần mở hộp thư ngoài.</p>
            </div>
          </div>
          <div className="welcome-feat">
            <div className="welcome-feat__ico">🛡️</div>
            <div>
              <b>Đăng nhập an toàn</b>
              <p>Xác thực 2 bước qua OTP email, CAPTCHA chống bot, rate-limit &amp; audit log theo dõi truy cập.</p>
            </div>
          </div>
          <div className="welcome-feat">
            <div className="welcome-feat__ico">🎵</div>
            <div>
              <b>Nghe nhạc khi làm việc</b>
              <p>Trình phát nhạc tích hợp góc phải – thêm link hoặc file, chế độ tuần tự / ngẫu nhiên / theo STT.</p>
            </div>
          </div>
          <div className="welcome-feat">
            <div className="welcome-feat__ico">❄️</div>
            <div>
              <b>Hiệu ứng &amp; giao diện</b>
              <p>Chủ đề Sáng / Tối, hiệu ứng tuyết, banner marquee và nhiều tuỳ biến giao diện.</p>
            </div>
          </div>
          <div className="welcome-feat">
            <div className="welcome-feat__ico">🌐</div>
            <div>
              <b>Đa ngôn ngữ</b>
              <p>Hỗ trợ chuyển đổi ngôn ngữ, tối ưu cho cả người dùng cá nhân lẫn đội nhóm chuyên nghiệp.</p>
            </div>
          </div>
        </div>

        <div className="welcome-note">
          Mẹo: nhấn nút <b>Music</b> góc phải dưới để mở trình phát, và biểu tượng bông tuyết để bật/tắt hiệu ứng.
        </div>

        <button className="ok-btn" onClick={close}>Bắt đầu khám phá →</button>
      </div>
    </div>
  );
};

export default WelcomeOverlay;
