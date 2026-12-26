let activeConfirmHandler = null;

export function registerConfirmHandler(handler) {
  activeConfirmHandler = typeof handler === 'function' ? handler : null;
}

export function unregisterConfirmHandler(handler) {
  if (!handler || activeConfirmHandler === handler) {
    activeConfirmHandler = null;
  }
}

export function normalizeConfirmOptions(input) {
  if (typeof input === 'string') {
    return {
      title: 'Konfirmasi tindakan',
      message: input,
      confirmLabel: 'Lanjutkan',
      cancelLabel: 'Batal',
      tone: 'danger',
    };
  }
  const opts = input && typeof input === 'object' ? input : {};
  return {
    title: opts.title || 'Konfirmasi tindakan',
    message: opts.message || '',
    confirmLabel: opts.confirmLabel || 'Lanjutkan',
    cancelLabel: opts.cancelLabel || 'Batal',
    tone: ['danger', 'warning', 'neutral'].includes(opts.tone) ? opts.tone : 'danger',
  };
}

export function confirmDialog(options) {
  const normalized = normalizeConfirmOptions(options);
  if (activeConfirmHandler) {
    return activeConfirmHandler(normalized);
  }
  if (typeof window !== 'undefined' && typeof window.confirm === 'function') {
    return Promise.resolve(window.confirm(normalized.message || normalized.title));
  }
  return Promise.resolve(false);
}
