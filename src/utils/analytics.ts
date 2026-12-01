import {
  MENTAL_STATES,
  MentalState,
  PLAYBOOK_SETUPS,
  PlaybookSetup,
  Trade,
  TradeSide,
} from '../types';

export interface AnalysisSummary {
  totalTrades: number;
  wins: number;
  losses: number;
  breakeven: number;
  winRate: number;
  netPnl: number;
  grossProfit: number;
  grossLoss: number;
  profitFactor: number;
  avgWin: number;
  avgLoss: number;
  payoffRatio: number;
  expectancyUsd: number;
  totalR: number;
  avgR: number;
  maxDrawdownUsd: number;
  maxDrawdownR: number;
  bestTrade: Trade | null;
  worstTrade: Trade | null;
  bestWinStreak: number;
  worstLossStreak: number;
  currentStreak: number; // positive = win streak, negative = loss streak
  compliancePct: number;
  followedCount: number;
  followedPnl: number;
  followedWinRate: number;
  brokenCount: number;
  brokenPnl: number;
  brokenWinRate: number;
}

export interface EquitySeriesPoint {
  index: number;
  date: string;
  label: string;
  symbol: string;
  pnl: number;
  cumPnl: number;
  cumR: number;
  drawdownUsd: number;
}

export interface SideBreakdown {
  side: TradeSide;
  trades: number;
  wins: number;
  losses: number;
  winRate: number;
  netPnl: number;
  avgR: number;
  profitFactor: number;
}

export interface SetupPerformance {
  setup: PlaybookSetup;
  trades: number;
  wins: number;
  losses: number;
  winRate: number;
  netPnl: number;
  avgR: number;
  expectancyUsd: number;
  compliancePct: number;
}

export interface SymbolPerformance {
  symbol: string;
  trades: number;
  wins: number;
  losses: number;
  winRate: number;
  netPnl: number;
  avgR: number;
  profitFactor: number;
}

export interface MentalStatePerformance {
  state: MentalState;
  trades: number;
  wins: number;
  winRate: number;
  netPnl: number;
  avgR: number;
}

export interface WeekdayPerformance {
  dayIndex: number;
  day: string;
  trades: number;
  wins: number;
  winRate: number;
  netPnl: number;
  avgR: number;
}

export interface RDistributionBucket {
  label: string;
  count: number;
  isPositive: boolean;
  isZero: boolean;
}

export interface MonthlyPerformance {
  monthKey: string; // YYYY-MM
  label: string;
  trades: number;
  wins: number;
  losses: number;
  winRate: number;
  totalR: number;
  compliancePct: number;
  bestPnl: number;
  netPnl: number;
}

const WEEKDAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function sortTradesChronologically(trades: Trade[]): Trade[] {
  return [...trades].sort(
    (a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt)
  );
}

export function computeFullAnalysis(rawTrades: Trade[]) {
  const closed = sortTradesChronologically(rawTrades.filter((t) => t.status !== 'open'));

  let wins = 0;
  let losses = 0;
  let breakeven = 0;
  let grossProfit = 0;
  let grossLoss = 0;
  let totalR = 0;
  let bestTrade: Trade | null = null;
  let worstTrade: Trade | null = null;

  let bestWinStreak = 0;
  let worstLossStreak = 0;
  let curWinStreak = 0;
  let curLossStreak = 0;
  let currentStreak = 0;

  let cumPnl = 0;
  let peakPnl = 0;
  let maxDrawdownUsd = 0;

  let cumR = 0;
  let peakR = 0;
  let maxDrawdownR = 0;

  let followedCount = 0;
  let followedWins = 0;
  let followedPnl = 0;
  let brokenCount = 0;
  let brokenWins = 0;
  let brokenPnl = 0;

  const equitySeries: EquitySeriesPoint[] = [];

  closed.forEach((t, idx) => {
    totalR += t.rMultiple;

    if (t.netPnl > 0) {
      wins++;
      grossProfit += t.netPnl;
      curWinStreak++;
      curLossStreak = 0;
      if (curWinStreak > bestWinStreak) bestWinStreak = curWinStreak;
      currentStreak = curWinStreak;
    } else if (t.netPnl < 0) {
      losses++;
      grossLoss += Math.abs(t.netPnl);
      curLossStreak++;
      curWinStreak = 0;
      if (curLossStreak > worstLossStreak) worstLossStreak = curLossStreak;
      currentStreak = -curLossStreak;
    } else {
      breakeven++;
    }

    if (!bestTrade || t.netPnl > bestTrade.netPnl) bestTrade = t;
    if (!worstTrade || t.netPnl < worstTrade.netPnl) worstTrade = t;

    cumPnl += t.netPnl;
    if (cumPnl > peakPnl) peakPnl = cumPnl;
    const ddUsd = peakPnl - cumPnl;
    if (ddUsd > maxDrawdownUsd) maxDrawdownUsd = ddUsd;

    cumR += t.rMultiple;
    if (cumR > peakR) peakR = cumR;
    const ddR = peakR - cumR;
    if (ddR > maxDrawdownR) maxDrawdownR = ddR;

    if (t.ruleFollowed) {
      followedCount++;
      followedPnl += t.netPnl;
      if (t.netPnl > 0) followedWins++;
    } else {
      brokenCount++;
      brokenPnl += t.netPnl;
      if (t.netPnl > 0) brokenWins++;
    }

    const [, m, d] = t.date.split('-');
    equitySeries.push({
      index: idx + 1,
      date: t.date,
      label: `${d}/${m}`,
      symbol: t.symbol,
      pnl: Math.round(t.netPnl * 100) / 100,
      cumPnl: Math.round(cumPnl * 100) / 100,
      cumR: Math.round(cumR * 100) / 100,
      drawdownUsd: -Math.round(ddUsd * 100) / 100,
    });
  });

  const totalTrades = closed.length;
  const decided = wins + losses;
  const winRate = decided > 0 ? (wins / decided) * 100 : 0;
  const netPnl = grossProfit - grossLoss;
  const profitFactor = grossLoss > 0 ? grossProfit / grossLoss : grossProfit > 0 ? 9.99 : 0;
  const avgWin = wins > 0 ? grossProfit / wins : 0;
  const avgLoss = losses > 0 ? grossLoss / losses : 0;
  const payoffRatio = avgLoss > 0 ? avgWin / avgLoss : avgWin > 0 ? 9.99 : 0;
  const expectancyUsd = totalTrades > 0 ? netPnl / totalTrades : 0;
  const avgR = totalTrades > 0 ? totalR / totalTrades : 0;

  const summary: AnalysisSummary = {
    totalTrades,
    wins,
    losses,
    breakeven,
    winRate,
    netPnl,
    grossProfit,
    grossLoss,
    profitFactor,
    avgWin,
    avgLoss,
    payoffRatio,
    expectancyUsd,
    totalR,
    avgR,
    maxDrawdownUsd,
    maxDrawdownR,
    bestTrade,
    worstTrade,
    bestWinStreak,
    worstLossStreak,
    currentStreak,
    compliancePct: totalTrades > 0 ? (followedCount / totalTrades) * 100 : 0,
    followedCount,
    followedPnl,
    followedWinRate: followedCount > 0 ? (followedWins / followedCount) * 100 : 0,
    brokenCount,
    brokenPnl,
    brokenWinRate: brokenCount > 0 ? (brokenWins / brokenCount) * 100 : 0,
  };

  // Long vs Short Breakdown
  const sides: SideBreakdown[] = (['Long', 'Short'] as TradeSide[]).map((side) => {
    const list = closed.filter((t) => t.side === side);
    let sw = 0;
    let sl = 0;
    let gp = 0;
    let gl = 0;
    let sr = 0;
    for (const t of list) {
      sr += t.rMultiple;
      if (t.netPnl > 0) {
        sw++;
        gp += t.netPnl;
      } else if (t.netPnl < 0) {
        sl++;
        gl += Math.abs(t.netPnl);
      }
    }
    const dec = sw + sl;
    return {
      side,
      trades: list.length,
      wins: sw,
      losses: sl,
      winRate: dec > 0 ? (sw / dec) * 100 : 0,
      netPnl: gp - gl,
      avgR: list.length > 0 ? sr / list.length : 0,
      profitFactor: gl > 0 ? gp / gl : gp > 0 ? 9.99 : 0,
    };
  });

  // Playbook Setup Breakdown
  const setups: SetupPerformance[] = PLAYBOOK_SETUPS.map((setup) => {
    const list = closed.filter((t) => t.setup === setup);
    const sw = list.filter((t) => t.netPnl > 0).length;
    const sl = list.filter((t) => t.netPnl < 0).length;
    const dec = sw + sl;
    const pnl = list.reduce((s, t) => s + t.netPnl, 0);
    const sr = list.reduce((s, t) => s + t.rMultiple, 0);
    const followed = list.filter((t) => t.ruleFollowed).length;
    return {
      setup,
      trades: list.length,
      wins: sw,
      losses: sl,
      winRate: dec > 0 ? (sw / dec) * 100 : 0,
      netPnl: pnl,
      avgR: list.length > 0 ? sr / list.length : 0,
      expectancyUsd: list.length > 0 ? pnl / list.length : 0,
      compliancePct: list.length > 0 ? (followed / list.length) * 100 : 0,
    };
  });

  // Symbol Performance Leaderboard
  const symbolMap = new Map<string, Trade[]>();
  for (const t of closed) {
    const sym = t.symbol.trim().toUpperCase() || 'OTHER';
    const arr = symbolMap.get(sym) ?? [];
    arr.push(t);
    symbolMap.set(sym, arr);
  }
  const symbols: SymbolPerformance[] = Array.from(symbolMap.entries())
    .map(([symbol, list]) => {
      let sw = 0;
      let sl = 0;
      let gp = 0;
      let gl = 0;
      let sr = 0;
      for (const t of list) {
        sr += t.rMultiple;
        if (t.netPnl > 0) {
          sw++;
          gp += t.netPnl;
        } else if (t.netPnl < 0) {
          sl++;
          gl += Math.abs(t.netPnl);
        }
      }
      const dec = sw + sl;
      return {
        symbol,
        trades: list.length,
        wins: sw,
        losses: sl,
        winRate: dec > 0 ? (sw / dec) * 100 : 0,
        netPnl: gp - gl,
        avgR: list.length > 0 ? sr / list.length : 0,
        profitFactor: gl > 0 ? gp / gl : gp > 0 ? 9.99 : 0,
      };
    })
    .sort((a, b) => b.netPnl - a.netPnl);

  // Mental State Breakdown
  const mentalStates: MentalStatePerformance[] = MENTAL_STATES.map((state) => {
    const list = closed.filter((t) => t.mentalState === state);
    const sw = list.filter((t) => t.netPnl > 0).length;
    const dec = list.filter((t) => t.netPnl !== 0).length;
    const pnl = list.reduce((s, t) => s + t.netPnl, 0);
    const sr = list.reduce((s, t) => s + t.rMultiple, 0);
    return {
      state,
      trades: list.length,
      wins: sw,
      winRate: dec > 0 ? (sw / dec) * 100 : 0,
      netPnl: pnl,
      avgR: list.length > 0 ? sr / list.length : 0,
    };
  });

  // Day-of-Week Breakdown (Mon..Fri always shown, Sat/Sun shown if traded)
  const dayBuckets = new Map<number, Trade[]>();
  for (const t of closed) {
    const [y, m, d] = t.date.split('-').map(Number);
    if (!y || !m || !d) continue;
    const dayIdx = new Date(y, m - 1, d).getDay();
    const arr = dayBuckets.get(dayIdx) ?? [];
    arr.push(t);
    dayBuckets.set(dayIdx, arr);
  }
  const dayOrder = [1, 2, 3, 4, 5];
  if (dayBuckets.has(6)) dayOrder.push(6);
  if (dayBuckets.has(0)) dayOrder.push(0);

  const weekdays: WeekdayPerformance[] = dayOrder.map((dayIndex) => {
    const list = dayBuckets.get(dayIndex) ?? [];
    const sw = list.filter((t) => t.netPnl > 0).length;
    const dec = list.filter((t) => t.netPnl !== 0).length;
    const pnl = list.reduce((s, t) => s + t.netPnl, 0);
    const sr = list.reduce((s, t) => s + t.rMultiple, 0);
    return {
      dayIndex,
      day: WEEKDAY_LABELS[dayIndex],
      trades: list.length,
      wins: sw,
      winRate: dec > 0 ? (sw / dec) * 100 : 0,
      netPnl: Math.round(pnl * 100) / 100,
      avgR: list.length > 0 ? sr / list.length : 0,
    };
  });

  // R-Multiple Distribution Histogram
  const rDefs: { label: string; test: (r: number) => boolean; isPositive: boolean; isZero: boolean }[] = [
    { label: '≤ -2R', test: (r) => r <= -2, isPositive: false, isZero: false },
    { label: '-2 to -1R', test: (r) => r > -2 && r <= -1, isPositive: false, isZero: false },
    { label: '-1 to 0R', test: (r) => r > -1 && r < 0, isPositive: false, isZero: false },
    { label: '0R (BE)', test: (r) => r === 0, isPositive: false, isZero: true },
    { label: '0 to +1R', test: (r) => r > 0 && r <= 1, isPositive: true, isZero: false },
    { label: '+1 to +2R', test: (r) => r > 1 && r <= 2, isPositive: true, isZero: false },
    { label: '+2 to +3R', test: (r) => r > 2 && r <= 3, isPositive: true, isZero: false },
    { label: '+3R+', test: (r) => r > 3, isPositive: true, isZero: false },
  ];
  const rDistribution: RDistributionBucket[] = rDefs.map((b) => ({
    label: b.label,
    count: closed.filter((t) => b.test(t.rMultiple)).length,
    isPositive: b.isPositive,
    isZero: b.isZero,
  }));

  // Monthly Breakdown (newest first)
  const monthMap = new Map<string, Trade[]>();
  for (const t of closed) {
    const key = t.date.slice(0, 7);
    if (key.length !== 7) continue;
    const arr = monthMap.get(key) ?? [];
    arr.push(t);
    monthMap.set(key, arr);
  }
  const monthly: MonthlyPerformance[] = Array.from(monthMap.entries())
    .sort((a, b) => b[0].localeCompare(a[0]))
    .map(([monthKey, list]) => {
      const [yStr, mStr] = monthKey.split('-');
      const mIdx = Math.max(0, Math.min(11, Number(mStr) - 1));
      const sw = list.filter((t) => t.netPnl > 0).length;
      const sl = list.filter((t) => t.netPnl < 0).length;
      const dec = sw + sl;
      const pnl = list.reduce((s, t) => s + t.netPnl, 0);
      const tr = list.reduce((s, t) => s + t.rMultiple, 0);
      const followed = list.filter((t) => t.ruleFollowed).length;
      const bestPnl = list.reduce((max, t) => (t.netPnl > max ? t.netPnl : max), list[0]?.netPnl ?? 0);
      return {
        monthKey,
        label: `${MONTH_SHORT[mIdx]} ${yStr}`,
        trades: list.length,
        wins: sw,
        losses: sl,
        winRate: dec > 0 ? (sw / dec) * 100 : 0,
        totalR: tr,
        compliancePct: list.length > 0 ? (followed / list.length) * 100 : 0,
        bestPnl,
        netPnl: pnl,
      };
    });

  return {
    summary,
    equitySeries,
    sides,
    setups,
    symbols,
    mentalStates,
    weekdays,
    rDistribution,
    monthly,
  };
}
