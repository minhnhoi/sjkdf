import { useEffect, useRef } from 'react';
import { getSocket } from '../api/socket';

/**
 * useRealtime(events, deps, options?)
 * events: { 'accounts:changed': (payload) => void, ... }
 * options.rooms: string[] – các room server-side cần join để chỉ nhận event
 *   liên quan (VD: ['account:<id>'], ['service:<id>']). Nếu không truyền,
 *   client chỉ nhận các event broadcast toàn hệ thống (dashboard, presence…).
 *
 * Server (backend/utils/realtime.js) đã whitelist prefix `account:` và
 * `service:`; hook sẽ tự emit `subscribe` khi mount và `unsubscribe` khi
 * unmount hoặc khi `rooms` thay đổi để tránh rò rỉ event.
 */
export default function useRealtime(events, deps = [], options = {}) {
  const handlersRef = useRef(events);
  handlersRef.current = events;

  const { rooms } = options;
  const roomsKey = Array.isArray(rooms) ? rooms.filter(Boolean).join('|') : '';

  useEffect(() => {
    const socket = getSocket();
    const bound = {};
    Object.keys(handlersRef.current || {}).forEach((evt) => {
      bound[evt] = (payload) => {
        try { handlersRef.current[evt]?.(payload); } catch (_) { /* silent */ }
      };
      socket.on(evt, bound[evt]);
    });

    const roomList = roomsKey ? roomsKey.split('|') : [];
    const subscribe = () => {
      if (roomList.length) socket.emit('subscribe', { rooms: roomList });
    };
    if (socket.connected) subscribe();
    // Re-subscribe sau khi reconnect (rooms bị mất sau khi ngắt kết nối)
    socket.on('connect', subscribe);

    return () => {
      Object.keys(bound).forEach((evt) => socket.off(evt, bound[evt]));
      socket.off('connect', subscribe);
      if (roomList.length && socket.connected) {
        socket.emit('unsubscribe', { rooms: roomList });
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, roomsKey]);
}

/**
 * Bắn (emit) event lên server. Có thể dùng để client báo cho những người khác
 * biết mình vừa thao tác (server nên xác thực & rebroadcast).
 */
export const emitRealtime = (event, payload) => {
  try { getSocket().emit(event, payload); } catch (_) { /* silent */ }
};
