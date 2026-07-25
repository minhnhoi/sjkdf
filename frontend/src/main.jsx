/**
 * main.jsx — Bootstrap 3-phase để intro video mượt trên fullscreen,
 * đồng thời giữ nút bật/tắt âm thanh (MusicPlayer) luôn xuất hiện
 * ngay khi intro kết thúc và chuyển cảnh cực mượt sang app.
 */
import React, { useEffect, useState } from 'react';
import { flushSync } from 'react-dom';
import ReactDOM from 'react-dom/client';
import IntroOverlay from './components/intro/IntroOverlay';
import { getAppState, setPhase, runTaskQueue } from './lifecycle/appLifecycle';
import './styles/intro-perf.css';
import './styles/index.css';

window.addEventListener('error', (e) => {
  // eslint-disable-next-line no-console
  console.error('[window.error]', e.error || e.message);
});
window.addEventListener('unhandledrejection', (e) => {
  // eslint-disable-next-line no-console
  console.error('[unhandledrejection]', e.reason);
});

const introAlreadyShown = (() => {
  try { return sessionStorage.getItem('introShown.v1') === '1'; } catch { return false; }
})();

// Lazy chunk cho toàn bộ App. Preload NGẦM trong lúc intro chạy để khi
// intro bắt đầu fade-out thì module đã sẵn sàng ⇒ không có "khoảng đen".
const AppShell = React.lazy(() => import('./AppShell.jsx'));
const preloadAppShell = () => import('./AppShell.jsx');

const Root = () => {
  const [introDone, setIntroDone] = useState(introAlreadyShown);
  const [mountApp, setMountApp] = useState(introAlreadyShown);
  const [mountExtras, setMountExtras] = useState({
    // Nút Music mount CÙNG lúc với App để người dùng luôn có sẵn nút bật âm thanh.
    music: introAlreadyShown,
    snow: introAlreadyShown,
    welcome: false,
  });
  const [appVisible, setAppVisible] = useState(introAlreadyShown);

  useEffect(() => {
    setPhase(introAlreadyShown ? 'APPLICATION' : 'INTRO');
    if (!introAlreadyShown) {
      // Warm-up chunk App trong idle time của intro (không cạnh tranh với video).
      const ric = window.requestIdleCallback ||
        ((cb) => setTimeout(() => cb({ timeRemaining: () => 8 }), 800));
      let cancelled = false;
      ric(() => {
        preloadAppShell().finally(() => {
          if (cancelled) return;
          // App được mount sẵn phía sau overlay để khi skip/fade không lộ nền đen.
          requestAnimationFrame(() => {
            setMountApp(true);
            setAppVisible(true);
          });
        });
      });
      return () => { cancelled = true; };
    }
  }, []);

  // Được gọi NGAY trước khi IntroOverlay bắt đầu fade-out.
  // Dựng App sẵn phía sau để overlay video fade ra từ từ, không bị giật/đen.
  const handleFadeStart = () => {
    // Commit App phía sau trước khi IntroOverlay bắt đầu hạ opacity.
    // App không fade từ 0→1 nữa; chỉ overlay video fade ra nên không bị dip đen.
    flushSync(() => {
      setPhase('APPLICATION');
      setMountApp(true);
      setAppVisible(true);
      setMountExtras((s) => ({ ...s, music: true }));
    });
  };

  const handleIntroDone = () => {
    if (introDone) return;
    setIntroDone(true);

    const preload = document.querySelector('link[data-intro-preload]');
    if (preload) preload.remove();

    // Fallback: nếu vì lý do nào đó fadeStart chưa chạy, đảm bảo App được mount.
    setMountApp(true);
    setAppVisible(true);

    // Các module nặng bật lần lượt sau khi intro đã tan hoàn toàn.
    runTaskQueue([
      () => setMountExtras((s) => ({ ...s, snow: true })),
      () => setMountExtras((s) => ({ ...s, welcome: true })),
    ], { gap: 220 });
  };

  return (
    <>
      {!introDone && (
        <IntroOverlay onDone={handleIntroDone} onFadeStart={handleFadeStart} />
      )}
      {mountApp && (
        <React.Suspense fallback={null}>
          <div
            className="app-shell-fade"
            data-visible={appVisible ? 'true' : 'false'}
          >
            <AppShell extras={mountExtras} />
          </div>
        </React.Suspense>
      )}
    </>
  );
};

if (!introAlreadyShown) {
  document.documentElement.classList.add('intro-active');
}
getAppState();

ReactDOM.createRoot(document.getElementById('root')).render(<Root />);
