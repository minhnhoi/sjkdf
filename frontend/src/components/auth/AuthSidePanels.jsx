import React, { useEffect, useState } from 'react';
import { FiShield, FiZap, FiBarChart2, FiKey, FiUserPlus, FiCheckCircle } from 'react-icons/fi';
import api from '../../api/axios';

const IMG = (name) => `${import.meta.env.BASE_URL}images/${name}`;
const shieldHero      = IMG('shield-hero.png');
const icUsers         = IMG('ic-users.png');
const icShieldBlue    = IMG('ic-shield-blue.png');
const icPadlockOrange = IMG('ic-padlock-orange.png');

const HEALTH_URL = (() => {
  const base = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';
  return base.replace(/\/api\/?$/, '') + '/health';
})();

/**
 * Nội dung hero + benefits cho từng ngữ cảnh trang auth.
 * Giữ chung layout với LoginPage, chỉ đổi copywriting + icon để phù hợp.
 */
const VARIANTS = {
  login: {
    title: ['Chào mừng', 'trở lại!'],
    subtitle: (
      <>Đăng nhập để truy cập và quản lý<br />tài khoản của bạn một cách <span className="sv-accent">an toàn.</span></>
    ),
    benefits: [
      { tone: 'purple',  icon: <FiShield />,     title: 'Bảo mật tối đa',       body: <>Mã hóa AES-256, 2FA,<br />bảo vệ nhiều lớp</> },
      { tone: 'cyan',    icon: <FiZap />,        title: 'Truy cập nhanh chóng', body: <>Đồng bộ đa thiết bị,<br />tốc độ vượt trội</> },
      { tone: 'emerald', icon: <FiBarChart2 />,  title: 'Kiểm soát toàn diện',  body: <>Audit log chi tiết,<br />quản lý thông minh</> },
    ],
  },
  register: {
    title: ['Tạo tài khoản', 'Secure Vault'],
    subtitle: (
      <>Chỉ mất một phút để bắt đầu bảo vệ<br />toàn bộ tài khoản của bạn <span className="sv-accent">chuyên nghiệp.</span></>
    ),
    benefits: [
      { tone: 'purple',  icon: <FiUserPlus />,    title: 'Đăng ký miễn phí',      body: <>Chỉ cần Gmail chuẩn,<br />không thẻ tín dụng</> },
      { tone: 'cyan',    icon: <FiShield />,      title: 'Bảo mật ngay từ đầu',   body: <>2FA bắt buộc,<br />mật khẩu hash bcrypt</> },
      { tone: 'emerald', icon: <FiCheckCircle />, title: 'Sẵn sàng dùng liền',    body: <>Xác minh OTP email,<br />kích hoạt trong 1 phút</> },
    ],
  },
  forgot: {
    title: ['Khôi phục', 'quyền truy cập'],
    subtitle: (
      <>Chúng tôi sẽ gửi mã OTP để bạn<br />lấy lại tài khoản một cách <span className="sv-accent">an toàn.</span></>
    ),
    benefits: [
      { tone: 'purple',  icon: <FiKey />,        title: 'Đặt lại trong 3 bước',   body: <>Email → OTP → mật khẩu mới,<br />tối đa 2 phút</> },
      { tone: 'cyan',    icon: <FiShield />,     title: 'Xác minh email OTP',     body: <>Mã 6 số, hạn 10 phút,<br />không thể đoán</> },
      { tone: 'emerald', icon: <FiCheckCircle />,title: 'Thu hồi phiên cũ',       body: <>Mọi thiết bị đăng nhập cũ<br />sẽ bị vô hiệu hoá</> },
    ],
  },
  oauth: {
    title: ['Xác thực', 'đăng nhập'],
    subtitle: (
      <>Hoàn tất bước xác minh OTP để bảo vệ<br />tài khoản mạng xã hội của bạn <span className="sv-accent">tuyệt đối.</span></>
    ),
    benefits: [
      { tone: 'purple',  icon: <FiShield />,      title: 'Liên kết an toàn',      body: <>OAuth chuẩn OpenID,<br />không lưu mật khẩu</> },
      { tone: 'cyan',    icon: <FiKey />,         title: 'Xác minh 2 lớp',        body: <>OTP 6 số qua email,<br />chống chiếm tài khoản</> },
      { tone: 'emerald', icon: <FiCheckCircle />, title: 'Phiên đăng nhập bảo vệ',body: <>Token JWT ngắn hạn,<br />refresh httpOnly</> },
    ],
  },
};

export function AuthLeftPanel({ variant = 'login' }) {
  const v = VARIANTS[variant] || VARIANTS.login;
  return (
    <section className="sv-col-left">
      <h1 className="sv-hero">
        <span>{v.title[0]}</span>
        <span className="sv-hero-grad">{v.title[1]}</span>
      </h1>
      <p className="sv-hero-sub">{v.subtitle}</p>
      <ul className="sv-benefits">
        {v.benefits.map((b) => (
          <li key={b.title}>
            <span className={`sv-bicon sv-bicon--${b.tone}`}>{b.icon}</span>
            <div>
              <div className="sv-btitle">{b.title}</div>
              <div className="sv-btext">{b.body}</div>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

const QUOTES = {
  login:    { title: 'An toàn · Nhanh chóng · Đáng tin cậy', body: 'Giải pháp quản lý tài khoản chuyên nghiệp được hàng ngàn người dùng tin tưởng.' },
  register: { title: 'Bắt đầu hành trình bảo mật',          body: 'Tham gia cộng đồng người dùng đề cao quyền riêng tư và kiểm soát dữ liệu.' },
  forgot:   { title: 'Bình tĩnh, chúng tôi lo phần còn lại', body: 'Quy trình khôi phục được bảo vệ bằng OTP một lần, mọi phiên cũ tự động bị thu hồi.' },
  oauth:    { title: 'Đăng nhập mạng xã hội an toàn', body: 'OAuth kết hợp OTP email đảm bảo chỉ đúng bạn mới truy cập được tài khoản.' },
};

export function AuthRightPanel({ variant = 'login' }) {
  const [totalAccounts, setTotalAccounts] = useState(null);
  const [status, setStatus] = useState('online');

  useEffect(() => {
    let alive = true;
    api.get('/dashboard/public-stats')
      .then(r => { if (alive && r.data && typeof r.data.totalAccounts === 'number') setTotalAccounts(r.data.totalAccounts); })
      .catch(() => {});
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    let alive = true;
    const ping = async () => {
      try {
        const ctrl = new AbortController();
        const to = setTimeout(() => ctrl.abort(), 5000);
        const res = await fetch(HEALTH_URL, { signal: ctrl.signal, cache: 'no-store' });
        clearTimeout(to);
        if (!alive) return;
        setStatus(res.ok ? 'online' : 'offline');
      } catch { if (alive) setStatus('offline'); }
    };
    ping();
    const iv = setInterval(ping, 15000);
    return () => { alive = false; clearInterval(iv); };
  }, []);

  const isOffline = status === 'offline';
  const q = QUOTES[variant] || QUOTES.login;
  const formatCount = (n) => (n == null ? '—' : n.toLocaleString('vi-VN'));

  return (
    <section className="sv-col-right">
      <div className="sv-hero-shield">
        <div className="sv-hero-glow" />
        <img src={shieldHero} alt="Shield" />
      </div>
      <div className="sv-stats">
        <div className={`sv-stats-head sv-status sv-status--${isOffline ? 'offline' : 'online'}`}>
          <span>{isOffline ? 'HỆ THỐNG TẠM GIÁN ĐOẠN' : 'HỆ THỐNG HOẠT ĐỘNG 24/7'}</span>
          <span className="sv-live-dot" aria-label={isOffline ? 'Backend offline' : 'Backend online'} />
        </div>
        <div className="sv-stat-row">
          <div className="sv-stat-ic"><img src={icUsers} alt="" /></div>
          <div><div className="sv-stat-val">{formatCount(totalAccounts)}</div><div className="sv-stat-lb">Tài khoản đang quản lý</div></div>
        </div>
        <div className="sv-stat-row">
          <div className="sv-stat-ic"><img src={icShieldBlue} alt="" /></div>
          <div><div className="sv-stat-val">99.98%</div><div className="sv-stat-lb">Thời gian hoạt động</div></div>
        </div>
        <div className="sv-stat-row">
          <div className="sv-stat-ic"><img src={icPadlockOrange} alt="" /></div>
          <div><div className="sv-stat-val">256-bit</div><div className="sv-stat-lb">Mã hóa bảo mật</div></div>
        </div>
      </div>
      <div className="sv-quote">
        <div className="sv-quote-mark sv-qm-l">“</div>
        <div className="sv-quote-mark sv-qm-r">”</div>
        <div className="sv-quote-title">{q.title}</div>
        <p className="sv-quote-body">{q.body}</p>
      </div>
    </section>
  );
}
