import React, { useEffect, useState } from 'react';
import { Modal, Table } from 'react-bootstrap';

const SHORTCUTS = [
  { keys: ['Ctrl', 'K'], desc: 'Mở Command Palette (tìm & chạy lệnh nhanh)' },
  { keys: ['/'], desc: 'Mở Command Palette (khi không nhập text)' },
  { keys: ['?'], desc: 'Hiện bảng phím tắt này' },
  { keys: ['G', 'D'], desc: 'Đi tới Dashboard' },
  { keys: ['G', 'V'], desc: 'Đi tới Kho Acc' },
  { keys: ['G', 'A'], desc: 'Đi tới Yêu cầu truy cập' },
  { keys: ['G', 'P'], desc: 'Đi tới Hồ sơ' },
  { keys: ['G', 'S'], desc: 'Đi tới Cài đặt' },
  { keys: ['G', 'L'], desc: 'Đi tới Nhật ký hoạt động (admin)' },
  { keys: ['G', 'U'], desc: 'Đi tới Người dùng (admin)' },
  { keys: ['Esc'], desc: 'Đóng modal / palette' },
];

// Global keybindings: `?` toggle help; `G` then a target key navigates.
const ShortcutsHelp = () => {
  const [show, setShow] = useState(false);

  useEffect(() => {
    let gTimer = null;
    let waitingG = false;

    const inField = () => /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || '')
      || document.activeElement?.isContentEditable;

    const go = (path) => { window.location.hash = `#${path}`; };

    const onKey = (e) => {
      if (inField()) return;
      // '?' key (Shift + /)
      if (e.key === '?' ) {
        e.preventDefault();
        setShow((s) => !s);
        return;
      }
      if (e.key === 'g' || e.key === 'G') {
        waitingG = true;
        clearTimeout(gTimer);
        gTimer = setTimeout(() => { waitingG = false; }, 900);
        return;
      }
      if (waitingG) {
        const map = { d: '/dashboard', v: '/my-vault', a: '/access-requests', p: '/profile', s: '/settings', l: '/audit-logs', u: '/users' };
        const path = map[e.key.toLowerCase()];
        if (path) { e.preventDefault(); go(path); }
        waitingG = false;
        clearTimeout(gTimer);
      }
    };

    window.addEventListener('keydown', onKey);
    return () => { window.removeEventListener('keydown', onKey); clearTimeout(gTimer); };
  }, []);

  return (
    <Modal show={show} onHide={() => setShow(false)} centered>
      <Modal.Header closeButton>
        <Modal.Title>Phím tắt bàn phím</Modal.Title>
      </Modal.Header>
      <Modal.Body>
        <Table borderless size="sm" className="mb-0">
          <tbody>
            {SHORTCUTS.map((s, i) => (
              <tr key={i}>
                <td style={{ width: 180 }}>
                  {s.keys.map((k, idx) => (
                    <React.Fragment key={idx}>
                      <kbd className="me-1">{k}</kbd>
                      {idx < s.keys.length - 1 && <span className="text-muted small me-1">rồi</span>}
                    </React.Fragment>
                  ))}
                </td>
                <td className="text-secondary">{s.desc}</td>
              </tr>
            ))}
          </tbody>
        </Table>
      </Modal.Body>
    </Modal>
  );
};

export default ShortcutsHelp;
