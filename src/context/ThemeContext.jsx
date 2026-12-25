import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  APPEARANCE_DEFAULTS,
  loadAppearanceSettings,
  resolveEffectiveDark,
  saveAppearanceSettings,
} from '../lib/uiEnhancementsV40';

const ThemeContext = createContext(null);

const getSystemPrefersDark = () => {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
};

export function ThemeProvider({ children }) {
  const [appearance, setAppearance] = useState(loadAppearanceSettings);
  const [systemPrefersDark, setSystemPrefersDark] = useState(getSystemPrefersDark);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return undefined;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const handleChange = (event) => setSystemPrefersDark(Boolean(event.matches));
    setSystemPrefersDark(Boolean(mq.matches));
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', handleChange);
      return () => mq.removeEventListener('change', handleChange);
    }
    mq.addListener(handleChange);
    return () => mq.removeListener(handleChange);
  }, []);

  const isDark = resolveEffectiveDark(appearance.mode, systemPrefersDark);

  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('dark', isDark);
    root.style.colorScheme = isDark ? 'dark' : 'light';
    root.dataset.accent = appearance.accent;
    root.dataset.density = appearance.density;
    root.classList.toggle('lf-reduced-blur', appearance.reducedBlur);

    const themeMeta = document.querySelector('meta[name="theme-color"]');
    if (themeMeta) {
      const nextColor = isDark && appearance.accent === 'amoled'
        ? '#000000'
        : isDark
          ? '#070B14'
          : '#F7F8FA';
      themeMeta.setAttribute('content', nextColor);
    }
  }, [isDark, appearance.accent, appearance.density, appearance.reducedBlur]);

  const updateAppearance = useCallback((patch) => {
    setAppearance((current) => {
      const next = saveAppearanceSettings({ ...current, ...patch });
      return next;
    });
  }, []);

  const setMode = useCallback((mode) => {
    updateAppearance({ mode });
  }, [updateAppearance]);

  const setAccent = useCallback((accent) => {
    updateAppearance({ accent });
  }, [updateAppearance]);

  const setDensity = useCallback((density) => {
    updateAppearance({ density });
  }, [updateAppearance]);

  const setReducedBlur = useCallback((reducedBlur) => {
    updateAppearance({ reducedBlur: Boolean(reducedBlur) });
  }, [updateAppearance]);

  const resetAppearance = useCallback(() => {
    setAppearance(saveAppearanceSettings({ ...APPEARANCE_DEFAULTS }));
  }, []);

  const setTheme = useCallback((nextTheme) => {
    if (nextTheme === 'light' || nextTheme === 'dark' || nextTheme === 'system') {
      setMode(nextTheme);
    }
  }, [setMode]);

  const toggleTheme = useCallback(() => {
    updateAppearance({ mode: isDark ? 'light' : 'dark' });
  }, [isDark, updateAppearance]);

  const value = useMemo(() => ({
    theme: isDark ? 'dark' : 'light',
    isDark,
    mode: appearance.mode,
    accent: appearance.accent,
    density: appearance.density,
    reducedBlur: appearance.reducedBlur,
    setTheme,
    toggleTheme,
    setMode,
    setAccent,
    setDensity,
    setReducedBlur,
    resetAppearance,
  }), [
    isDark,
    appearance.mode,
    appearance.accent,
    appearance.density,
    appearance.reducedBlur,
    setTheme,
    toggleTheme,
    setMode,
    setAccent,
    setDensity,
    setReducedBlur,
    resetAppearance,
  ]);

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  const context = useContext(ThemeContext);
  if (!context) throw new Error('useTheme must be used inside ThemeProvider');
  return context;
}
