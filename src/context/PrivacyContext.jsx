import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { getGlobalStealthMode, setGlobalStealthMode, STEALTH_STORAGE_KEY } from '../lib/financeDataV35';

const PrivacyContext = createContext({
  isStealth: false,
  toggleStealth: () => {},
  setStealth: () => {},
});

const isEditableElement = (target) => {
  if (!target || typeof target !== 'object') return false;
  const tagName = String(target.tagName || '').toLowerCase();
  if (tagName === 'input' || tagName === 'textarea' || tagName === 'select') return true;
  return Boolean(target.isContentEditable);
};

export function PrivacyProvider({ children }) {
  const [isStealth, setIsStealth] = useState(() => getGlobalStealthMode());

  const applyStealth = useCallback((nextValue, announce = false) => {
    const resolved = Boolean(nextValue);
    setGlobalStealthMode(resolved);
    setIsStealth(resolved);
    try {
      window.localStorage.setItem(STEALTH_STORAGE_KEY, resolved ? '1' : '0');
    } catch {
      // Storage may be restricted in private browsing contexts.
    }
    if (typeof document !== 'undefined') {
      document.documentElement.classList.toggle('lf-stealth', resolved);
    }
    if (announce) {
      toast(resolved ? 'Mode privasi aktif · Nominal disensor' : 'Mode privasi nonaktif · Nominal ditampilkan', {
        id: 'lf-stealth-toast',
        duration: 1800,
      });
    }
  }, []);

  const toggleStealth = useCallback(() => {
    applyStealth(!getGlobalStealthMode(), true);
  }, [applyStealth]);

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.classList.toggle('lf-stealth', isStealth);
    }
  }, [isStealth]);

  useEffect(() => {
    const onKeyDown = (event) => {
      if (event.isComposing || event.ctrlKey || event.metaKey || event.altKey) return;
      if (isEditableElement(event.target)) return;
      if (event.key === 'b' || event.key === 'B') {
        event.preventDefault();
        applyStealth(!getGlobalStealthMode(), true);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [applyStealth]);

  return (
    <PrivacyContext.Provider value={{ isStealth, toggleStealth, setStealth: applyStealth }}>
      {children}
    </PrivacyContext.Provider>
  );
}

export function usePrivacy() {
  return useContext(PrivacyContext);
}
