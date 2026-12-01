import React, { useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Activity,
  Award,
  BarChart3,
  Brain,
  Filter,
  Flame,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import {
  AppSettings,
  PLAYBOOK_SETUPS,
  PlaybookSetup,
  PropAccount,
  Trade,
  TradeSide,
} from '../types';
import { computeFullAnalysis } from '../utils/analytics';
import { addDaysISO, formatMoney, formatPct, formatR, getTodayISO, USD_TO_INR } from '../utils/format';

interface AnalysisTabProps {
  accounts: PropAccount[];
  trades: Trade[];
  settings: AppSettings;
}

type RangeFilter = 'all' | '7d' | '30d' | 'month' | '90d';
type MainChartMode = 'equity' | 'r-curve' | 'drawdown';

const RANGE_OPTIONS: { id: RangeFilter; label: string }[] = [
  { id: 'all', label: 'All Time' },
  { id: '7d', label: '7D' },
  { id: '30d', label: '30D' },
  { id: 'month', label: 'This Month' },
  { id: '90d', label: '90D' },
];

export const AnalysisTab: React.FC<AnalysisTabProps> = ({ accounts, trades, settings }) => {
  const [accountFilter, setAccountFilter] = useState<string>('all');
  const [rangeFilter, setRangeFilter] = useState<RangeFilter>('all');
  const [setupFilter, setSetupFilter] = useState<'all' | PlaybookSetup>('all');
  const [sideFilter, setSideFilter] = useState<'all' | TradeSide>('all');
  const [chartMode, setChartMode] = useState<MainChartMode>('equity');

  const today = getTodayISO();

  const filteredTrades = useMemo(() => {
    let minDate: string | null = null;
    if (rangeFilter === '7d') minDate = addDaysISO(today, -6);
    else if (rangeFilter === '30d') minDate = addDaysISO(today, -29);
    else if (rangeFilter === '90d') minDate = addDaysISO(today, -89);
    else if (rangeFilter === 'month') minDate = `${today.slice(0, 7)}-01`;

    return trades.filter((t) => {
      if (t.status === 'open') return false;
      if (accountFilter !== 'all' && t.accountId !== accountFilter) return false;
      if (setupFilter !== 'all' && t.setup !== setupFilter) return false;
      if (sideFilter !== 'all' && t.side !== sideFilter) return false;
      if (minDate && t.date < minDate) return false;
      return true;
    });
  }, [trades, accountFilter, rangeFilter, setupFilter, sideFilter, today]);

  const analysis = useMemo(() => computeFullAnalysis(filteredTrades), [filteredTrades]);
  const { summary } = analysis;

  const mult = settings.currency === 'INR' ? USD_TO_INR : 1;
  const currencyPrefix = settings.currency === 'INR' ? '₹' : '$';

  const chartSeries = useMemo(
    () =>
      analysis.equitySeries.map((pt) => ({
        ...pt,
        displayCumPnl: Math.round(pt.cumPnl * mult),
        displayDrawdown: Math.round(pt.drawdownUsd * mult),
      })),
    [analysis.equitySeries, mult]
  );

  const weekdaySeries = useMemo(
    () =>
      analysis.weekdays.map((w) => ({
        ...w,
        displayPnl: Math.round(w.netPnl * mult),
      })),
    [analysis.weekdays, mult]
  );

  const maxSymbolAbsPnl = useMemo(
    () => Math.max(1, ...analysis.symbols.map((s) => Math.abs(s.netPnl))),
    [analysis.symbols]
  );

  const hasActiveFilters =
    accountFilter !== 'all' ||
    rangeFilter !== 'all' ||
    setupFilter !== 'all' ||
    sideFilter !== 'all';

  const resetFilters = () => {
    setAccountFilter('all');
    setRangeFilter('all');
    setSetupFilter('all');
    setSideFilter('all');
  };

  return (
    <div className="space-y-6">
      {/* Header & Interactive Filters */}
      <section className="tb-glass rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="flex items-start gap-3">
            <div
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl"
              style={{
                backgroundColor: 'var(--accent-soft)',
                color: 'var(--accent-text)',
              }}
            >
              <BarChart3 className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-lg sm:text-xl font-bold tracking-tight text-[var(--text-primary)]">
                Performance Analysis
              </h1>
              <p className="text-xs text-[var(--text-muted)]">
                Deep edge breakdown across equity curve, R-multiples, symbols, playbook setups,
                weekdays, and trading psychology.
              </p>
            </div>
          </div>

          {/* Timeframe Pills */}
          <div className="flex flex-wrap items-center gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-input)] p-1 self-start lg:self-auto">
            {RANGE_OPTIONS.map((opt) => {
              const active = rangeFilter === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setRangeFilter(opt.id)}
                  className="rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
                  style={{
                    backgroundColor: active ? 'var(--nav-pill)' : 'transparent',
                    color: active ? 'var(--nav-pill-text)' : 'var(--text-secondary)',
                  }}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Filter Controls Row */}
        <div className="flex flex-wrap items-center gap-2.5 pt-3 border-t border-[var(--border-subtle)]">
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--text-muted)] mr-1">
            <Filter className="w-3.5 h-3.5" />
            Filters:
          </span>

          <select
            aria-label="Filter by account"
            value={accountFilter}
            onChange={(e) => setAccountFilter(e.target.value)}
            className="tb-input rounded-xl px-3 py-1.5 text-xs font-medium cursor-pointer"
          >
            <option value="all">All Accounts ({accounts.length})</option>
            {accounts.map((acc) => (
              <option key={acc.id} value={acc.id}>
                {acc.name}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by playbook setup"
            value={setupFilter}
            onChange={(e) => setSetupFilter(e.target.value as 'all' | PlaybookSetup)}
            className="tb-input rounded-xl px-3 py-1.5 text-xs font-medium cursor-pointer"
          >
            <option value="all">All Playbook Setups</option>
            {PLAYBOOK_SETUPS.map((setup) => (
              <option key={setup} value={setup}>
                {setup}
              </option>
            ))}
          </select>

          <div className="flex items-center gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-input)] p-0.5">
            {(['all', 'Long', 'Short'] as const).map((s) => {
              const active = sideFilter === s;
              return (
                <button
                  key={s}
                  type="button"
                  onClick={() => setSideFilter(s)}
                  className="rounded-lg px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer"
                  style={{
                    backgroundColor: active ? 'var(--accent-soft)' : 'transparent',
                    color: active ? 'var(--accent-text)' : 'var(--text-secondary)',
                  }}
                >
                  {s === 'all' ? 'All Sides' : s}
                </button>
              );
            })}
          </div>

          <div className="ml-auto flex items-center gap-2.5">
            <span className="font-mono-num text-xs text-[var(--text-muted)]">
              <strong className="text-[var(--text-primary)]">{summary.totalTrades}</strong> closed
              trades
            </span>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="tb-btn-ghost inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                Reset
              </button>
            )}
          </div>
        </div>
      </section>

      {summary.totalTrades === 0 ? (
        <section className="tb-glass rounded-2xl p-10 text-center space-y-2">
          <Activity className="w-8 h-8 mx-auto text-[var(--text-muted)]" />
          <h2 className="text-base font-semibold text-[var(--text-primary)]">
            No closed trades match these filters
          </h2>
          <p className="text-xs text-[var(--text-muted)] max-w-md mx-auto">
            Close open trades in the Journal or widen your filter selection to view full performance
            analytics.
          </p>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={resetFilters}
              className="tb-btn-primary mt-2 inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Show All Trades
            </button>
          )}
        </section>
      ) : (
        <>
          {/* 6 Core Analytical KPI Cards */}
          <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
            {/* Net Realized P&L */}
            <div className="tb-glass rounded-2xl p-5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-[var(--text-muted)]">
                  Net Realized P&amp;L
                </span>
                <span className="font-mono-num text-xs font-semibold text-[var(--accent-text)]">
                  {formatR(summary.totalR)} Total
                </span>
              </div>
              <p
                className="mt-2 font-mono-num text-2xl sm:text-3xl font-bold"
                style={{ color: summary.netPnl >= 0 ? 'var(--positive)' : 'var(--negative)' }}
              >
                {formatMoney(summary.netPnl, settings.currency, settings.privacyMode, {
                  signed: true,
                })}
              </p>
              <div className="mt-2 flex items-center justify-between text-xs text-[var(--text-secondary)]">
                <span>
                  Gross +{' '}
                  <strong className="font-mono-num" style={{ color: 'var(--positive)' }}>
                    {formatMoney(summary.grossProfit, settings.currency, settings.privacyMode, {
                      compact: true,
                    })}
                  </strong>
                </span>
                <span>
                  Loss -{' '}
                  <strong className="font-mono-num" style={{ color: 'var(--negative)' }}>
                    {formatMoney(summary.grossLoss, settings.currency, settings.privacyMode, {
                      compact: true,
                    })}
                  </strong>
                </span>
              </div>
            </div>

            {/* Win Rate & Expectancy */}
            <div className="tb-glass rounded-2xl p-5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-[var(--text-muted)]">
                  Win Rate &amp; Expectancy
                </span>
                <span className="font-mono-num text-xs text-[var(--text-secondary)]">
                  {summary.wins}W / {summary.losses}L / {summary.breakeven}BE
                </span>
              </div>
              <p className="mt-2 font-mono-num text-2xl sm:text-3xl font-bold text-[var(--text-primary)]">
                {formatPct(summary.winRate, false, 1)}
              </p>
              <div className="mt-2 flex items-center justify-between text-xs text-[var(--text-secondary)]">
                <span>
                  Expectancy:{' '}
                  <strong
                    className="font-mono-num"
                    style={{
                      color: summary.expectancyUsd >= 0 ? 'var(--positive)' : 'var(--negative)',
                    }}
                  >
                    {formatMoney(summary.expectancyUsd, settings.currency, settings.privacyMode, {
                      signed: true,
                    })}
                  </strong>
                </span>
                <span className="font-mono-num font-semibold text-[var(--accent-text)]">
                  Avg {formatR(summary.avgR)}
                </span>
              </div>
            </div>

            {/* Profit Factor & Payoff Ratio */}
            <div className="tb-glass rounded-2xl p-5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-[var(--text-muted)]">
                  Profit Factor
                </span>
                <span className="font-mono-num text-xs text-[var(--text-secondary)]">
                  Payoff {summary.payoffRatio.toFixed(2)} : 1
                </span>
              </div>
              <p
                className="mt-2 font-mono-num text-2xl sm:text-3xl font-bold"
                style={{
                  color: summary.profitFactor >= 1.5 ? 'var(--positive)' : 'var(--text-primary)',
                }}
              >
                {summary.profitFactor.toFixed(2)}
              </p>
              <div className="mt-2 flex items-center justify-between text-xs text-[var(--text-secondary)]">
                <span>
                  Avg Win{' '}
                  <strong className="font-mono-num" style={{ color: 'var(--positive)' }}>
                    {formatMoney(summary.avgWin, settings.currency, settings.privacyMode)}
                  </strong>
                </span>
                <span>
                  Avg Loss{' '}
                  <strong className="font-mono-num" style={{ color: 'var(--negative)' }}>
                    -{formatMoney(summary.avgLoss, settings.currency, settings.privacyMode)}
                  </strong>
                </span>
              </div>
            </div>

            {/* Peak-to-Trough Max Drawdown */}
            <div className="tb-glass rounded-2xl p-5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-[var(--text-muted)]">
                  Max Realized Drawdown
                </span>
                <TrendingDown className="w-4 h-4 text-rose-400" />
              </div>
              <p
                className="mt-2 font-mono-num text-2xl sm:text-3xl font-bold"
                style={{ color: summary.maxDrawdownUsd > 0 ? 'var(--negative)' : 'var(--positive)' }}
              >
                {summary.maxDrawdownUsd > 0 ? '-' : ''}
                {formatMoney(summary.maxDrawdownUsd, settings.currency, settings.privacyMode)}
              </p>
              <div className="mt-2 flex items-center justify-between text-xs text-[var(--text-secondary)]">
                <span>Peak-to-trough equity dip</span>
                <span className="font-mono-num font-semibold" style={{ color: 'var(--negative)' }}>
                  -{summary.maxDrawdownR.toFixed(2)}R
                </span>
              </div>
            </div>

            {/* Best & Worst Trade */}
            <div className="tb-glass rounded-2xl p-5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-[var(--text-muted)]">
                  Best / Worst Trade
                </span>
                <Award className="w-4 h-4 text-[var(--accent-text)]" />
              </div>
              <div className="mt-2 grid grid-cols-2 gap-3">
                <div>
                  <span className="block text-[10px] text-[var(--text-muted)]">
                    Best ({summary.bestTrade?.symbol ?? '—'})
                  </span>
                  <span
                    className="font-mono-num text-lg font-bold"
                    style={{ color: 'var(--positive)' }}
                  >
                    {formatMoney(summary.bestTrade?.netPnl ?? 0, settings.currency, settings.privacyMode, {
                      signed: true,
                    })}
                  </span>
                </div>
                <div className="text-right">
                  <span className="block text-[10px] text-[var(--text-muted)]">
                    Worst ({summary.worstTrade?.symbol ?? '—'})
                  </span>
                  <span
                    className="font-mono-num text-lg font-bold"
                    style={{ color: 'var(--negative)' }}
                  >
                    {formatMoney(summary.worstTrade?.netPnl ?? 0, settings.currency, settings.privacyMode, {
                      signed: true,
                    })}
                  </span>
                </div>
              </div>
            </div>

            {/* Streaks & Rule Compliance */}
            <div className="tb-glass rounded-2xl p-5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-[var(--text-muted)]">
                  Streaks &amp; Discipline
                </span>
                <Flame className="w-4 h-4 text-amber-400" />
              </div>
              <div className="mt-2 flex items-baseline justify-between gap-2">
                <span className="font-mono-num text-2xl sm:text-3xl font-bold text-[var(--text-primary)]">
                  {summary.compliancePct.toFixed(0)}%
                </span>
                <span className="text-xs font-semibold text-[var(--accent-text)]">
                  {summary.currentStreak > 0
                    ? `${summary.currentStreak}W Active`
                    : summary.currentStreak < 0
                    ? `${Math.abs(summary.currentStreak)}L Active`
                    : 'Flat'}
                </span>
              </div>
              <div className="mt-2 flex items-center justify-between text-xs text-[var(--text-secondary)]">
                <span>
                  Best Streak:{' '}
                  <strong className="font-mono-num" style={{ color: 'var(--positive)' }}>
                    {summary.bestWinStreak}W
                  </strong>
                </span>
                <span>
                  Max Loss Streak:{' '}
                  <strong className="font-mono-num" style={{ color: 'var(--negative)' }}>
                    {summary.worstLossStreak}L
                  </strong>
                </span>
              </div>
            </div>
          </section>

          {/* Main Curve Card: Equity / R-Multiple / Underwater Drawdown */}
          <section className="tb-glass rounded-2xl p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-[var(--text-primary)]">
                  {chartMode === 'equity'
                    ? 'Trade-by-Trade Equity Curve'
                    : chartMode === 'r-curve'
                    ? 'Cumulative R-Multiple Growth'
                    : 'Underwater Drawdown Curve'}
                </h2>
                <p className="text-xs text-[var(--text-muted)]">
                  {chartMode === 'equity'
                    ? 'Realized cumulative P&L progression across filtered closed trades'
                    : chartMode === 'r-curve'
                    ? 'Risk-normalized performance independent of account size'
                    : 'Realized pullback depth below prior cumulative equity peaks'}
                </p>
              </div>

              <div className="flex items-center gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-input)] p-1">
                {(
                  [
                    { id: 'equity', label: `Equity (${currencyPrefix})` },
                    { id: 'r-curve', label: 'R-Curve (R)' },
                    { id: 'drawdown', label: 'Drawdown' },
                  ] as const
                ).map((m) => {
                  const active = chartMode === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setChartMode(m.id)}
                      className="rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
                      style={{
                        backgroundColor: active ? 'var(--nav-pill)' : 'transparent',
                        color: active ? 'var(--nav-pill-text)' : 'var(--text-secondary)',
                      }}
                    >
                      {m.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="h-[290px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={chartSeries} margin={{ top: 10, right: 12, left: 0, bottom: 0 }}>
                  <defs>
                    <linearGradient id="tbAnalysisEqGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#3b82f6" stopOpacity={0.35} />
                      <stop offset="95%" stopColor="#3b82f6" stopOpacity={0.02} />
                    </linearGradient>
                    <linearGradient id="tbAnalysisRGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#10b981" stopOpacity={0.35} />
                      <stop offset="95%" stopColor="#10b981" stopOpacity={0.02} />
                    </linearGradient>
                    <linearGradient id="tbAnalysisDdGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#f43f5e" stopOpacity={0.06} />
                      <stop offset="95%" stopColor="#f43f5e" stopOpacity={0.38} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" />
                  <XAxis
                    dataKey="label"
                    stroke="var(--chart-axis)"
                    tick={{ fontSize: 11 }}
                    tickLine={false}
                    axisLine={false}
                  />
                  <YAxis
                    stroke="var(--chart-axis)"
                    tick={{ fontSize: 11 }}
                    tickLine={false}
                    axisLine={false}
                    width={64}
                    tickFormatter={(v) => {
                      if (chartMode === 'r-curve') return `${v}R`;
                      return settings.privacyMode ? '•••' : `${currencyPrefix}${v}`;
                    }}
                  />
                  <ReferenceLine y={0} stroke="var(--border-strong)" strokeDasharray="4 4" />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: 'var(--bg-card-solid)',
                      border: '1px solid var(--border-strong)',
                      borderRadius: '12px',
                      color: 'var(--text-primary)',
                      fontSize: '12px',
                    }}
                    formatter={(val: unknown) => {
                      const num = Number(val);
                      if (chartMode === 'r-curve') return [`${num >= 0 ? '+' : ''}${num.toFixed(2)}R`, 'Cumulative R'];
                      const label = chartMode === 'drawdown' ? 'Drawdown' : 'Cumulative P&L';
                      return [
                        settings.privacyMode
                          ? `${currencyPrefix}•••••`
                          : `${currencyPrefix}${num.toLocaleString()}`,
                        label,
                      ];
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey={
                      chartMode === 'equity'
                        ? 'displayCumPnl'
                        : chartMode === 'r-curve'
                        ? 'cumR'
                        : 'displayDrawdown'
                    }
                    stroke={
                      chartMode === 'equity'
                        ? '#3b82f6'
                        : chartMode === 'r-curve'
                        ? '#10b981'
                        : '#f43f5e'
                    }
                    strokeWidth={2.5}
                    fill={
                      chartMode === 'equity'
                        ? 'url(#tbAnalysisEqGrad)'
                        : chartMode === 'r-curve'
                        ? 'url(#tbAnalysisRGrad)'
                        : 'url(#tbAnalysisDdGrad)'
                    }
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </section>

          {/* Row: Long vs Short + Playbook Setup Breakdown */}
          <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Long vs Short */}
            <div className="tb-glass lg:col-span-5 rounded-2xl p-5 space-y-4">
              <div>
                <h2 className="text-base font-semibold text-[var(--text-primary)]">
                  Directional Bias (Long vs Short)
                </h2>
                <p className="text-xs text-[var(--text-muted)]">
                  Compare execution accuracy and profit factor across buy and sell setups.
                </p>
              </div>

              <div className="space-y-3">
                {analysis.sides.map((s) => {
                  const isLong = s.side === 'Long';
                  return (
                    <div
                      key={s.side}
                      className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-input)] p-4 space-y-2.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          {isLong ? (
                            <TrendingUp className="w-4 h-4 text-emerald-400" />
                          ) : (
                            <TrendingDown className="w-4 h-4 text-rose-400" />
                          )}
                          <span className="text-sm font-bold text-[var(--text-primary)]">
                            {s.side} Trades
                          </span>
                          <span className="text-xs text-[var(--text-muted)]">({s.trades})</span>
                        </div>
                        <span
                          className="font-mono-num text-sm font-bold"
                          style={{ color: s.netPnl >= 0 ? 'var(--positive)' : 'var(--negative)' }}
                        >
                          {formatMoney(s.netPnl, settings.currency, settings.privacyMode, {
                            signed: true,
                          })}
                        </span>
                      </div>

                      <div className="h-2 w-full rounded-full bg-[var(--bg-elevated)] overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all"
                          style={{
                            width: `${Math.min(100, s.winRate)}%`,
                            backgroundColor: isLong ? '#10b981' : '#f43f5e',
                          }}
                        />
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--text-secondary)]">
                        <span className="font-mono-num">
                          WR <strong className="text-[var(--text-primary)]">{s.winRate.toFixed(1)}%</strong>{' '}
                          ({s.wins}W / {s.losses}L)
                        </span>
                        <span className="font-mono-num">
                          Avg <strong className="text-[var(--accent-text)]">{formatR(s.avgR)}</strong> · PF{' '}
                          <strong className="text-[var(--text-primary)]">{s.profitFactor.toFixed(2)}</strong>
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Playbook Setup Edge */}
            <div className="tb-glass lg:col-span-7 rounded-2xl p-5 space-y-4">
              <div>
                <h2 className="text-base font-semibold text-[var(--text-primary)]">
                  Playbook Setup Breakdown
                </h2>
                <p className="text-xs text-[var(--text-muted)]">
                  Profitability, expectancy, and rule compliance per A+ playbook model.
                </p>
              </div>

              <div className="space-y-3">
                {analysis.setups.map((st) => (
                  <div
                    key={st.setup}
                    className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-input)] p-4 space-y-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h3 className="text-sm font-bold text-[var(--text-primary)]">{st.setup}</h3>
                        <p className="text-xs text-[var(--text-muted)]">
                          {st.trades} trades · {st.wins}W / {st.losses}L · {st.compliancePct.toFixed(0)}% rule compliance
                        </p>
                      </div>
                      <span
                        className="font-mono-num text-base font-bold"
                        style={{ color: st.netPnl >= 0 ? 'var(--positive)' : 'var(--negative)' }}
                      >
                        {formatMoney(st.netPnl, settings.currency, settings.privacyMode, {
                          signed: true,
                        })}
                      </span>
                    </div>

                    <div className="grid grid-cols-3 gap-2.5 text-xs">
                      <div className="rounded-lg bg-[var(--bg-card-solid)] px-3 py-2">
                        <span className="block text-[10px] text-[var(--text-muted)]">Win Rate</span>
                        <span className="font-mono-num font-bold text-[var(--text-primary)]">
                          {st.winRate.toFixed(1)}%
                        </span>
                      </div>
                      <div className="rounded-lg bg-[var(--bg-card-solid)] px-3 py-2">
                        <span className="block text-[10px] text-[var(--text-muted)]">Avg R</span>
                        <span
                          className="font-mono-num font-bold"
                          style={{ color: st.avgR >= 0 ? 'var(--positive)' : 'var(--negative)' }}
                        >
                          {formatR(st.avgR)}
                        </span>
                      </div>
                      <div className="rounded-lg bg-[var(--bg-card-solid)] px-3 py-2">
                        <span className="block text-[10px] text-[var(--text-muted)]">Expectancy</span>
                        <span
                          className="font-mono-num font-bold"
                          style={{
                            color: st.expectancyUsd >= 0 ? 'var(--positive)' : 'var(--negative)',
                          }}
                        >
                          {formatMoney(st.expectancyUsd, settings.currency, settings.privacyMode, {
                            signed: true,
                          })}
                        </span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </section>

          {/* Row: Day-of-Week P&L + R-Multiple Distribution */}
          <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Day of Week */}
            <div className="tb-glass lg:col-span-6 rounded-2xl p-5 space-y-4">
              <div>
                <h2 className="text-base font-semibold text-[var(--text-primary)]">
                  Day-of-Week Performance
                </h2>
                <p className="text-xs text-[var(--text-muted)]">
                  Identify your strongest trading days and avoid statistically leaky weekdays.
                </p>
              </div>

              <div className="h-[220px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={weekdaySeries} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" />
                    <XAxis
                      dataKey="day"
                      stroke="var(--chart-axis)"
                      tick={{ fontSize: 11 }}
                      tickLine={false}
                      axisLine={false}
                    />
                    <YAxis
                      stroke="var(--chart-axis)"
                      tick={{ fontSize: 11 }}
                      tickLine={false}
                      axisLine={false}
                      width={56}
                      tickFormatter={(v) =>
                        settings.privacyMode ? '•••' : `${currencyPrefix}${v}`
                      }
                    />
                    <ReferenceLine y={0} stroke="var(--border-strong)" />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: 'var(--bg-card-solid)',
                        border: '1px solid var(--border-strong)',
                        borderRadius: '12px',
                        color: 'var(--text-primary)',
                        fontSize: '12px',
                      }}
                      formatter={(val: unknown) => [
                        settings.privacyMode
                          ? `${currencyPrefix}•••••`
                          : `${currencyPrefix}${Number(val).toLocaleString()}`,
                        'Net P&L',
                      ]}
                    />
                    <Bar dataKey="displayPnl" radius={[6, 6, 0, 0]}>
                      {weekdaySeries.map((entry) => (
                        <Cell
                          key={entry.day}
                          fill={entry.displayPnl >= 0 ? '#10b981' : '#f43f5e'}
                        />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>

              <div className="grid grid-cols-5 gap-1.5 text-center">
                {analysis.weekdays.slice(0, 5).map((w) => (
                  <div
                    key={w.day}
                    className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] py-1.5 px-1"
                  >
                    <span className="block text-[10px] font-semibold text-[var(--text-muted)]">
                      {w.day}
                    </span>
                    <span className="font-mono-num text-[11px] font-bold text-[var(--text-primary)]">
                      {w.trades > 0 ? `${w.winRate.toFixed(0)}%` : '—'}
                    </span>
                    <span className="block text-[10px] text-[var(--text-muted)]">
                      {w.trades}t
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* R-Multiple Distribution */}
            <div className="tb-glass lg:col-span-6 rounded-2xl p-5 space-y-4">
              <div>
                <h2 className="text-base font-semibold text-[var(--text-primary)]">
                  R-Multiple Distribution
                </h2>
                <p className="text-xs text-[var(--text-muted)]">
                  Histogram of trade outcomes by risk multiple — right-skew indicates asymmetric edge.
                </p>
              </div>

              <div className="h-[260px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={analysis.rDistribution}
                    margin={{ top: 8, right: 8, left: -12, bottom: 0 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" />
                    <XAxis
                      dataKey="label"
                      stroke="var(--chart-axis)"
                      tick={{ fontSize: 10 }}
                      tickLine={false}
                      axisLine={false}
                    />
                    <YAxis
                      allowDecimals={false}
                      stroke="var(--chart-axis)"
                      tick={{ fontSize: 11 }}
                      tickLine={false}
                      axisLine={false}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: 'var(--bg-card-solid)',
                        border: '1px solid var(--border-strong)',
                        borderRadius: '12px',
                        color: 'var(--text-primary)',
                        fontSize: '12px',
                      }}
                      formatter={(val: unknown) => [`${val} trades`, 'Count']}
                    />
                    <Bar dataKey="count" radius={[6, 6, 0, 0]}>
                      {analysis.rDistribution.map((b) => (
                        <Cell
                          key={b.label}
                          fill={b.isZero ? '#94a3b8' : b.isPositive ? '#10b981' : '#f43f5e'}
                        />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </section>

          {/* Row: Instrument Performance + Psychology & Discipline Audit */}
          <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Symbol Performance Leaderboard */}
            <div className="tb-glass lg:col-span-7 rounded-2xl p-5 space-y-4">
              <div>
                <h2 className="text-base font-semibold text-[var(--text-primary)]">
                  Instrument Performance
                </h2>
                <p className="text-xs text-[var(--text-muted)]">
                  Ranked by Net P&amp;L across every symbol in your filtered sample.
                </p>
              </div>

              <div className="space-y-2.5">
                {analysis.symbols.map((sym) => {
                  const barPct = Math.max(6, (Math.abs(sym.netPnl) / maxSymbolAbsPnl) * 100);
                  return (
                    <div
                      key={sym.symbol}
                      className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-input)] p-3.5 space-y-2"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5">
                          <span className="font-mono-num text-sm font-bold text-[var(--text-primary)]">
                            {sym.symbol}
                          </span>
                          <span className="text-xs text-[var(--text-muted)]">
                            {sym.trades}t · {sym.wins}W/{sym.losses}L · {sym.winRate.toFixed(0)}% WR
                          </span>
                        </div>
                        <div className="flex items-center gap-3">
                          <span className="font-mono-num text-xs text-[var(--accent-text)]">
                            {formatR(sym.avgR)}
                          </span>
                          <span
                            className="font-mono-num text-sm font-bold"
                            style={{
                              color: sym.netPnl >= 0 ? 'var(--positive)' : 'var(--negative)',
                            }}
                          >
                            {formatMoney(sym.netPnl, settings.currency, settings.privacyMode, {
                              signed: true,
                            })}
                          </span>
                        </div>
                      </div>

                      <div className="h-1.5 w-full rounded-full bg-[var(--bg-elevated)] overflow-hidden">
                        <div
                          className="h-full rounded-full"
                          style={{
                            width: `${barPct}%`,
                            backgroundColor: sym.netPnl >= 0 ? '#10b981' : '#f43f5e',
                          }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Psychology & Rule Compliance Audit */}
            <div className="tb-glass lg:col-span-5 rounded-2xl p-5 flex flex-col justify-between space-y-4">
              <div className="space-y-3">
                <div className="flex items-center gap-2">
                  <Brain className="w-4 h-4 text-[var(--accent-text)]" />
                  <div>
                    <h2 className="text-base font-semibold text-[var(--text-primary)]">
                      Psychology &amp; Mental State
                    </h2>
                    <p className="text-xs text-[var(--text-muted)]">
                      How emotional state impacts your bottom line.
                    </p>
                  </div>
                </div>

                <div className="space-y-2">
                  {analysis.mentalStates.map((ms) => (
                    <div
                      key={ms.state}
                      className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3.5 py-2.5"
                    >
                      <div>
                        <span className="text-xs font-semibold text-[var(--text-primary)]">
                          {ms.state}
                        </span>
                        <span className="block text-[11px] text-[var(--text-muted)]">
                          {ms.trades} trades · {ms.trades > 0 ? `${ms.winRate.toFixed(0)}% WR` : '—'}
                        </span>
                      </div>
                      <div className="text-right">
                        <span
                          className="font-mono-num text-xs font-bold block"
                          style={{
                            color:
                              ms.trades === 0
                                ? 'var(--text-muted)'
                                : ms.netPnl >= 0
                                ? 'var(--positive)'
                                : 'var(--negative)',
                          }}
                        >
                          {ms.trades > 0
                            ? formatMoney(ms.netPnl, settings.currency, settings.privacyMode, {
                                signed: true,
                              })
                            : '—'}
                        </span>
                        <span className="font-mono-num text-[10px] text-[var(--text-muted)]">
                          {ms.trades > 0 ? formatR(ms.avgR) : '0.00R'}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Rule Followed vs Rule Broken */}
              <div className="grid grid-cols-2 gap-2.5 pt-2 border-t border-[var(--border-subtle)]">
                <div className="rounded-xl bg-[var(--positive-soft)] p-3">
                  <div
                    className="flex items-center gap-1.5 text-[11px] font-semibold"
                    style={{ color: 'var(--positive)' }}
                  >
                    <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                    Followed ({summary.followedCount})
                  </div>
                  <p
                    className="mt-1 font-mono-num text-sm font-bold"
                    style={{ color: 'var(--positive)' }}
                  >
                    {formatMoney(summary.followedPnl, settings.currency, settings.privacyMode, {
                      signed: true,
                    })}
                  </p>
                  <p className="text-[10px] text-[var(--text-muted)]">
                    {summary.followedWinRate.toFixed(0)}% Win Rate
                  </p>
                </div>

                <div className="rounded-xl bg-[var(--negative-soft)] p-3">
                  <div
                    className="flex items-center gap-1.5 text-[11px] font-semibold"
                    style={{ color: 'var(--negative)' }}
                  >
                    <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                    Broken ({summary.brokenCount})
                  </div>
                  <p
                    className="mt-1 font-mono-num text-sm font-bold"
                    style={{ color: 'var(--negative)' }}
                  >
                    {formatMoney(summary.brokenPnl, settings.currency, settings.privacyMode, {
                      signed: true,
                    })}
                  </p>
                  <p className="text-[10px] text-[var(--text-muted)]">
                    {summary.brokenWinRate.toFixed(0)}% Win Rate
                  </p>
                </div>
              </div>
            </div>
          </section>

          {/* Monthly Performance Breakdown Table */}
          {analysis.monthly.length > 0 && (
            <section className="tb-glass rounded-2xl p-5 sm:p-6 space-y-4">
              <div>
                <h2 className="text-base font-semibold text-[var(--text-primary)]">
                  Monthly Performance Breakdown
                </h2>
                <p className="text-xs text-[var(--text-muted)]">
                  Month-over-month consistency, total R gained, and discipline score.
                </p>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse min-w-[600px]">
                  <thead>
                    <tr className="border-b border-[var(--border-subtle)] text-[11px] uppercase tracking-wider text-[var(--text-muted)]">
                      <th className="py-2.5 pr-4 font-semibold">Month</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Trades</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Win Rate</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Total R</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Compliance</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Best Trade</th>
                      <th className="py-2.5 pl-3 font-semibold text-right">Net P&amp;L</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-subtle)] text-xs">
                    {analysis.monthly.map((m) => (
                      <tr key={m.monthKey} className="hover:bg-[var(--bg-hover)] transition-colors">
                        <td className="py-3 pr-4 font-semibold text-[var(--text-primary)]">
                          {m.label}
                        </td>
                        <td className="py-3 px-3 text-right font-mono-num text-[var(--text-secondary)]">
                          {m.trades} ({m.wins}W/{m.losses}L)
                        </td>
                        <td className="py-3 px-3 text-right font-mono-num font-semibold text-[var(--text-primary)]">
                          {m.winRate.toFixed(1)}%
                        </td>
                        <td
                          className="py-3 px-3 text-right font-mono-num font-semibold"
                          style={{ color: m.totalR >= 0 ? 'var(--positive)' : 'var(--negative)' }}
                        >
                          {formatR(m.totalR)}
                        </td>
                        <td className="py-3 px-3 text-right font-mono-num text-[var(--accent-text)]">
                          {m.compliancePct.toFixed(0)}%
                        </td>
                        <td
                          className="py-3 px-3 text-right font-mono-num"
                          style={{ color: 'var(--positive)' }}
                        >
                          {formatMoney(m.bestPnl, settings.currency, settings.privacyMode, {
                            signed: true,
                          })}
                        </td>
                        <td
                          className="py-3 pl-3 text-right font-mono-num font-bold"
                          style={{ color: m.netPnl >= 0 ? 'var(--positive)' : 'var(--negative)' }}
                        >
                          {formatMoney(m.netPnl, settings.currency, settings.privacyMode, {
                            signed: true,
                          })}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
};
