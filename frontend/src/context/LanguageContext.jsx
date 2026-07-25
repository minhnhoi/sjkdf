import React, { createContext, useState, useEffect, useContext } from 'react';
import { translations } from '../i18n/translations';

const LanguageContext = createContext();

const SUPPORTED = ['en', 'vi', 'zh', 'ko'];
const DEFAULT_LANG = 'vi';

export const LanguageProvider = ({ children }) => {
  const [language, setLanguage] = useState(() => {
    const saved = localStorage.getItem('language');
    return SUPPORTED.includes(saved) ? saved : DEFAULT_LANG;
  });

  useEffect(() => {
    localStorage.setItem('language', language);
    if (typeof document !== 'undefined') {
      document.documentElement.setAttribute('lang', language);
    }
  }, [language]);

  /**
   * Translate a dotted key path, e.g. "auth.loginBtn".
   * Falls back to English, then returns the raw key if unknown.
   */
  const t = (path, replace = {}) => {
    const walk = (dict) => {
      let cur = dict;
      for (const k of path.split('.')) {
        if (cur && typeof cur === 'object' && k in cur) cur = cur[k];
        else return undefined;
      }
      return cur;
    };

    let value = walk(translations[language]);
    if (value === undefined) value = walk(translations[DEFAULT_LANG]);
    if (typeof value !== 'string') return path;

    return Object.keys(replace).reduce(
      (out, key) => out.replaceAll(`{${key}}`, replace[key]),
      value
    );
  };

  return (
    <LanguageContext.Provider value={{ language, setLanguage, t, supported: SUPPORTED }}>
      {children}
    </LanguageContext.Provider>
  );
};

export const useLanguage = () => useContext(LanguageContext);
