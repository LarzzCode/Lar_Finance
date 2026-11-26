import { endOfMonth, format, parseISO, startOfMonth, subMonths } from 'date-fns';
import { id } from 'date-fns/locale';
import { rupiahPlain } from './financeDataV35.js';

const WEEKDAY_NAMES = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];

export function getWrappedPeriodRange(anchorDate = new Date(), cycleMode = 'calendar') {
  const year = anchorDate.getFullYear();
  const month = anchorDate.getMonth();

  if (cycleMode === 'payday25') {
    const start = new Date(year, month - 1, 25);
    const end = new Date(year, month, 24);
    const prevStart = new Date(year, month - 2, 25);
    const prevEnd = new Date(year, month - 1, 24);
    return {
      label: `${format(start, 'd MMM', { locale: id })} - ${format(end, 'd MMM yyyy', { locale: id })}`,
      shortLabel: `Siklus ${format(end, 'MMM yyyy', { locale: id })}`,
      start: format(start, 'yyyy-MM-dd'),
      end: format(end, 'yyyy-MM-dd'),
      prevStart: format(prevStart, 'yyyy-MM-dd'),
      prevEnd: format(prevEnd, 'yyyy-MM-dd'),
    };
  }

  const start = startOfMonth(anchorDate);
  const end = endOfMonth(anchorDate);
  const prevAnchor = subMonths(anchorDate, 1);
  const prevStart = startOfMonth(prevAnchor);
  const prevEnd = endOfMonth(prevAnchor);

  return {
    label: format(start, 'MMMM yyyy', { locale: id }),
    shortLabel: format(start, 'MMM yyyy', { locale: id }),
    start: format(start, 'yyyy-MM-dd'),
    end: format(end, 'yyyy-MM-dd'),
    prevStart: format(prevStart, 'yyyy-MM-dd'),
    prevEnd: format(prevEnd, 'yyyy-MM-dd'),
  };
}

function normalizeMerchantKey(description, categoryName) {
  const raw = String(description || '').trim();
  if (!raw) return categoryName || 'Tanpa catatan';
  // Strip trailing order numbers or notes after bullet/separator.
  const primary = raw.split(/[·|•]/)[0].replace(/\s+#\S+/g, '').trim();
  return primary || categoryName || 'Tanpa catatan';
}

export function buildFinancialWrapped({
  transactions = [],
  anchorDate = new Date(),
  cycleMode = 'calendar',
} = {}) {
  const period = getWrappedPeriodRange(anchorDate, cycleMode);

  const currentTx = transactions.filter(
    (tx) => tx.transaction_date >= period.start && tx.transaction_date <= period.end
  );
  const previousTx = transactions.filter(
    (tx) => tx.transaction_date >= period.prevStart && tx.transaction_date <= period.prevEnd
  );

  let income = 0;
  let expense = 0;
  const activeDates = new Set();
  const weekdayStats = WEEKDAY_NAMES.map((name, dayIndex) => ({
    dayIndex,
    name,
    expense: 0,
    count: 0,
  }));
  const categoryMap = new Map();
  const merchantMap = new Map();
  let largestExpense = null;

  for (const tx of currentTx) {
    const amount = Number(tx.amount || 0);
    if (amount <= 0) continue;
    const isIncome = tx.categories?.type === 'income';
    const catName = tx.categories?.name || 'Lainnya';

    if (isIncome) {
      income += amount;
      continue;
    }

    expense += amount;
    if (tx.transaction_date) {
      activeDates.add(tx.transaction_date);
      const parsedDate = parseISO(tx.transaction_date);
      const dow = parsedDate.getDay();
      if (weekdayStats[dow]) {
        weekdayStats[dow].expense += amount;
        weekdayStats[dow].count += 1;
      }
    }

    if (!largestExpense || amount > largestExpense.amount) {
      largestExpense = {
        amount,
        description: tx.description || catName,
        category: catName,
        date: tx.transaction_date || '',
      };
    }

    const catEntry = categoryMap.get(catName) || { name: catName, amount: 0, count: 0 };
    catEntry.amount += amount;
    catEntry.count += 1;
    categoryMap.set(catName, catEntry);

    const merchantLabel = normalizeMerchantKey(tx.description, catName);
    const merchantKey = merchantLabel.toLowerCase();
    const mEntry = merchantMap.get(merchantKey) || {
      name: merchantLabel,
      amount: 0,
      count: 0,
      category: catName,
    };
    mEntry.amount += amount;
    mEntry.count += 1;
    merchantMap.set(merchantKey, mEntry);
  }

  let prevExpense = 0;
  const prevCategoryMap = new Map();
  for (const tx of previousTx) {
    if (tx.categories?.type === 'income') continue;
    const amount = Number(tx.amount || 0);
    if (amount <= 0) continue;
    prevExpense += amount;
    const catName = tx.categories?.name || 'Lainnya';
    prevCategoryMap.set(catName, (prevCategoryMap.get(catName) || 0) + amount);
  }

  const net = income - expense;
  const savingsRate = income > 0 ? ((income - expense) / income) * 100 : null;
  const expenseDeltaPct = prevExpense > 0 ? ((expense - prevExpense) / prevExpense) * 100 : null;

  const topCategories = [...categoryMap.values()]
    .sort((a, b) => b.amount - a.amount)
    .slice(0, 4)
    .map((item) => ({
      ...item,
      sharePct: expense > 0 ? (item.amount / expense) * 100 : 0,
    }));

  const topMerchants = [...merchantMap.values()]
    .sort((a, b) => b.count - a.count || b.amount - a.amount)
    .slice(0, 4);

  const activeWeekdays = weekdayStats.filter((d) => d.count > 0);
  const busiestWeekday = activeWeekdays.length
    ? [...activeWeekdays].sort((a, b) => b.expense - a.expense)[0]
    : null;
  const calmestWeekday = activeWeekdays.length > 1
    ? [...activeWeekdays].sort((a, b) => a.expense - b.expense)[0]
    : null;

  const allComparedCategories = new Set([...categoryMap.keys(), ...prevCategoryMap.keys()]);
  let biggestSaving = null;
  let biggestSpike = null;

  if (prevExpense > 0) {
    for (const catName of allComparedCategories) {
      const currVal = categoryMap.get(catName)?.amount || 0;
      const prevVal = prevCategoryMap.get(catName) || 0;
      const diff = currVal - prevVal;
      if (diff < 0 && (!biggestSaving || diff < biggestSaving.diff)) {
        biggestSaving = {
          name: catName,
          savedAmount: Math.abs(diff),
          diff,
          current: currVal,
          previous: prevVal,
          pct: prevVal > 0 ? (Math.abs(diff) / prevVal) * 100 : 0,
        };
      }
      if (diff > 0 && (!biggestSpike || diff > biggestSpike.diff)) {
        biggestSpike = {
          name: catName,
          addedAmount: diff,
          diff,
          current: currVal,
          previous: prevVal,
          pct: prevVal > 0 ? (diff / prevVal) * 100 : 100,
        };
      }
    }
  }

  const dailyBurnRate = activeDates.size > 0 ? expense / activeDates.size : 0;

  let persona = {
    title: 'Pencatat Konsisten',
    summary: 'Arus kas tercatat rapi sepanjang periode ini sehingga pola pengeluaran mudah dievaluasi.',
  };

  if (savingsRate !== null && savingsRate >= 30) {
    persona = {
      title: 'Penjaga Surplus Kuat',
      summary: `Kamu menahan pengeluaran di bawah 70% pemasukan dan mengamankan ${Math.round(savingsRate)}% arus kas masuk.`,
    };
  } else if (savingsRate !== null && savingsRate >= 10) {
    persona = {
      title: 'Pengatur Ritme Seimbang',
      summary: `Arus kas tetap positif dengan tingkat tabungan ${Math.round(savingsRate)}% dari total pemasukan periode ini.`,
    };
  } else if (savingsRate !== null && savingsRate < 0) {
    persona = {
      title: 'Fase Ekspansi Pengeluaran',
      summary: 'Pengeluaran periode ini melampaui pemasukan yang tercatat. Cek kategori teratas untuk menjaga ruang bulan depan.',
    };
  } else if (expenseDeltaPct !== null && expenseDeltaPct <= -10) {
    persona = {
      title: 'Penghemat Disiplin',
      summary: `Total pengeluaran berhasil ditekan ${Math.abs(Math.round(expenseDeltaPct))}% dibanding periode sebelumnya.`,
    };
  }

  return {
    period,
    hasData: currentTx.length > 0,
    txCount: currentTx.length,
    activeDaysCount: activeDates.size,
    income,
    expense,
    prevExpense,
    net,
    savingsRate,
    expenseDeltaPct,
    dailyBurnRate,
    largestExpense,
    busiestWeekday,
    calmestWeekday,
    weekdayStats,
    topCategories,
    topMerchants,
    biggestSaving,
    biggestSpike,
    persona,
  };
}

export function renderWrappedSummaryCanvas(wrapped, { stealth = false, userName = 'Pengguna' } = {}) {
  const canvas = document.createElement('canvas');
  canvas.width = 1080;
  canvas.height = 1350;
  const ctx = canvas.getContext('2d');
  const fmtMoney = (val) => (stealth ? 'Rp ••••••' : rupiahPlain(val));

  const bg = ctx.createLinearGradient(0, 0, 1080, 1350);
  bg.addColorStop(0, '#0b1220');
  bg.addColorStop(0.55, '#111827');
  bg.addColorStop(1, '#090f1b');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 1080, 1350);

  // Subtle top-right indigo accent circle for depth.
  const glow = ctx.createRadialGradient(880, 180, 20, 880, 180, 420);
  glow.addColorStop(0, 'rgba(99, 102, 241, 0.26)');
  glow.addColorStop(1, 'rgba(99, 102, 241, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, 1080, 1350);

  const drawCard = (x, y, w, h, fill = 'rgba(30, 41, 59, 0.72)') => {
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 36);
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.10)';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();
  };

  ctx.fillStyle = '#94a3b8';
  ctx.font = '600 24px system-ui, -apple-system, sans-serif';
  ctx.fillText(`LAR FINANCE · KILAS BALIK ${wrapped.period.label.toUpperCase()}`, 84, 106);

  ctx.fillStyle = '#f8fafc';
  ctx.font = '700 62px system-ui, -apple-system, sans-serif';
  ctx.fillText(wrapped.persona.title, 84, 188);

  ctx.fillStyle = '#cbd5e1';
  ctx.font = '400 28px system-ui, -apple-system, sans-serif';
  ctx.fillText(`Ringkasan ${userName} · ${wrapped.txCount} transaksi pada ${wrapped.activeDaysCount} hari aktif`, 84, 242);

  drawCard(84, 294, 440, 210);
  ctx.fillStyle = '#34d399';
  ctx.font = '600 22px system-ui, -apple-system, sans-serif';
  ctx.fillText('PEMASUKAN', 124, 352);
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 42px system-ui, -apple-system, sans-serif';
  ctx.fillText(fmtMoney(wrapped.income), 124, 422);
  ctx.fillStyle = '#94a3b8';
  ctx.font = '500 22px system-ui, -apple-system, sans-serif';
  ctx.fillText(
    wrapped.savingsRate !== null ? `Savings rate ${Math.round(wrapped.savingsRate)}%` : 'Belum ada catatan masuk',
    124,
    468,
  );

  drawCard(556, 294, 440, 210);
  ctx.fillStyle = '#fb7185';
  ctx.font = '600 22px system-ui, -apple-system, sans-serif';
  ctx.fillText('PENGELUARAN', 596, 352);
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 42px system-ui, -apple-system, sans-serif';
  ctx.fillText(fmtMoney(wrapped.expense), 596, 422);
  ctx.fillStyle = '#94a3b8';
  ctx.font = '500 22px system-ui, -apple-system, sans-serif';
  ctx.fillText(
    wrapped.expenseDeltaPct !== null
      ? `${Math.abs(Math.round(wrapped.expenseDeltaPct))}% ${wrapped.expenseDeltaPct <= 0 ? 'lebih hemat' : 'lebih tinggi'} vs periode lalu`
      : `Rata-rata ${fmtMoney(wrapped.dailyBurnRate)} / hari aktif`,
    596,
    468,
  );

  drawCard(84, 536, 912, 370);
  ctx.fillStyle = '#a5b4fc';
  ctx.font = '600 22px system-ui, -apple-system, sans-serif';
  ctx.fillText('PORSI KATEGORI TERBESAR', 124, 594);

  const cats = wrapped.topCategories.slice(0, 3);
  if (!cats.length) {
    ctx.fillStyle = '#94a3b8';
    ctx.font = '500 28px system-ui, -apple-system, sans-serif';
    ctx.fillText('Belum ada pengeluaran di periode ini.', 124, 670);
  } else {
    cats.forEach((cat, idx) => {
      const rowY = 660 + idx * 82;
      ctx.fillStyle = '#f1f5f9';
      ctx.font = '600 30px system-ui, -apple-system, sans-serif';
      ctx.fillText(`${idx + 1}. ${cat.name}`, 124, rowY);

      ctx.fillStyle = '#cbd5e1';
      ctx.font = '600 28px system-ui, -apple-system, sans-serif';
      const rightLabel = `${Math.round(cat.sharePct)}% · ${fmtMoney(cat.amount)}`;
      const textWidth = ctx.measureText(rightLabel).width;
      ctx.fillText(rightLabel, 956 - textWidth, rowY);
    });
  }

  drawCard(84, 938, 440, 240);
  ctx.fillStyle = '#fbbf24';
  ctx.font = '600 22px system-ui, -apple-system, sans-serif';
  ctx.fillText('HARI PALING AKTIF', 124, 996);
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 40px system-ui, -apple-system, sans-serif';
  ctx.fillText(wrapped.busiestWeekday ? wrapped.busiestWeekday.name : '-', 124, 1064);
  ctx.fillStyle = '#94a3b8';
  ctx.font = '500 24px system-ui, -apple-system, sans-serif';
  ctx.fillText(
    wrapped.busiestWeekday
      ? `${wrapped.busiestWeekday.count}x transaksi · ${fmtMoney(wrapped.busiestWeekday.expense)}`
      : 'Belum ada pola harian',
    124,
    1118,
  );

  drawCard(556, 938, 440, 240);
  ctx.fillStyle = '#38bdf8';
  ctx.font = '600 22px system-ui, -apple-system, sans-serif';
  ctx.fillText('MERCHANT TERATAS', 596, 996);
  const topMerchant = wrapped.topMerchants[0];
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 36px system-ui, -apple-system, sans-serif';
  ctx.fillText(topMerchant ? topMerchant.name.slice(0, 18) : '-', 596, 1064);
  ctx.fillStyle = '#94a3b8';
  ctx.font = '500 24px system-ui, -apple-system, sans-serif';
  ctx.fillText(
    topMerchant ? `${topMerchant.count}x kunjungan · ${fmtMoney(topMerchant.amount)}` : 'Belum ada merchant',
    596,
    1118,
  );

  ctx.fillStyle = '#64748b';
  ctx.font = '500 22px system-ui, -apple-system, sans-serif';
  ctx.fillText(
    stealth ? 'Mode privasi aktif (nominal disensor) · Lar Finance V3.8' : 'Dibuat dari data transaksi pribadi · Lar Finance V3.8',
    84,
    1268,
  );

  return canvas;
}
