import React, { useState } from 'react';
import TopNavbar from './TopNavbar';
import Sidebar from './Sidebar';
import Footer from './Footer';
import CommandPalette from '../common/CommandPalette';
import ShortcutsHelp from '../common/ShortcutsHelp';
import { useSnow } from '../../context/SnowContext';
import '../../styles/sidebar.css';
import '../../styles/app-bg.css';

const SPACE_BG = `${import.meta.env.BASE_URL}images/app-bg.png`;

const AppLayout = ({ children }) => {
  const [showSidebar, setShowSidebar] = useState(false);
  const { snowOn, toggleSnow } = useSnow();

  const toggleSidebar = () => setShowSidebar((s) => !s);
  const hideSidebar = () => setShowSidebar(false);

  return (
    <div className="app-container app-cosmic d-flex flex-column min-vh-100">
      {/* Background đồng bộ với màn hình login: ảnh space + overlay tím sâu */}
      <img src={SPACE_BG} alt="" aria-hidden="true" className="app-cosmic-bg" />
      <div className="app-cosmic-bg-overlay" aria-hidden="true" />

      <TopNavbar onToggleSidebar={toggleSidebar} snowOn={snowOn} onToggleSnow={toggleSnow} />

      <div className="d-flex flex-grow-1 position-relative" style={{ zIndex: 1 }}>
        <Sidebar show={showSidebar} onHide={hideSidebar} />

        {showSidebar && (
          <div
            className="sidebar-backdrop position-fixed w-100 h-100 d-lg-none"
            onClick={hideSidebar}
            style={{
              top: 'var(--navbar-height)',
              left: 0,
              backgroundColor: 'rgba(0,0,0,0.4)',
              zIndex: 1010,
            }}
          />
        )}

        <main className="main-content d-flex flex-column">
          <div className="flex-grow-1 animate-slide-up">{children}</div>
        </main>
      </div>

      <Footer />

      {/* Snow được mount ở root (main.jsx) để không reset khi chuyển trang */}
      <CommandPalette />
      <ShortcutsHelp />
    </div>
  );
};

export default AppLayout;
