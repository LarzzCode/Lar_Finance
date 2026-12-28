// Pure helpers for iOS-style rolling digits, Apple Wallet 3D stack layout, haptics, and Dynamic Island (Lar Finance V4.2).
import { dispatchUiEvent, UI_EVENTS } from './uiEnhancementsV40.js';

export function splitRollingNumberTokens(formattedText = '') {
  const chars = Array.from(String(formattedText ?? ''));
  let digitsRemaining = chars.filter((ch) => ch >= '0' && ch <= '9').length;

  return chars.map((ch, idx) => {
    const isDigit = ch >= '0' && ch <= '9';
    if (isDigit) {
      const placeFromRight = digitsRemaining - 1;
      digitsRemaining -= 1;
      return {
        key: `d-${placeFromRight}`,
        char: ch,
        isDigit: true,
        digit: Number(ch),
        placeFromRight,
      };
    }
    return {
      key: `s-${idx}-${ch}`,
      char: ch,
      isDigit: false,
      digit: null,
      placeFromRight: null,
    };
  });
}

export function computeWalletStackLayout(count = 0, activeIndex = 0, maxPeek = 4) {
  const total = Math.max(0, Math.floor(Number(count) || 0));
  if (total === 0) return [];

  const safeActive = ((Math.floor(Number(activeIndex) || 0) % total) + total) % total;
  const items = [];

  for (let i = 0; i < total; i += 1) {
    const rel = (i - safeActive + total) % total;
    const isActive = rel === 0;
    const clampedPos = Math.min(rel, maxPeek);
    const visible = rel <= maxPeek;

    items.push({
      index: i,
      stackPos: rel,
      isActive,
      visible,
      // Front card sits at the bottom of the fanned deck; background cards peek upward cleanly like Apple Wallet.
      y: isActive ? Math.min(maxPeek - 1, total - 1) * 28 : Math.max(0, (Math.min(maxPeek - 1, total - 1) - clampedPos) * 28),
      scale: isActive ? 1 : Math.max(0.84, 1 - clampedPos * 0.042),
      opacity: !visible ? 0 : isActive ? 1 : Math.max(0.68, 1 - clampedPos * 0.1),
      zIndex: total - rel,
    });
  }

  return items;
}

export function triggerLightHaptic(ms = 10) {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(ms);
    }
  } catch {
    // Ignore unsupported environments
  }
}

export function showDynamicIsland(detail = {}) {
  dispatchUiEvent(UI_EVENTS.DYNAMIC_ISLAND, detail);
}
