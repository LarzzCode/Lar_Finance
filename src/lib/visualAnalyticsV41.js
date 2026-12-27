// Pure data transformers for Interactive Donut Chart & Cashflow Sankey Diagram (Lar Finance V4.1).
// Zero DOM dependencies; 100% deterministic and unit-testable.

// Curated anti-AI-slop categorical palette (teal, ocean, amber, rose, emerald, slate, copper, stone)
export const VISUAL_PALETTE = [
  '#0f766e',
  '#0284c7',
  '#d97706',
  '#e11d48',
  '#059669',
  '#334155',
  '#c2410c',
  '#64748b',
];

const INCOME_COLOR = '#059669';
const SURPLUS_COLOR = '#0f766e';
const BALANCE_SOURCE_COLOR = '#64748b';
const WALLET_COLOR = '#0284c7';

function polarToCartesian(cx, cy, r, angleDeg) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad),
  };
}

function describeAnnularSector(cx, cy, outerR, innerR, startAngle, endAngle) {
  const sweep = endAngle - startAngle;
  if (sweep <= 0.01) return '';

  // Complete circle needs two semicircular arcs so SVG A command stays valid.
  if (sweep >= 359.95) {
    return [
      `M ${cx} ${cy - outerR}`,
      `A ${outerR} ${outerR} 0 1 1 ${cx} ${cy + outerR}`,
      `A ${outerR} ${outerR} 0 1 1 ${cx} ${cy - outerR}`,
      `M ${cx} ${cy - innerR}`,
      `A ${innerR} ${innerR} 0 1 0 ${cx} ${cy + innerR}`,
      `A ${innerR} ${innerR} 0 1 0 ${cx} ${cy - innerR}`,
      'Z',
    ].join(' ');
  }

  const outerStart = polarToCartesian(cx, cy, outerR, startAngle);
  const outerEnd = polarToCartesian(cx, cy, outerR, endAngle);
  const innerEnd = polarToCartesian(cx, cy, innerR, endAngle);
  const innerStart = polarToCartesian(cx, cy, innerR, startAngle);
  const largeArc = sweep > 180 ? 1 : 0;

  return [
    `M ${outerStart.x.toFixed(2)} ${outerStart.y.toFixed(2)}`,
    `A ${outerR} ${outerR} 0 ${largeArc} 1 ${outerEnd.x.toFixed(2)} ${outerEnd.y.toFixed(2)}`,
    `L ${innerEnd.x.toFixed(2)} ${innerEnd.y.toFixed(2)}`,
    `A ${innerR} ${innerR} 0 ${largeArc} 0 ${innerStart.x.toFixed(2)} ${innerStart.y.toFixed(2)}`,
    'Z',
  ].join(' ');
}

export function buildCategoryDonutData(
  transactions = [],
  {
    mode = 'expense',
    maxSlices = 6,
    cx = 110,
    cy = 110,
    outerRadius = 86,
    innerRadius = 56,
  } = {}
) {
  const isIncomeMode = mode === 'income';
  const buckets = new Map();
  let total = 0;
  let count = 0;

  for (const tx of Array.isArray(transactions) ? transactions : []) {
    const isIncome = tx?.categories?.type === 'income';
    if (isIncomeMode ? !isIncome : isIncome) continue;
    const amount = Number(tx?.amount || 0);
    if (!Number.isFinite(amount) || amount <= 0) continue;

    const name = String(tx?.categories?.name || 'Lainnya').trim() || 'Lainnya';
    const existing = buckets.get(name) || {
      key: name,
      categoryId: tx?.category_id ?? null,
      name,
      icon: tx?.categories?.icon || 'LayoutGrid',
      amount: 0,
      count: 0,
      isOther: false,
    };
    existing.amount += amount;
    existing.count += 1;
    buckets.set(name, existing);
    total += amount;
    count += 1;
  }

  const sorted = [...buckets.values()].sort((a, b) => b.amount - a.amount);
  let grouped = sorted;

  if (sorted.length > maxSlices && maxSlices >= 2) {
    const head = sorted.slice(0, maxSlices - 1);
    const tail = sorted.slice(maxSlices - 1);
    const tailAmount = tail.reduce((s, item) => s + item.amount, 0);
    const tailCount = tail.reduce((s, item) => s + item.count, 0);
    grouped = [
      ...head,
      {
        key: '__others__',
        categoryId: null,
        name: 'Lainnya',
        icon: 'LayoutGrid',
        amount: tailAmount,
        count: tailCount,
        isOther: true,
        childrenCount: tail.length,
        childNames: tail.map((t) => t.name),
      },
    ];
  }

  const baseGap = grouped.length >= 2 ? 1.8 : 0;
  let cursor = 0;

  const slices = grouped.map((item, idx) => {
    const share = total > 0 ? item.amount / total : 0;
    const rawSweep = share * 360;
    const startAngle = cursor;
    const endAngle = cursor + rawSweep;
    cursor = endAngle;

    const appliedGap = grouped.length >= 2 && rawSweep > baseGap * 2.5 ? baseGap : 0;
    const drawStart = startAngle + appliedGap / 2;
    const drawEnd = endAngle - appliedGap / 2;
    const midAngle = (startAngle + endAngle) / 2;
    const bisectorRad = ((midAngle - 90) * Math.PI) / 180;

    return {
      ...item,
      percent: share * 100,
      color: item.isOther
        ? '#64748b'
        : isIncomeMode
          ? ['#059669', '#0f766e', '#0284c7', '#10b981', '#0e7490', '#334155'][idx % 6]
          : VISUAL_PALETTE[idx % VISUAL_PALETTE.length],
      startAngle,
      endAngle,
      midAngle,
      pathD: describeAnnularSector(cx, cy, outerRadius, innerRadius, drawStart, drawEnd),
      popOffset: {
        dx: Number((Math.cos(bisectorRad) * 6).toFixed(2)),
        dy: Number((Math.sin(bisectorRad) * 6).toFixed(2)),
      },
    };
  });

  return {
    mode: isIncomeMode ? 'income' : 'expense',
    total,
    count,
    slices,
  };
}

function rollupBuckets(map, maxCount, otherKey, otherLabel) {
  const sorted = [...map.values()]
    .filter((item) => item.value > 0)
    .sort((a, b) => b.value - a.value);

  if (sorted.length <= maxCount || maxCount < 2) {
    return {
      items: sorted,
      remap: new Map(sorted.map((item) => [item.key, item.key])),
    };
  }

  const head = sorted.slice(0, maxCount - 1);
  const tail = sorted.slice(maxCount - 1);
  const tailValue = tail.reduce((sum, item) => sum + item.value, 0);
  const remap = new Map();
  head.forEach((item) => remap.set(item.key, item.key));
  tail.forEach((item) => remap.set(item.key, otherKey));

  return {
    items: [
      ...head,
      {
        key: otherKey,
        label: otherLabel,
        value: tailValue,
        isSynthetic: true,
        isOther: true,
      },
    ],
    remap,
  };
}

function layoutColumnNodes(rawNodes, { x, nodeWidth, padTop, usableHeight, nodeGap, maxColTotal }) {
  if (!rawNodes.length) return [];
  const minHeight = 14;
  const totalGap = Math.max(0, (rawNodes.length - 1) * nodeGap);
  const availHeight = Math.max(minHeight * rawNodes.length, usableHeight - totalGap);
  const scale = maxColTotal > 0 ? availHeight / maxColTotal : 0;

  let heights = rawNodes.map((node) => Math.max(minHeight, node.value * scale));
  const sumHeights = heights.reduce((sum, h) => sum + h, 0);
  if (sumHeights > availHeight && sumHeights > 0) {
    const compress = availHeight / sumHeights;
    heights = heights.map((h) => Math.max(10, h * compress));
  }

  const finalSpan = heights.reduce((sum, h) => sum + h, 0) + totalGap;
  let yCursor = padTop + Math.max(0, (usableHeight - finalSpan) / 2);

  return rawNodes.map((node, i) => {
    const height = heights[i];
    const placed = {
      ...node,
      x,
      y: yCursor,
      width: nodeWidth,
      height,
      outCursor: yCursor,
      inCursor: yCursor,
    };
    yCursor += height + nodeGap;
    return placed;
  });
}

export function buildCashflowSankeyData(
  transactions = [],
  {
    width = 860,
    height = 380,
    maxIncome = 5,
    maxWallets = 5,
    maxExpense = 6,
  } = {}
) {
  const srcCatTotals = new Map();
  const walletTotals = new Map();
  const walletIn = new Map();
  const walletOut = new Map();
  const dstCatTotals = new Map();
  const rawSrcToWallet = [];
  const rawWalletToDst = [];

  let totalIncome = 0;
  let totalExpense = 0;

  for (const tx of Array.isArray(transactions) ? transactions : []) {
    const amount = Number(tx?.amount || 0);
    if (!Number.isFinite(amount) || amount <= 0) continue;

    const isIncome = tx?.categories?.type === 'income';
    const catName = String(tx?.categories?.name || 'Lainnya').trim() || 'Lainnya';
    const wKey = tx?.wallet_id != null ? String(tx.wallet_id) : '__manual__';
    const wLabel = String(tx?.wallets?.name || tx?.payment_method || 'Dompet').trim() || 'Dompet';

    if (!walletTotals.has(wKey)) {
      walletTotals.set(wKey, { key: wKey, walletId: tx?.wallet_id ?? null, label: wLabel, value: 0, isSynthetic: false });
    }

    if (isIncome) {
      totalIncome += amount;
      const existingSrc = srcCatTotals.get(catName) || { key: catName, label: catName, categoryName: catName, value: 0, isSynthetic: false };
      existingSrc.value += amount;
      srcCatTotals.set(catName, existingSrc);
      walletIn.set(wKey, (walletIn.get(wKey) || 0) + amount);
      rawSrcToWallet.push({ srcKey: catName, walletKey: wKey, value: amount });
    } else {
      totalExpense += amount;
      const existingDst = dstCatTotals.get(catName) || { key: catName, label: catName, categoryName: catName, value: 0, isSynthetic: false };
      existingDst.value += amount;
      dstCatTotals.set(catName, existingDst);
      walletOut.set(wKey, (walletOut.get(wKey) || 0) + amount);
      rawWalletToDst.push({ walletKey: wKey, dstKey: catName, value: amount });
    }
  }

  // Reconcile each wallet so inFlow === outFlow across column 1.
  let balanceSourceTotal = 0;
  let surplusTotal = 0;
  for (const [wKey, meta] of walletTotals.entries()) {
    const incoming = walletIn.get(wKey) || 0;
    const outgoing = walletOut.get(wKey) || 0;
    meta.value = Math.max(incoming, outgoing);

    if (outgoing > incoming) {
      const diff = outgoing - incoming;
      balanceSourceTotal += diff;
      rawSrcToWallet.push({ srcKey: '__wallet_balance__', walletKey: wKey, value: diff });
    } else if (incoming > outgoing) {
      const diff = incoming - outgoing;
      surplusTotal += diff;
      rawWalletToDst.push({ walletKey: wKey, dstKey: '__surplus__', value: diff });
    }
  }

  const totalFlow = [...walletTotals.values()].reduce((sum, w) => sum + w.value, 0);
  if (totalFlow <= 0) {
    return {
      width,
      height,
      totalFlow: 0,
      totalIncome: 0,
      totalExpense: 0,
      net: 0,
      nodes: [],
      links: [],
      isEmpty: true,
    };
  }

  // Roll up long tails cleanly while preserving synthetic reconciliation nodes.
  const srcRoll = rollupBuckets(srcCatTotals, maxIncome, '__other_income__', 'Pemasukan lainnya');
  const walletRoll = rollupBuckets(walletTotals, maxWallets, '__other_wallet__', 'Dompet lainnya');
  const dstRoll = rollupBuckets(dstCatTotals, maxExpense, '__other_expense__', 'Kategori lainnya');

  const srcNodesRaw = srcRoll.items.map((item, idx) => ({
    ...item,
    id: `src:${item.key}`,
    column: 0,
    color: item.isOther ? '#64748b' : ['#059669', '#0f766e', '#10b981', '#0e7490', '#334155'][idx % 5],
  }));
  if (balanceSourceTotal > 0) {
    srcNodesRaw.push({
      id: 'src:__wallet_balance__',
      key: '__wallet_balance__',
      label: 'Saldo Dompet',
      value: balanceSourceTotal,
      column: 0,
      color: BALANCE_SOURCE_COLOR,
      isSynthetic: true,
    });
  }

  const walletNodesRaw = walletRoll.items.map((item, idx) => ({
    ...item,
    id: `w:${item.key}`,
    column: 1,
    color: item.isOther ? '#64748b' : ['#0284c7', '#0f766e', '#334155', '#0e7490', '#475569'][idx % 5] || WALLET_COLOR,
  }));

  const dstNodesRaw = dstRoll.items.map((item, idx) => ({
    ...item,
    id: `dst:${item.key}`,
    column: 2,
    color: item.isOther ? '#64748b' : VISUAL_PALETTE[idx % VISUAL_PALETTE.length],
  }));
  if (surplusTotal > 0) {
    dstNodesRaw.push({
      id: 'dst:__surplus__',
      key: '__surplus__',
      label: 'Sisa / Surplus',
      value: surplusTotal,
      column: 2,
      color: SURPLUS_COLOR,
      isSynthetic: true,
    });
  }

  // Merge edges after rollup
  const edgeMap = new Map();
  const addEdge = (sourceId, targetId, value) => {
    if (value <= 0) return;
    const key = `${sourceId}-->${targetId}`;
    edgeMap.set(key, (edgeMap.get(key) || 0) + value);
  };

  for (const edge of rawSrcToWallet) {
    const mappedSrc = edge.srcKey === '__wallet_balance__'
      ? '__wallet_balance__'
      : (srcRoll.remap.get(edge.srcKey) || edge.srcKey);
    const mappedWallet = walletRoll.remap.get(edge.walletKey) || edge.walletKey;
    addEdge(`src:${mappedSrc}`, `w:${mappedWallet}`, edge.value);
  }
  for (const edge of rawWalletToDst) {
    const mappedWallet = walletRoll.remap.get(edge.walletKey) || edge.walletKey;
    const mappedDst = edge.dstKey === '__surplus__'
      ? '__surplus__'
      : (dstRoll.remap.get(edge.dstKey) || edge.dstKey);
    addEdge(`w:${mappedWallet}`, `dst:${mappedDst}`, edge.value);
  }

  // Layout 3 columns inside viewBox
  const padTop = 36;
  const padBottom = 22;
  const usableHeight = Math.max(120, height - padTop - padBottom);
  const nodeWidth = 14;
  const nodeGap = 14;

  const col0X = 16;
  const col1X = Math.round(width / 2 - nodeWidth / 2);
  const col2X = width - 16 - nodeWidth;

  const col0Total = srcNodesRaw.reduce((sum, n) => sum + n.value, 0);
  const col1Total = walletNodesRaw.reduce((sum, n) => sum + n.value, 0);
  const col2Total = dstNodesRaw.reduce((sum, n) => sum + n.value, 0);
  const maxColTotal = Math.max(1, col0Total, col1Total, col2Total);

  const placedCol0 = layoutColumnNodes(srcNodesRaw, { x: col0X, nodeWidth, padTop, usableHeight, nodeGap, maxColTotal });
  const placedCol1 = layoutColumnNodes(walletNodesRaw, { x: col1X, nodeWidth, padTop, usableHeight, nodeGap, maxColTotal });
  const placedCol2 = layoutColumnNodes(dstNodesRaw, { x: col2X, nodeWidth, padTop, usableHeight, nodeGap, maxColTotal });

  const nodeById = new Map();
  const nodes = [...placedCol0, ...placedCol1, ...placedCol2];
  nodes.forEach((n) => nodeById.set(n.id, n));

  // Build smooth cubic Bézier ribbons
  const sortedEdges = [...edgeMap.entries()]
    .map(([key, value]) => {
      const [sourceId, targetId] = key.split('-->');
      return { sourceId, targetId, value };
    })
    .sort((a, b) => {
      const sa = nodeById.get(a.sourceId);
      const sb = nodeById.get(b.sourceId);
      if ((sa?.y || 0) !== (sb?.y || 0)) return (sa?.y || 0) - (sb?.y || 0);
      const ta = nodeById.get(a.targetId);
      const tb = nodeById.get(b.targetId);
      return (ta?.y || 0) - (tb?.y || 0);
    });

  // Precompute outgoing/incoming sums so ribbons fit flush inside node heights
  const outSum = new Map();
  const inSum = new Map();
  for (const edge of sortedEdges) {
    outSum.set(edge.sourceId, (outSum.get(edge.sourceId) || 0) + edge.value);
    inSum.set(edge.targetId, (inSum.get(edge.targetId) || 0) + edge.value);
  }

  const links = sortedEdges.map((edge, idx) => {
    const src = nodeById.get(edge.sourceId);
    const dst = nodeById.get(edge.targetId);
    if (!src || !dst) return null;

    const h0 = src.height * (edge.value / Math.max(1, outSum.get(src.id) || src.value));
    const h1 = dst.height * (edge.value / Math.max(1, inSum.get(dst.id) || dst.value));

    const y0Top = src.outCursor;
    const y0Bot = y0Top + h0;
    src.outCursor = y0Bot;

    const y1Top = dst.inCursor;
    const y1Bot = y1Top + h1;
    dst.inCursor = y1Bot;

    const x0 = src.x + src.width;
    const x1 = dst.x;
    const midX = (x0 + x1) / 2;

    const pathD = [
      `M ${x0.toFixed(1)} ${y0Top.toFixed(1)}`,
      `C ${midX.toFixed(1)} ${y0Top.toFixed(1)}, ${midX.toFixed(1)} ${y1Top.toFixed(1)}, ${x1.toFixed(1)} ${y1Top.toFixed(1)}`,
      `L ${x1.toFixed(1)} ${y1Bot.toFixed(1)}`,
      `C ${midX.toFixed(1)} ${y1Bot.toFixed(1)}, ${midX.toFixed(1)} ${y0Bot.toFixed(1)}, ${x0.toFixed(1)} ${y0Bot.toFixed(1)}`,
      'Z',
    ].join(' ');

    return {
      id: `link-${idx}`,
      sourceId: src.id,
      targetId: dst.id,
      sourceLabel: src.label,
      targetLabel: dst.label,
      value: edge.value,
      percent: totalFlow > 0 ? (edge.value / totalFlow) * 100 : 0,
      color: src.column === 0 ? src.color : dst.color,
      pathD,
    };
  }).filter(Boolean);

  return {
    width,
    height,
    totalFlow,
    totalIncome,
    totalExpense,
    net: totalIncome - totalExpense,
    nodes: nodes.map((n) => ({
      id: n.id,
      key: n.key,
      walletId: n.walletId ?? null,
      categoryName: n.categoryName ?? null,
      label: n.label,
      value: n.value,
      percent: totalFlow > 0 ? (n.value / totalFlow) * 100 : 0,
      column: n.column,
      color: n.color,
      x: n.x,
      y: n.y,
      width: n.width,
      height: n.height,
      isSynthetic: Boolean(n.isSynthetic),
      isOther: Boolean(n.isOther),
    })),
    links,
    isEmpty: false,
  };
}
