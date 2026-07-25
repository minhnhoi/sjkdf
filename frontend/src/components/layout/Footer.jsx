import React from 'react';
import { Link } from 'react-router-dom';
import { useLanguage } from '../../context/LanguageContext';
import { FiShield, FiFacebook, FiYoutube, FiGithub, FiSend, FiHexagon, FiActivity, FiGlobe } from 'react-icons/fi';
import pkg from '../../../package.json';
import './Footer.css';

const APP_VERSION = pkg.version || '1.0.0';
const BUILD_DATE = new Date().toISOString().slice(0, 10);

const Footer = () => {
  const { t } = useLanguage();
  const year = new Date().getFullYear();

  return (
    <footer className="app-footer">
      <div className="app-footer__aura" aria-hidden="true" />
      <div className="app-footer__inner">
        <div className="app-footer__grid">
          <div className="app-footer__brandcol">
            <div className="d-flex align-items-center gap-2 mb-2">
              <img src="/logo.png" alt="Manage Account VIP" className="app-footer__logo" />
              <div>
                <div className="app-footer__brand">{t('common.appName')}</div>
                <div className="app-footer__tagline">{t('common.appTagline')}</div>
              </div>
            </div>
            <div className="app-footer__badge">
              <FiShield /> AES-256 · TLS 1.3 · 2FA
            </div>
            <div className="app-footer__version">
              <span className="app-footer__version-name">{t('common.appName')}</span>
              <span className="app-footer__version-vip">{t('common.vipText')}</span>
            </div>
          </div>

          <div>
            <div className="app-footer__title">{t('footer.product')}</div>
            <ul className="app-footer__list">
              <li><Link to="/">{t('nav.dashboard')}</Link></li>
              <li><Link to="/accounts">{t('nav.accounts')}</Link></li>
              <li><Link to="/services">{t('nav.services')}</Link></li>
              <li><Link to="/notifications">{t('nav.notifications')}</Link></li>
            </ul>
          </div>

          <div>
            <div className="app-footer__title">{t('footer.company')}</div>
            <ul className="app-footer__list">
              <li><a href="#about">{t('footer.about')}</a></li>
              <li><a href="#security">{t('footer.security')}</a></li>
              <li><a href="#contact">{t('footer.contact')}</a></li>
            </ul>
          </div>

          <div>
            <div className="app-footer__title">{t('footer.connect')}</div>
            <div className="app-footer__socials">
              <a href="#" aria-label="Facebook" className="app-footer__social"><FiFacebook /></a>
              <a href="#" aria-label="YouTube" className="app-footer__social"><FiYoutube /></a>
              <a href="#" aria-label="Telegram" className="app-footer__social"><FiSend /></a>
              <a href="#" aria-label="Github" className="app-footer__social"><FiGithub /></a>
            </div>
          </div>
        </div>

        <div className="app-footer__divider" />

        <div className="app-footer__bottom">
          <div className="app-footer__copy">
            <span className="app-footer__copybadge" aria-hidden="true">
              <FiHexagon className="app-footer__copybadge-hex" />
              <span className="app-footer__copybadge-c">©</span>
            </span>
            <span>
              {year} <strong>{t('common.appName')}</strong>. {t('footer.rights')}
            </span>
          </div>
          <div className="app-footer__legal">
            <a href="#privacy">{t('footer.privacy')}</a>
            <span className="app-footer__dot">•</span>
            <a href="#terms">{t('footer.terms')}</a>
            <span className="app-footer__dot">•</span>
            <a href="#cookies">{t('footer.cookies')}</a>
          </div>
        </div>

        {/* Meta strip: version pill (left) + status/region (right) */}
        <div className="app-footer__meta">
          <div className="app-footer__vpill" title={`Build ${BUILD_DATE}`}>
            <span className="app-footer__vpill-dot" />
            <span className="app-footer__vpill-label">v{APP_VERSION}</span>
            <span className="app-footer__vpill-build">· {BUILD_DATE}</span>
          </div>
          <div className="app-footer__status">
            <span className="app-footer__status-item app-footer__status-item--ok">
              <FiActivity /> <span>All systems operational</span>
            </span>
            <span className="app-footer__status-sep">·</span>
            <span className="app-footer__status-item">
              <FiGlobe /> <span>Global · Edge</span>
            </span>
          </div>
        </div>
      </div>
    </footer>
  );
};

export default Footer;
