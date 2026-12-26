import { useState } from 'react';
import { Undo2 } from 'lucide-react';
import toast from 'react-hot-toast';
import { triggerAutoSheetsSync } from '../lib/googleSheetsSyncV38';
import { dispatchUiEvent, UI_EVENTS } from '../lib/uiEnhancementsV40';

function UndoToastContent({ toastInstance, supabase, user, trashIds, message, onRestored }) {
  const [restoring, setRestoring] = useState(false);

  const handleUndo = async () => {
    if (restoring || !trashIds.length) return;
    setRestoring(true);

    try {
      for (const trashId of trashIds) {
        const { error } = await supabase.rpc('restore_transaction', { p_trash_id: trashId });
        if (error) throw error;
      }
      toast.dismiss(toastInstance.id);
      triggerAutoSheetsSync(supabase, user);
      dispatchUiEvent(UI_EVENTS.TRANSACTIONS_CHANGED);
      if (typeof onRestored === 'function') {
        onRestored();
      }
      toast.success(
        trashIds.length > 1
          ? `${trashIds.length} transaksi dipulihkan`
          : 'Transaksi dipulihkan'
      );
    } catch (err) {
      setRestoring(false);
      toast.error(err?.message || 'Gagal memulihkan transaksi');
    }
  };

  return (
    <div
      className={`pointer-events-auto flex items-center justify-between gap-3 rounded-2xl bg-slate-900/92 text-white border border-white/12 px-4 py-3 shadow-2xl backdrop-blur-xl max-w-[92vw] sm:max-w-md transition-all ${
        toastInstance.visible ? 'opacity-100 translate-y-0' : 'opacity-0 -translate-y-2'
      }`}
      role="status"
      aria-live="polite"
    >
      <span className="text-xs sm:text-[13px] font-medium text-slate-100 leading-snug">
        {message}
      </span>
      {trashIds.length > 0 && (
        <button
          type="button"
          disabled={restoring}
          onClick={handleUndo}
          className="shrink-0 min-h-[34px] px-3 py-1.5 rounded-xl bg-white text-slate-950 text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-slate-200 transition disabled:opacity-55"
        >
          <Undo2 size={13} aria-hidden="true" />
          <span>{restoring ? '…' : 'Urungkan'}</span>
        </button>
      )}
    </div>
  );
}

export function showUndoTrashToast({
  supabase,
  user,
  trashIds = [],
  message = 'Transaksi dipindahkan ke Trash',
  onRestored,
}) {
  const validIds = (Array.isArray(trashIds) ? trashIds : [trashIds]).filter(Boolean);
  return toast.custom(
    (t) => (
      <UndoToastContent
        toastInstance={t}
        supabase={supabase}
        user={user}
        trashIds={validIds}
        message={message}
        onRestored={onRestored}
      />
    ),
    { duration: 5500 }
  );
}
