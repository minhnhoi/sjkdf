/**
 * BeeContext — quản lý 2 trạng thái Bee:
 *  - visible: Bee có tồn tại trên màn hay không (toggle từ nút cạnh ❄ trên TopNavbar).
 *  - pinned : panel chat BeeTalk có được ghim ra giữa màn hay không.
 *             Mặc định = false → chỉ thấy con ong nhỏ bay ở góc.
 *             Click vào ong → pinned = true → mở panel chat.
 *             Đóng panel → pinned = false → trở lại con ong nhỏ.
 */
import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';

const BeeContext = createContext(null);
const VIS_KEY = 'bee.visible.v2';
const PIN_KEY = 'bee.pinned.v1';

export const BeeProvider = ({ children }) => {
  const [visible, setVisible] = useState(() => {
    try { return localStorage.getItem(VIS_KEY) !== '0'; } catch { return true; }
  });
  const [pinned, setPinned] = useState(() => {
    try { return localStorage.getItem(PIN_KEY) === '1'; } catch { return false; }
  });

  useEffect(() => {
    try { localStorage.setItem(VIS_KEY, visible ? '1' : '0'); } catch { /* noop */ }
  }, [visible]);
  useEffect(() => {
    try { localStorage.setItem(PIN_KEY, pinned ? '1' : '0'); } catch { /* noop */ }
  }, [pinned]);

  // Tắt Bee từ navbar cũng phải bỏ ghim.
  useEffect(() => { if (!visible && pinned) setPinned(false); }, [visible, pinned]);

  const show = useCallback(() => setVisible(true), []);
  const hide = useCallback(() => setVisible(false), []);
  const toggle = useCallback(() => setVisible((v) => !v), []);

  const pin = useCallback(() => { setVisible(true); setPinned(true); }, []);
  const unpin = useCallback(() => setPinned(false), []);
  const togglePin = useCallback(() => setPinned((p) => !p), []);

  return (
    <BeeContext.Provider value={{ visible, pinned, show, hide, toggle, pin, unpin, togglePin }}>
      {children}
    </BeeContext.Provider>
  );
};

export const useBee = () => {
  const ctx = useContext(BeeContext);
  if (!ctx) return {
    visible: true, pinned: false,
    show: () => {}, hide: () => {}, toggle: () => {},
    pin: () => {}, unpin: () => {}, togglePin: () => {},
  };
  return ctx;
};
