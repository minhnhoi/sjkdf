// Socket.io realtime bus. Được init trong server.js sau khi tạo http server.
// Các controller import { broadcast } và gọi sau khi mutate DB thành công
// để mọi client đang online cập nhật UI theo thời gian thực (không cần F5).
//
// Frontend đang lắng nghe (xem src/api/socket.js):
//   accounts:changed | services:changed | dashboard:changed | access:changed
//   imap:status | otp:new | mail:new | claim:changed | presence
//
// Việc dùng io.emit (broadcast toàn hệ thống) là chủ ý: user muốn "tất cả các
// thao tác từ các người dùng với nhau" đều cập nhật realtime cho mọi người.
// Nếu về sau cần scope theo user, dùng ioInstance.to(`user:${uid}`).emit(...).

const jwt = require('jsonwebtoken');
const { Server } = require('socket.io');

let ioInstance = null;

function initRealtime(httpServer, { allowedOrigins = [], isDevLocalOrigin = () => false } = {}) {
  if (ioInstance) return ioInstance;

  ioInstance = new Server(httpServer, {
    path: '/socket.io',
    cors: {
      origin(origin, cb) {
        if (!origin) return cb(null, true);
        if (allowedOrigins.includes(origin)) return cb(null, true);
        if (process.env.NODE_ENV !== 'production' && isDevLocalOrigin(origin)) return cb(null, true);
        return cb(new Error(`Socket CORS blocked: ${origin}`), false);
      },
      credentials: true,
      methods: ['GET', 'POST'],
    },
    transports: ['websocket', 'polling'],
    pingInterval: 25000,
    pingTimeout: 20000,
  });

  // Auth handshake: JWT gửi qua socket.handshake.auth.token
  ioInstance.use(async (socket, next) => {
    try {
      const token = socket.handshake?.auth?.token
        || (socket.handshake?.headers?.authorization || '').replace(/^Bearer\s+/i, '');
      if (!token) return next(); // cho phép anonymous (chỉ nhận broadcast)
      const decoded = jwt.verify(token, process.env.JWT_SECRET);
      socket.data.userId = decoded.id;
      // Lấy role realtime để join room role:admin (dùng cho Trung tâm thông báo)
      try {
        const User = require('../models/User');
        const u = await User.findById(decoded.id).select('role').lean();
        socket.data.role = u?.role || 'user';
      } catch (_) { socket.data.role = 'user'; }
      return next();
    } catch (_e) {
      return next();
    }
  });

  // Chỉ chấp nhận các room có prefix hợp lệ để tránh client join bừa
  const ROOM_ALLOW = /^(account|service):[a-zA-Z0-9_-]{1,64}$/;
  const normalizeRooms = (input) => {
    const arr = Array.isArray(input) ? input : [input];
    return arr.filter((r) => typeof r === 'string' && ROOM_ALLOW.test(r));
  };

  ioInstance.on('connection', (socket) => {
    const uid = socket.data.userId;
    if (uid) {
      socket.join(`user:${uid}`);
      if (socket.data.role === 'admin') socket.join('role:admin');
      ioInstance.emit('presence', { userId: uid, online: true });
      socket.on('disconnect', () => {
        ioInstance.emit('presence', { userId: uid, online: false });
      });
    }

    // Client báo cho biết đang mở/hiển thị các entity nào => chỉ nhận event của chúng.
    // payload: { rooms: ['account:<id>', 'service:<id>', ...] }
    socket.on('subscribe', (payload) => {
      normalizeRooms(payload?.rooms).forEach((r) => socket.join(r));
    });
    socket.on('unsubscribe', (payload) => {
      normalizeRooms(payload?.rooms).forEach((r) => socket.leave(r));
    });

    // Typing indicator cho DM: client gửi { threadUserId, typing:boolean }
    // Server chỉ rebroadcast tới đúng đối phương / room admin để không leak.
    socket.on('typing', (payload) => {
      try {
        const threadUserId = String(payload?.threadUserId || '');
        if (!threadUserId) return;
        const fromUserId = socket.data.userId || null;
        if (!fromUserId) return;
        const fromRole = socket.data.role || 'user';
        const evt = { threadUserId, fromUserId: String(fromUserId), fromRole, typing: !!payload?.typing };
        // user → gửi tới tất cả admin
        if (fromRole !== 'admin') {
          ioInstance.to('role:admin').emit('typing', evt);
        } else {
          // admin → gửi tới user tương ứng
          ioInstance.to(`user:${threadUserId}`).emit('typing', evt);
        }
      } catch (_) { /* silent */ }
    });
  });

  return ioInstance;
}

function getIO() {
  return ioInstance;
}

// Broadcast tới toàn hệ thống. Không throw nếu io chưa init (VD unit test).
function broadcast(event, payload = {}) {
  try {
    if (ioInstance) ioInstance.emit(event, payload);
  } catch (e) {
    console.warn('[realtime] broadcast failed:', e.message);
  }
}

// Gửi riêng tới 1 user (dùng cho notification cá nhân).
function toUser(userId, event, payload = {}) {
  try {
    if (ioInstance && userId) ioInstance.to(`user:${userId}`).emit(event, payload);
  } catch (e) {
    console.warn('[realtime] toUser failed:', e.message);
  }
}

// Gửi tới 1 room bất kỳ (đã được whitelist ở connection handler).
function toRoom(room, event, payload = {}) {
  try {
    if (ioInstance && room) ioInstance.to(room).emit(event, payload);
  } catch (e) {
    console.warn('[realtime] toRoom failed:', e.message);
  }
}

// Chỉ những client đang xem card của account này mới nhận.
function toAccount(accountId, event, payload = {}) {
  if (!accountId) return;
  toRoom(`account:${accountId}`, event, payload);
}

// Chỉ những client đang mở trang service này mới nhận.
function toService(serviceId, event, payload = {}) {
  if (!serviceId) return;
  toRoom(`service:${serviceId}`, event, payload);
}

module.exports = { initRealtime, getIO, broadcast, toUser, toRoom, toAccount, toService };
