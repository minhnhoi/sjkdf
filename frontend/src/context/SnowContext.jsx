import React, { createContext, useContext, useEffect, useState } from 'react';

const SnowContext = createContext({ snowOn: true, toggleSnow: () => {}, setSnowOn: () => {} });

export const SnowProvider = ({ children }) => {
  const [snowOn, setSnowOn] = useState(() => {
    try {
      const saved = localStorage.getItem('snowOn');
      return saved === null ? true : saved === '1';
    } catch {
      return true;
    }
  });

  useEffect(() => {
    try { localStorage.setItem('snowOn', snowOn ? '1' : '0'); } catch {}
  }, [snowOn]);

  const toggleSnow = () => setSnowOn((s) => !s);

  return (
    <SnowContext.Provider value={{ snowOn, toggleSnow, setSnowOn }}>
      {children}
    </SnowContext.Provider>
  );
};

export const useSnow = () => useContext(SnowContext);

export default SnowContext;
