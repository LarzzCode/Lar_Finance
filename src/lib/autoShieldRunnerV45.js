// Non-blocking post-save Auto-Shield runner for Lar Finance V4.5.
// Detects likely duplicate entries (10-minute window) and refund/cashback matches (7-day window).

import { showDynamicIsland } from './iosMotionV42.js';
import {
  buildRefundLinkedTags,
  findDuplicateTransactionCandidate,
  findRefundMatchCandidate,
} from './iosCraftAndShieldV45.js';
import { dispatchUiEvent, UI_EVENTS } from './uiEnhancementsV40.js';

export async function runPostSaveAutoShield({ supabase, user, savedTx } = {}) {
  const userId = user?.id;
  if (!supabase || !userId || !savedTx?.id) return { alerted: null };

  try {
    const { data: recentRows, error } = await supabase
      .from('transactions')
      .select('id, amount, description, wallet_id, transaction_date, created_at, tags, categories(type)')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(25);

    if (error || !Array.isArray(recentRows) || recentRows.length === 0) {
      return { alerted: null };
    }

    const normalizedSaved = {
      ...savedTx,
      type: savedTx.type === 'income' || savedTx.categories?.type === 'income' ? 'income' : 'expense',
    };

    const dupMatch = findDuplicateTransactionCandidate({
      candidate: normalizedSaved,
      existingTransactions: recentRows,
      windowMinutes: 10,
    });

    if (dupMatch?.duplicateTx) {
      const targetLabel = normalizedSaved.description || dupMatch.duplicateTx.description || 'Transaksi';
      const timeNote = dupMatch.minutesAgo <= 0 ? 'baru saja' : `${dupMatch.minutesAgo} menit lalu`;

      showDynamicIsland({
        tone: 'shield',
        title: 'Kemungkinan transaksi dobel',
        subtitle: `"${targetLabel}" sama dengan catatan ${timeNote}`,
        amount: Number(normalizedSaved.amount || 0),
        type: normalizedSaved.type,
        actionLabel: 'Hapus Dobel',
        secondaryActionLabel: 'Biarkan',
        durationMs: 16000,
        onAction: async () => {
          const { error: trashErr } = await supabase.rpc('trash_transaction', {
            p_transaction_id: normalizedSaved.id,
          });
          if (trashErr) {
            showDynamicIsland({
              tone: 'shield',
              title: 'Gagal hapus transaksi dobel',
              subtitle: trashErr.message || 'Coba hapus lewat halaman Laporan',
              durationMs: 6000,
            });
            return;
          }
          dispatchUiEvent(UI_EVENTS.TRANSACTIONS_CHANGED);
          showDynamicIsland({
            tone: 'trash',
            title: 'Transaksi dobel dipindahkan ke Trash',
            subtitle: 'Saldo tetap aman dan bisa dipulihkan 30 hari',
            amount: Number(normalizedSaved.amount || 0),
            type: null,
            durationMs: 6000,
          });
        },
      });
      return { alerted: 'duplicate' };
    }

    if (normalizedSaved.type === 'income') {
      const refundMatch = findRefundMatchCandidate({
        incomeTx: normalizedSaved,
        existingTransactions: recentRows,
        maxDaysBack: 7,
      });

      if (refundMatch?.expenseTx) {
        const exp = refundMatch.expenseTx;
        const expLabel = exp.description || 'pengeluaran';
        const ageNote = refundMatch.daysAgo <= 0 ? 'hari ini' : `${refundMatch.daysAgo} hari lalu`;

        showDynamicIsland({
          tone: 'refund',
          title: refundMatch.matchType === 'full_refund'
            ? 'Refund / cashback terdeteksi?'
            : 'Mirip refund / patungan?',
          subtitle: `Cocok dengan "${expLabel}" (${ageNote})`,
          amount: Number(normalizedSaved.amount || 0),
          type: 'income',
          actionLabel: 'Kaitkan',
          secondaryActionLabel: 'Abaikan',
          durationMs: 16000,
          onAction: async () => {
            const nextIncomeTags = buildRefundLinkedTags(normalizedSaved.tags, exp.id, 'income');
            const nextExpenseTags = buildRefundLinkedTags(exp.tags, normalizedSaved.id, 'expense');

            const [incRes, expRes] = await Promise.all([
              supabase
                .from('transactions')
                .update({ tags: nextIncomeTags })
                .eq('id', normalizedSaved.id)
                .eq('user_id', userId),
              supabase
                .from('transactions')
                .update({ tags: nextExpenseTags })
                .eq('id', exp.id)
                .eq('user_id', userId),
            ]);

            if (incRes.error || expRes.error) {
              showDynamicIsland({
                tone: 'shield',
                title: 'Gagal mengaitkan refund',
                subtitle: (incRes.error || expRes.error)?.message || 'Coba ulangi dari Laporan',
                durationMs: 6000,
              });
              return;
            }

            dispatchUiEvent(UI_EVENTS.TRANSACTIONS_CHANGED);
            showDynamicIsland({
              tone: 'refund',
              title: 'Refund berhasil ditautkan',
              subtitle: `Ditautkan ke "${expLabel}" · saldo tetap akurat`,
              amount: Number(normalizedSaved.amount || 0),
              type: 'income',
              durationMs: 6500,
            });
          },
        });
        return { alerted: 'refund' };
      }
    }

    return { alerted: null };
  } catch {
    return { alerted: null };
  }
}
