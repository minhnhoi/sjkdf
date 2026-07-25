// IMPORTANT: nạp biến môi trường TRƯỚC khi require bất cứ module nào đọc process.env
// ở scope top-level (đặc biệt là ./config/passport). Nếu require passport trước
// dotenv.config() thì GOOGLE_CLIENT_ID/FACEBOOK_APP_ID sẽ undefined và
// passport.use(GoogleStrategy) bị BỎ QUA — dẫn tới lỗi runtime
// "Unknown authentication strategy "google"".
const dotenv = require('dotenv');
dotenv.config();

const http = require('http');
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const cookieParser = require('cookie-parser');
const connectDB = require('./config/db');
const { errorHandler, notFound } = require('./middleware/errorHandler');
const { authLimiter } = require('./middleware/rateLimiter');
const { initRealtime } = require('./utils/realtime');
const passport = require('./config/passport');

// Validate critical env vars early
const REQUIRED_ENV = ['MONGODB_URI', 'JWT_SECRET', 'JWT_REFRESH_SECRET', 'ENCRYPTION_KEY'];
const missing = REQUIRED_ENV.filter((k) => !process.env[k]);
if (missing.length) {
  console.error(`\n[FATAL] Thiếu biến môi trường bắt buộc: ${missing.join(', ')}`);
  console.error('Hãy chạy `node setup.js` ở thư mục gốc dự án hoặc tạo file backend/.env từ .env.example\n');
  process.exit(1);
}
if (process.env.ENCRYPTION_KEY && process.env.ENCRYPTION_KEY.length !== 32) {
  console.warn('[WARN] ENCRYPTION_KEY nên có đúng 32 ký tự (AES-256).');
}

// Connect to Database, then seed + backfill publicId
connectDB().then(async () => {
  const seedDatabase = require('./config/seed');
  await seedDatabase();
  try {
    const User = require('./models/User');
    const n = await User.backfillPublicIds();
    if (n > 0) console.log(`🔢 Backfilled publicId cho ${n} tài khoản.`);
  } catch (e) {
    console.warn('[publicId backfill] lỗi:', e.message);
  }
});

const app = express();

// Trust proxy (needed when deployed behind Nginx/Heroku/etc. for rate-limit + secure cookies)
app.set('trust proxy', 1);

// Security Headers
app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));

// CORS
// Vite sẽ tự đổi sang port 5174, 5175... nếu 5173 đang bận.
// Vì vậy môi trường development cho phép mọi origin localhost/127.0.0.1 theo port bất kỳ.
const defaultLocalOrigins = [
  'http://localhost:5173',
  'http://localhost:5174',
  'http://localhost:5175',
  'http://127.0.0.1:5173',
  'http://127.0.0.1:5174',
  'http://127.0.0.1:5175',
];

const envOrigins = [process.env.FRONTEND_URL, process.env.FRONTEND_URLS]
  .filter(Boolean)
  .flatMap((value) => value.split(','))
  .map((value) => value.trim())
  .filter(Boolean);

const allowedOrigins = [...new Set([...defaultLocalOrigins, ...envOrigins])];
const isDevLocalOrigin = (origin) => /^https?:\/\/(localhost|127\.0\.0\.1):\d+$/.test(origin);

app.use(
  cors({
    origin(origin, cb) {
      if (!origin) return cb(null, true);
      if (allowedOrigins.includes(origin)) return cb(null, true);
      if (process.env.NODE_ENV !== 'production' && isDevLocalOrigin(origin)) return cb(null, true);
      return cb(new Error(`CORS blocked. Origin không được phép: ${origin}`), false);
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With'],
  })
);

// Body parsers
app.use(cookieParser());
app.use(passport.initialize());
app.use(express.json({ limit: '5mb' }));
app.use(express.urlencoded({ extended: true, limit: '5mb' }));

// Simple request logger in dev
if (process.env.NODE_ENV !== 'production') {
  app.use((req, _res, next) => {
    console.log(`[${new Date().toISOString()}] ${req.method} ${req.originalUrl}`);
    next();
  });
}

// Health & root
app.get('/', (_req, res) => res.json({ success: true, message: 'Manage Account VIP Backend API is running...' }));
app.get('/health', (_req, res) => res.json({ status: 'ok', uptime: process.uptime(), timestamp: Date.now() }));

// Rate-limit brute-force-sensitive endpoints
app.use('/api/auth', authLimiter);

// Routes
app.use('/api/auth', require('./routes/auth'));
app.use('/api/auth/oauth', require('./routes/oauth'));
app.use('/api/users', require('./routes/users'));
app.use('/api/services', require('./routes/services'));
app.use('/api/accounts', require('./routes/accounts'));
app.use('/api/access-requests', require('./routes/accessRequests'));
app.use('/api/service-access', require('./routes/serviceAccess'));
app.use('/api/dashboard', require('./routes/dashboard'));
app.use('/api/audit-logs', require('./routes/auditLogs'));
app.use('/api/messages', require('./routes/messages'));
app.use('/api/cloudinary', require('./routes/cloudinary'));
app.use('/api/music', require('./routes/music'));
app.use('/api/bee', require('./routes/bee'));
app.use('/api/ai-keys', require('./routes/aiKeys'));

// 404 + error handling
app.use(notFound);
app.use(errorHandler);

const PORT = process.env.PORT || 5000;
const httpServer = http.createServer(app);

// Socket.io realtime — cùng port với HTTP.
const io = initRealtime(httpServer, { allowedOrigins, isDevLocalOrigin });
app.set('io', io);

const server = httpServer.listen(PORT, () => {
  console.log(`Server running in ${process.env.NODE_ENV || 'development'} mode on port ${PORT}`);
  console.log(`Socket.io ready on ws://localhost:${PORT}/socket.io`);
});

// Graceful shutdown
const shutdown = (signal) => {
  console.log(`\n${signal} received. Shutting down gracefully...`);
  server.close(() => {
    console.log('HTTP server closed.');
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 10000).unref();
};
['SIGINT', 'SIGTERM'].forEach((sig) => process.on(sig, () => shutdown(sig)));

const isRecoverableRuntimeError = (err) => {
  const msg = `${err && err.message ? err.message : err || ''}`;
  const code = err && err.code;
  return code === 'ERR_OSSL_BAD_DECRYPT'
    || code === 'ETIMEDOUT'
    || code === 'ECONNRESET'
    || /socket timeout|imap|bad decrypt/i.test(msg);
};



// ------- Cron: auto-revoke expired access requests every 10 minutes -------
try {
  const { autoRevokeExpired } = require('./controllers/accessRequestController');
  setInterval(() => { autoRevokeExpired().catch(() => {}); }, 10 * 60 * 1000);
  setTimeout(() => { autoRevokeExpired().catch(() => {}); }, 15 * 1000); // chạy sớm sau khởi động
  console.log('[cron] auto-revoke expired access requests: mỗi 10 phút');
} catch (e) {
  console.warn('[cron] không thể khởi động auto-revoke:', e.message);
}

process.on('unhandledRejection', (err) => {
  console.error(`[unhandledRejection] ${err && (err.stack || err.message || err)}`);
  if (isRecoverableRuntimeError(err)) return;
  server.close(() => process.exit(1));
});
process.on('uncaughtException', (err) => {
  console.error(`[uncaughtException] ${err && err.stack}`);
  if (isRecoverableRuntimeError(err)) return;
  server.close(() => process.exit(1));
});
