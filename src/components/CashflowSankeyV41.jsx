import { useMemo, useState } from 'react';
import { usePrivacy } from '../context/PrivacyContext';
import { rupiah } from '../lib/financeDataV35';
import { buildCashflowSankeyData } from '../lib/visualAnalyticsV41';

export default function CashflowSankeyV41({
  transactions = [],
  activeWalletId = 'all',
  activeCategoryName = '',
  onFilterWallet,
  onFilterCategory,
}) {
  usePrivacy();
  const [hovered, setHovered] = useState(null); // { kind: 'node' | 'link', id }

  const sankey = useMemo(
    () => buildCashflowSankeyData(transactions, { width: 860, height: 390 }),
    [transactions]
  );

  const activeInfo = useMemo(() => {
    if (!hovered || sankey.isEmpty) return null;
    if (hovered.kind === 'link') {
      const link = sankey.links.find((l) => l.id === hovered.id);
      if (!link) return null;
      return {
        title: `${link.sourceLabel} → ${link.targetLabel}`,
        amount: link.value,
        percent: link.percent,
        connectedNodeIds: new Set([link.sourceId, link.targetId]),
        connectedLinkIds: new Set([link.id]),
      };
    }
    const node = sankey.nodes.find((n) => n.id === hovered.id);
    if (!node) return null;
    const connectedLinkIds = new Set();
    const connectedNodeIds = new Set([node.id]);
    sankey.links.forEach((link) => {
      if (link.sourceId === node.id || link.targetId === node.id) {
        connectedLinkIds.add(link.id);
        connectedNodeIds.add(link.sourceId);
        connectedNodeIds.add(link.targetId);
      }
    });
    return {
      title: node.label,
      amount: node.value,
      percent: node.percent,
      hint: node.isSynthetic
        ? 'Agregat / penyeimbang saldo'
        : node.column === 1
          ? 'Klik untuk filter dompet ini'
          : 'Klik untuk filter kategori ini',
      connectedNodeIds,
      connectedLinkIds,
    };
  }, [hovered, sankey]);

  const handleNodeClick = (node) => {
    if (node.isSynthetic) return;
    if (node.column === 1 && node.walletId != null && onFilterWallet) {
      const next = String(activeWalletId) === String(node.walletId) ? 'all' : String(node.walletId);
      onFilterWallet(next);
    } else if (node.column === 0 && node.categoryName && onFilterCategory) {
      const isSame = activeCategoryName === node.categoryName;
      onFilterCategory(isSame ? null : { name: node.categoryName, type: 'income' });
    } else if (node.column === 2 && node.categoryName && onFilterCategory) {
      const isSame = activeCategoryName === node.categoryName;
      onFilterCategory(isSame ? null : { name: node.categoryName, type: 'expense' });
    }
  };

  return (
    <div className="liquid-nav rounded-[2.2rem] p-5 md:p-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-4">
        <div>
          <p className="text-[10px] uppercase tracking-[0.15em] font-medium text-slate-500 dark:text-slate-400">
            Peta Aliran Uang · Cashflow Sankey
          </p>
          <h2 className="text-lg md:text-xl font-semibold mt-1">
            Dari sumber pemasukan ke dompet & pengeluaran
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-4 text-xs tabular-nums">
          <div>
            <span className="text-[10px] uppercase tracking-wider text-slate-500 dark:text-slate-400 block">Masuk</span>
            <span className="lf-money font-semibold text-emerald-600 dark:text-emerald-300">+{rupiah(sankey.totalIncome)}</span>
          </div>
          <div>
            <span className="text-[10px] uppercase tracking-wider text-slate-500 dark:text-slate-400 block">Keluar</span>
            <span className="lf-money font-semibold text-rose-500">-{rupiah(sankey.totalExpense)}</span>
          </div>
          <div>
            <span className="text-[10px] uppercase tracking-wider text-slate-500 dark:text-slate-400 block">Net</span>
            <span className={`lf-money font-semibold ${sankey.net < 0 ? 'text-rose-500' : 'text-slate-900 dark:text-white'}`}>
              {sankey.net >= 0 ? '+' : ''}{rupiah(sankey.net)}
            </span>
          </div>
        </div>
      </div>

      {/* Live inspector bar */}
      <div className="min-h-[40px] rounded-2xl bg-slate-900/[0.04] dark:bg-white/[.04] border border-slate-200/60 dark:border-white/10 px-3.5 py-2 mb-4 flex flex-wrap items-center justify-between gap-2 text-xs">
        {activeInfo ? (
          <>
            <span className="font-semibold text-slate-900 dark:text-slate-100 truncate">
              {activeInfo.title}
            </span>
            <span className="lf-money font-semibold tabular-nums text-slate-700 dark:text-slate-200 whitespace-nowrap">
              {rupiah(activeInfo.amount)} · {activeInfo.percent.toFixed(1)}% aliran
              {activeInfo.hint ? ` · ${activeInfo.hint}` : ''}
            </span>
          </>
        ) : (
          <span className="text-slate-500 dark:text-slate-400 text-[11px]">
            Arahkan kursor atau ketuk pita/node untuk menyorot jalur uang. Klik dompet atau kategori untuk langsung memfilter.
          </span>
        )}
      </div>

      {sankey.isEmpty ? (
        <div className="py-16 text-center text-sm text-slate-400">
          Belum ada aliran transaksi pada rentang filter ini.
        </div>
      ) : (
        <div className="overflow-x-auto pb-1 -mx-1 px-1" data-no-tab-swipe="true">
          <div className="min-w-[680px]">
            <svg
              viewBox={`0 0 ${sankey.width} ${sankey.height}`}
              className="w-full h-auto"
              role="img"
              aria-label="Diagram Sankey aliran uang dari sumber pemasukan ke dompet hingga kategori pengeluaran"
              onMouseLeave={() => setHovered(null)}
            >
              {/* Column Headers */}
              <text x="16" y="18" className="fill-slate-500 dark:fill-slate-400 text-[10px] font-semibold uppercase tracking-[0.12em]">
                Sumber Pemasukan
              </text>
              <text x={sankey.width / 2} y="18" textAnchor="middle" className="fill-slate-500 dark:fill-slate-400 text-[10px] font-semibold uppercase tracking-[0.12em]">
                Dompet / Rekening
              </text>
              <text x={sankey.width - 16} y="18" textAnchor="end" className="fill-slate-500 dark:fill-slate-400 text-[10px] font-semibold uppercase tracking-[0.12em]">
                Pengeluaran & Sisa
              </text>

              {/* Flow Ribbons */}
              <g>
                {sankey.links.map((link) => {
                  const isConnected = activeInfo ? activeInfo.connectedLinkIds.has(link.id) : true;
                  const isDirectlyHovered = hovered?.kind === 'link' && hovered.id === link.id;
                  const opacity = activeInfo
                    ? isDirectlyHovered
                      ? 0.82
                      : isConnected
                        ? 0.58
                        : 0.08
                    : 0.34;

                  return (
                    <path
                      key={link.id}
                      d={link.pathD}
                      fill={link.color}
                      fillOpacity={opacity}
                      onMouseEnter={() => setHovered({ kind: 'link', id: link.id })}
                      onClick={() => setHovered({ kind: 'link', id: link.id })}
                      className="transition-opacity duration-200 motion-reduce:transition-none cursor-pointer"
                    />
                  );
                })}
              </g>

              {/* Column Nodes + crisp labels */}
              <g>
                {sankey.nodes.map((node) => {
                  const isHighlighted = activeInfo ? activeInfo.connectedNodeIds.has(node.id) : true;
                  const isFilteredNode =
                    (node.column === 1 && node.walletId != null && String(activeWalletId) === String(node.walletId))
                    || (node.column !== 1 && node.categoryName && activeCategoryName === node.categoryName);

                  const labelX = node.column === 0
                    ? node.x + node.width + 8
                    : node.column === 2
                      ? node.x - 8
                      : node.x + node.width / 2;
                  const textAnchor = node.column === 0 ? 'start' : node.column === 2 ? 'end' : 'middle';
                  const centerY = node.y + node.height / 2;
                  const showInlineAmount = node.height >= 26;
                  const shortLabel = node.label.length > 22 ? `${node.label.slice(0, 20)}…` : node.label;

                  return (
                    <g
                      key={node.id}
                      onMouseEnter={() => setHovered({ kind: 'node', id: node.id })}
                      onClick={() => handleNodeClick(node)}
                      className={node.isSynthetic ? 'cursor-default' : 'cursor-pointer'}
                      style={{ opacity: isHighlighted ? 1 : 0.32 }}
                    >
                      <rect
                        x={node.x}
                        y={node.y}
                        width={node.width}
                        height={node.height}
                        rx="5"
                        fill={node.color}
                        stroke={isFilteredNode ? '#0f172a' : 'transparent'}
                        strokeWidth={isFilteredNode ? 2 : 0}
                      />
                      {node.column === 1 ? (
                        <g className="pointer-events-none">
                          <rect
                            x={labelX - 56}
                            y={centerY - (showInlineAmount ? 14 : 9)}
                            width="112"
                            height={showInlineAmount ? 28 : 18}
                            rx="7"
                            className="fill-white/85 dark:fill-slate-900/85"
                          />
                          <text
                            x={labelX}
                            y={showInlineAmount ? centerY - 2 : centerY + 4}
                            textAnchor="middle"
                            className="fill-slate-900 dark:fill-slate-100 text-[10.5px] font-semibold"
                          >
                            {node.label.length > 16 ? `${node.label.slice(0, 14)}…` : node.label}
                          </text>
                          {showInlineAmount && (
                            <text
                              x={labelX}
                              y={centerY + 10}
                              textAnchor="middle"
                              className="fill-slate-500 dark:fill-slate-400 text-[9px] font-medium tabular-nums"
                            >
                              {rupiah(node.value)}
                            </text>
                          )}
                        </g>
                      ) : (
                        <g className="pointer-events-none">
                          <text
                            x={labelX}
                            y={showInlineAmount ? centerY - 2 : centerY + 4}
                            textAnchor={textAnchor}
                            className="fill-slate-900 dark:fill-slate-100 text-[11px] font-semibold"
                          >
                            {shortLabel}
                          </text>
                          {showInlineAmount && (
                            <text
                              x={labelX}
                              y={centerY + 11}
                              textAnchor={textAnchor}
                              className="fill-slate-500 dark:fill-slate-400 text-[9.5px] font-medium tabular-nums"
                            >
                              {rupiah(node.value)} · {node.percent.toFixed(0)}%
                            </text>
                          )}
                        </g>
                      )}
                    </g>
                  );
                })}
              </g>
            </svg>
          </div>
        </div>
      )}
    </div>
  );
}
