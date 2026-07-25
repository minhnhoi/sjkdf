/**
 * Mailer utility with dev fallback.
 *
 * Env vars:
 *   SMTP_HOST, SMTP_PORT, SMTP_SECURE ('true'|'false'),
 *   SMTP_USER, SMTP_PASS, SMTP_FROM (default: no-reply@manage-account-vip.local)
 *   OTP_DEV_MODE ('true' by default in development) —
 *     when true and no SMTP host configured, OTP được log ra console và
 *     trả về trong API response (chỉ để dev). Khi SMTP đã cấu hình đầy đủ
 *     hệ thống sẽ luôn gửi mail thật kể cả OTP_DEV_MODE=true.
 */
const nodemailer = require('nodemailer');
const { decrypt } = require('./encryption');

let cachedTransporter = null;
let cachedTransporterKey = null;

function isSmtpConfigured() {
  if (!process.env.SMTP_HOST || !process.env.SMTP_PORT) return false;
  const user = String(process.env.SMTP_USER || '').toLowerCase();
  const pass = String(process.env.SMTP_PASS || '');
  if (!user || !pass) return false;
  // Placeholder mặc định trong .env — coi như chưa cấu hình để không cố gửi thật.
  if (user.includes('your_email') || user === 'user@example.com') return false;
  if (pass.includes('your_app_password') || pass === 'changeme') return false;
  return true;
}

function isDevMode() {
  if (process.env.OTP_DEV_MODE === 'true') return true;
  if (process.env.OTP_DEV_MODE === 'false') return false;
  return process.env.NODE_ENV !== 'production';
}

function getTransporter() {
  if (!isSmtpConfigured()) return null;
  const key = [
    process.env.SMTP_HOST,
    process.env.SMTP_PORT,
    process.env.SMTP_SECURE,
    process.env.SMTP_USER,
    process.env.SMTP_PASS,
  ].join('|');
  if (cachedTransporter && cachedTransporterKey === key) return cachedTransporter;

  cachedTransporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT || 587),
    secure: process.env.SMTP_SECURE === 'true',
    auth: process.env.SMTP_USER
      ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS }
      : undefined,
  });
  cachedTransporterKey = key;
  return cachedTransporter;
}

/**
 * Build a transporter from a Service.settings object (per-category SMTP).
 * `service.settings.smtpPass` may be encrypted (iv:cipher) or plain — handle both.
 * Returns { transporter, from } or null if the service SMTP is not fully configured.
 */
function getServiceTransporter(service) {
  const s = service && service.settings;
  if (!s || !s.smtpHost || !s.smtpUser || !s.smtpPass) return null;

  let pass = String(s.smtpPass || '');
  if (pass.includes(':')) {
    try { const dec = decrypt(pass); if (dec) pass = dec; } catch (_) { /* keep raw */ }
  }

  const port = Number(s.smtpPort || 587);
  const secure = port === 465;
  const transporter = nodemailer.createTransport({
    host: s.smtpHost,
    port,
    secure,
    auth: { user: s.smtpUser, pass },
  });
  const fromName = s.mailFromName || 'Manage Account VIP';
  const from = `"${fromName.replace(/"/g, '')}" <${s.smtpUser}>`;
  return { transporter, from };
}

function otpEmailHtml({ code, purpose, appName = 'Manage Account VIP', ttlMinutes = 10 }) {
  const purposeText = {
    register: 'xác thực đăng ký tài khoản',
    login_2fa: 'xác thực đăng nhập (2FA)',
    reset: 'đặt lại mật khẩu',
  }[purpose] || 'xác thực';

  const currentYear = new Date().getFullYear();

  return `<!doctype html>
<html lang="vi">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Mã ${purposeText}</title>
</head>
<body style="margin:0;padding:0;background-color:#0f0c29;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:linear-gradient(135deg,#0f0c29 0%,#201c44 50%,#16162e 100%);padding:48px 16px;">
    <tr>
      <td align="center">
        <!-- Main Card -->
        <table role="presentation" width="100%" style="max-width:500px;background:#1a163f;border:1px solid rgba(255,255,255,0.08);border-radius:16px;box-shadow:0 10px 30px rgba(0,0,0,0.4);overflow:hidden;">
          
          <!-- Header/Brand -->
          <tr>
            <td style="padding:32px 32px 16px 32px;text-align:center;">
              <div style="font-size:13px;font-weight:700;letter-spacing:0.15em;color:#feca57;text-transform:uppercase;">${appName}</div>
            </td>
          </tr>

          <!-- Content -->
          <tr>
            <td style="padding:0 32px;text-align:center;color:#ffffff;">
              <h1 style="margin:0 0 12px 0;font-size:24px;font-weight:700;line-height:1.3;color:#ffffff;">Mã ${purposeText}</h1>
              <p style="margin:0;color:#b3b0d2;font-size:15px;line-height:1.5;">Nhập mã xác thực dưới đây để tiếp tục hành động của bạn. Mã có hiệu lực trong vòng <strong style="color:#ffffff;">${ttlMinutes} phút</strong>.</p>
            </td>
          </tr>

          <!-- OTP Code Block -->
          <tr>
            <td align="center" style="padding:32px 32px;">
              <div style="display:inline-block;padding:16px 24px;background:linear-gradient(135deg,#ff6b9d 0%,#feca57 100%);border-radius:12px;box-shadow:0 4px 15px rgba(255,107,157,0.3);">
                <!-- fix letter-spacing bằng cách bù margin-right để text luôn nằm chính giữa -->
                <span style="font-size:36px;letter-spacing:8px;margin-right:-8px;font-weight:800;color:#0f0c29;font-family:'Courier New',Courier,monospace;display:block;text-align:center;">${code}</span>
              </div>
            </td>
          </tr>

          <!-- Security Note -->
          <tr>
            <td style="padding:0 32px 32px 32px;">
              <div style="padding:16px;background:rgba(255,255,255,0.03);border-left:3px solid #ff6b9d;border-radius:4px;color:#a4a1c6;font-size:13px;line-height:1.6;text-align:left;">
                <strong>Lưu ý bảo mật:</strong> Nếu bạn không thực hiện thao tác này, vui lòng bỏ qua email an toàn. Tuyệt đối không chia sẻ mã này với bất kỳ ai, kể cả nhân viên hỗ trợ của chúng tôi.
              </div>
            </td>
          </tr>
        </table>

        <!-- Footer / Copyright -->
        <table role="presentation" width="100%" style="max-width:500px;margin-top:24px;">
          <tr>
            <td style="padding:0 16px;text-align:center;color:#6b6794;font-size:12px;line-height:1.6;">
              <p style="margin:0 0 8px 0;">&copy; ${currentYear} ${appName}. All rights reserved.</p>
              <p style="margin:0;">Đây là email tự động, vui lòng không phản hồi lại email này.</p>
            </td>
          </tr>
        </table>

      </td>
    </tr>
  </table>
</body>
</html>`;
}

/**
 * Send an OTP email. Returns:
 *   { delivered: true, devCode: null }        — mail sent via SMTP
 *   { delivered: false, devCode: '123456' }   — dev fallback, no SMTP configured
 * The devCode is only ever returned when isDevMode() is true AND SMTP unconfigured.
 */
async function sendOtpEmail({ to, code, purpose, service = null }) {
  const subjectMap = {
    register: '[Manage Account VIP] Mã xác thực đăng ký',
    login_2fa: '[Manage Account VIP] Mã xác thực đăng nhập',
    reset: '[Manage Account VIP] Mã đặt lại mật khẩu',
  };
  const subject = subjectMap[purpose] || '[Manage Account VIP] Mã xác thực';
  const appName = (service && service.settings && service.settings.mailFromName) || 'Manage Account VIP';
  const html = otpEmailHtml({ code, purpose, appName });
  const text = `Mã xác thực của bạn: ${code}\nMã có hiệu lực trong 10 phút.`;

  // 1) Prefer per-service SMTP (override) when the service supplies its own config.
  const svc = getServiceTransporter(service);
  if (svc) {
    try {
      await svc.transporter.sendMail({ from: svc.from, to, subject, text, html });
      return { delivered: true, devCode: null, via: 'service' };
    } catch (err) {
      console.error(`[mailer] service SMTP send failed (service=${service && service._id}): ${err.message}`);
      // Fall through to default .env SMTP as safety net.
    }
  }

  // 2) Fallback: global .env SMTP.
  const transporter = getTransporter();
  if (transporter) {
    try {
      await transporter.sendMail({
        from: process.env.SMTP_FROM || process.env.SMTP_USER || 'no-reply@manage-account-vip.local',
        to,
        subject,
        text,
        html,
      });
      return { delivered: true, devCode: null, via: 'env' };
    } catch (err) {
      // If SMTP fails but dev-mode enabled, fall back to dev behaviour so devs are unblocked.
      console.error('[mailer] SMTP send failed:', err.message);
      if (isDevMode()) {
        console.warn(`[mailer][DEV FALLBACK] OTP for ${to} (${purpose}): ${code}`);
        return { delivered: true, devCode: null };
      }
      throw err;
    }
  }

  if (isDevMode()) {
    // Chế độ dev: KHÔNG trả OTP về client — chỉ log ra console backend để lập trình viên xem.
    console.warn(`[mailer][DEV] OTP for ${to} (${purpose}): ${code}`);
    return { delivered: true, devCode: null };
  }

  throw new Error('SMTP chưa được cấu hình. Không thể gửi email OTP.');
}

module.exports = { sendOtpEmail, isSmtpConfigured, isDevMode, getServiceTransporter };
