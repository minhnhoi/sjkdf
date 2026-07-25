import { io } from 'socket.io-client';

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';
const SOCKET_URL = import.meta.env.VITE_SOCKET_URL || API_URL.replace(/\/api\/?$/, '');

let socket = null;
let listenersBound = false;

function onStorage(e) {
  if (e.key === 'token' && socket) {
    socket.auth = { token: e.newValue };
    try { socket.disconnect().connect(); } catch (_) {}
  }
}
function onLogout() { disconnectSocket(); }

export const getSocket = () => {
  if (socket) return socket;

  const token = localStorage.getItem('token');
  socket = io(SOCKET_URL, {
    withCredentials: true,
    autoConnect: true,
    reconnection: true,
    reconnectionAttempts: 20,
    reconnectionDelay: 800,
    reconnectionDelayMax: 5000,
    timeout: 10000,
    transports: ['websocket', 'polling'],
    auth: { token },
  });

  socket.on('connect', () => {
    const t = localStorage.getItem('token');
    if (t && socket.auth) socket.auth.token = t;
  });

  if (!listenersBound) {
    listenersBound = true;
    window.addEventListener('storage', onStorage);
    window.addEventListener('auth-logout', onLogout);
  }

  return socket;
};

export const disconnectSocket = () => {
  if (socket) {
    try { socket.removeAllListeners(); socket.disconnect(); } catch (_) {}
    socket = null;
  }
};
