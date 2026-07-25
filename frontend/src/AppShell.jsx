/**
 * AppShell.jsx — cập nhật: bọc BeeProvider để TopNavbar toggle được Bee.
 * BeeAssistant giờ là panel cố định (không bay lượn).
 */
import React from 'react';
import App from './App.jsx';
import { AuthProvider } from './context/AuthContext';
import { ThemeProvider } from './context/ThemeContext';
import { LanguageProvider } from './context/LanguageContext';
import { SnowProvider, useSnow } from './context/SnowContext';
import { MusicProvider } from './context/MusicContext';
import { BeeProvider } from './context/BeeContext';
import Snow from './components/effects/Snow';
import CursorFX from './components/effects/CursorFX';
import GlobalErrorBoundary from './components/common/GlobalErrorBoundary';
import MusicPlayer from './components/music/MusicPlayer';
import WelcomeOverlay from './components/intro/WelcomeOverlay';
import BeeAssistant from './components/bee/BeeAssistant';

const PersistentSnow = () => {
  const { snowOn } = useSnow();
  return <Snow enabled={snowOn} />;
};

const AppShell = ({ extras }) => (
  <GlobalErrorBoundary>
    <ThemeProvider>
      <LanguageProvider>
        <SnowProvider>
          <BeeProvider>
            <AuthProvider>
              <MusicProvider>
                <App />
                {extras?.snow && <PersistentSnow />}
                {extras?.music && <MusicPlayer />}
                {extras?.welcome && <WelcomeOverlay />}
                <BeeAssistant />
                <CursorFX />
              </MusicProvider>
            </AuthProvider>
          </BeeProvider>
        </SnowProvider>
      </LanguageProvider>
    </ThemeProvider>
  </GlobalErrorBoundary>
);

export default AppShell;
