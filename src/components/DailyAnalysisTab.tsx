import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  ExternalLink,
  ImagePlus,
  Link2,
  Maximize2,
  Minus,
  Pencil,
  Plus,
  RotateCcw,
  Trash2,
  Upload,
  X,
  ZoomIn,
} from 'lucide-react';
import {
  DAILY_ACCURACY_STATUSES,
  DailyAccuracyStatus,
  DailyAnalysisEntry,
  DailyBias,
} from '../types';
import { compressImageFile, deleteImage, getImage, saveImage } from '../db/storage';
import { getTodayISO } from '../utils/format';

interface DailyAnalysisTabProps {
  entries: DailyAnalysisEntry[];
  onSaveEntry: (entry: DailyAnalysisEntry) => void;
  onDeleteEntry: (date: string) => void;
}

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const SHORT_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const BIAS_OPTIONS: DailyBias[] = ['Bullish', 'Bearish', 'Range / Neutral'];
const SYMBOL_CHIPS = ['XAUUSD', 'NAS100', 'EURUSD', 'GBPUSD', 'US30', 'NQ'];

/**
 * Safely validates http(s) URLs and converts standard TradingView snapshot links
 * (https://www.tradingview.com/x/<ID>/) into direct S3 preview image URLs.
 */
function sanitizeHttpUrl(raw?: string): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

function resolveSnapshotPreviewUrl(raw?: string): { previewUrl: string | null; linkUrl: string | null } {
  const safe = sanitizeHttpUrl(raw);
  if (!safe) return { previewUrl: null, linkUrl: null };
  const tvMatch = safe.match(/tradingview\.com\/x\/([A-Za-z0-9]+)\/?/i);
  if (tvMatch?.[1]) {
    const id = tvMatch[1];
    return {
      previewUrl: `https://s3.tradingview.com/snapshots/${id[0].toLowerCase()}/${id}.png`,
      linkUrl: safe,
    };
  }
  return { previewUrl: safe, linkUrl: safe };
}

function getAccuracyTone(status: DailyAccuracyStatus): { color: string; bg: string } {
  switch (status) {
    case 'Forecast Played Out':
      return { color: 'var(--positive)', bg: 'var(--positive-soft)' };
    case 'Partial Delivery':
      return { color: 'var(--warning)', bg: 'var(--warning-soft)' };
    case 'Bias Invalidated':
      return { color: 'var(--negative)', bg: 'var(--negative-soft)' };
    default:
      return { color: 'var(--accent-text)', bg: 'var(--accent-soft)' };
  }
}

function getBiasTone(bias?: DailyBias): { color: string; bg: string } {
  if (bias === 'Bullish') return { color: 'var(--positive)', bg: 'var(--positive-soft)' };
  if (bias === 'Bearish') return { color: 'var(--negative)', bg: 'var(--negative-soft)' };
  return { color: 'var(--text-secondary)', bg: 'var(--bg-elevated)' };
}

function formatFullDateLabel(isoDate: string): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  if (!y || !m || !d) return isoDate;
  const dt = new Date(y, m - 1, d);
  return `${WEEKDAYS[dt.getDay()]}, ${SHORT_MONTHS[m - 1]} ${String(d).padStart(2, '0')}, ${y}`;
}

export const DailyAnalysisTab: React.FC<DailyAnalysisTabProps> = ({
  entries,
  onSaveEntry,
  onDeleteEntry,
}) => {
  const todayIso = getTodayISO();
  const [todayY, todayM] = todayIso.split('-').map(Number);

  const [viewYear, setViewYear] = useState<number>(todayY);
  const [viewMonth, setViewMonth] = useState<number>(todayM - 1); // 0..11
  const [selectedDate, setSelectedDate] = useState<string>(todayIso);

  // Local image cache loaded from IndexedDB for current month's thumbnails & comparison panels
  const [imageCache, setImageCache] = useState<Record<string, string>>({});
  const [failedUrls, setFailedUrls] = useState<Record<string, boolean>>({});

  // Horizontal scroller refs
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const dayCardRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  // Uploader Modal state
  const [uploaderOpen, setUploaderOpen] = useState(false);
  const [modalDate, setModalDate] = useState<string>(todayIso);
  const [modalSymbol, setModalSymbol] = useState<string>('XAUUSD');
  const [modalBias, setModalBias] = useState<DailyBias>('Bullish');
  const [modalForecastDataUrl, setModalForecastDataUrl] = useState<string | null>(null);
  const [modalForecastChartId, setModalForecastChartId] = useState<string | undefined>(undefined);
  const [modalForecastUrl, setModalForecastUrl] = useState<string>('');
  const [modalForecastNarrative, setModalForecastNarrative] = useState<string>('');
  const [modalActualDataUrl, setModalActualDataUrl] = useState<string | null>(null);
  const [modalActualChartId, setModalActualChartId] = useState<string | undefined>(undefined);
  const [modalActualUrl, setModalActualUrl] = useState<string>('');
  const [modalAccuracyStatus, setModalAccuracyStatus] =
    useState<DailyAccuracyStatus>('Pending EOD Review');
  const [modalActualLessons, setModalActualLessons] = useState<string>('');
  const [modalBusy, setModalBusy] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);

  const forecastFileRef = useRef<HTMLInputElement | null>(null);
  const actualFileRef = useRef<HTMLInputElement | null>(null);

  // Delete inline confirmation
  const [confirmDeleteDate, setConfirmDeleteDate] = useState<string | null>(null);

  // Fullscreen Lightbox Zoom Modal state
  const [lightboxSide, setLightboxSide] = useState<'forecast' | 'actual' | null>(null);
  const [zoomScale, setZoomScale] = useState<number>(1);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const dragStateRef = useRef<{ active: boolean; startX: number; startY: number; origX: number; origY: number }>({
    active: false,
    startX: 0,
    startY: 0,
    origX: 0,
    origY: 0,
  });

  // Map date -> DailyAnalysisEntry
  const entryMap = useMemo(() => {
    const map = new Map<string, DailyAnalysisEntry>();
    entries.forEach((e) => map.set(e.date, e));
    return map;
  }, [entries]);

  // All calendar days for the active month
  const monthPrefix = `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}`;
  const monthDays = useMemo(() => {
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    return Array.from({ length: daysInMonth }, (_, i) => {
      const dayNum = i + 1;
      const iso = `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}-${String(dayNum).padStart(
        2,
        '0'
      )}`;
      const dt = new Date(viewYear, viewMonth, dayNum);
      return {
        iso,
        dayNum,
        dayPadded: String(dayNum).padStart(2, '0'),
        weekday: WEEKDAYS[dt.getDay()],
        shortLabel: `${SHORT_MONTHS[viewMonth]} ${String(dayNum).padStart(2, '0')}`,
        isToday: iso === todayIso,
        isWeekend: dt.getDay() === 0 || dt.getDay() === 6,
      };
    });
  }, [viewYear, viewMonth, todayIso]);

  // Count how many days in active month have Forecast or Actual chart/notes mapped
  const monthStats = useMemo(() => {
    let mappedDays = 0;
    let forecastCount = 0;
    let actualCount = 0;
    let playedOutCount = 0;

    monthDays.forEach((d) => {
      const entry = entryMap.get(d.iso);
      if (!entry) return;
      const hasForecast = Boolean(
        entry.forecastChartId || entry.forecastChartUrl?.trim() || entry.forecastNarrative.trim()
      );
      const hasActual = Boolean(
        entry.actualChartId || entry.actualChartUrl?.trim() || entry.actualLessons.trim()
      );
      if (hasForecast || hasActual) mappedDays += 1;
      if (hasForecast) forecastCount += 1;
      if (hasActual) actualCount += 1;
      if (entry.accuracyStatus === 'Forecast Played Out') playedOutCount += 1;
    });

    return { mappedDays, forecastCount, actualCount, playedOutCount };
  }, [monthDays, entryMap]);

  // Load IndexedDB chart thumbnails for entries in the visible month + selectedDate
  useEffect(() => {
    let active = true;
    const idsToLoad = new Set<string>();
    entries.forEach((e) => {
      if (e.date.startsWith(monthPrefix) || e.date === selectedDate) {
        if (e.forecastChartId) idsToLoad.add(e.forecastChartId);
        if (e.actualChartId) idsToLoad.add(e.actualChartId);
      }
    });

    if (idsToLoad.size === 0) return;

    (async () => {
      const loaded: Record<string, string> = {};
      await Promise.all(
        Array.from(idsToLoad).map(async (id) => {
          const dataUrl = await getImage(id);
          if (dataUrl) loaded[id] = dataUrl;
        })
      );
      if (active && Object.keys(loaded).length > 0) {
        setImageCache((prev) => ({ ...prev, ...loaded }));
      }
    })();

    return () => {
      active = false;
    };
  }, [entries, monthPrefix, selectedDate]);

  // Smoothly scroll selected day card into view inside the horizontal timeline
  useEffect(() => {
    const el = dayCardRefs.current[selectedDate];
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
    }
  }, [selectedDate, viewYear, viewMonth]);

  // Escape key closes Lightbox or Uploader modal
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (lightboxSide) {
          setLightboxSide(null);
          setZoomScale(1);
          setPan({ x: 0, y: 0 });
        } else if (uploaderOpen) {
          setUploaderOpen(false);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [lightboxSide, uploaderOpen]);

  const shiftMonth = (delta: number) => {
    const next = new Date(viewYear, viewMonth + delta, 1);
    const nextY = next.getFullYear();
    const nextM = next.getMonth();
    setViewYear(nextY);
    setViewMonth(nextM);
    const nextPrefix = `${nextY}-${String(nextM + 1).padStart(2, '0')}`;
    if (todayIso.startsWith(nextPrefix)) {
      setSelectedDate(todayIso);
    } else {
      // Pick first mapped day in that month if available, else the 1st
      const firstMapped = entries
        .filter((e) => e.date.startsWith(nextPrefix))
        .sort((a, b) => a.date.localeCompare(b.date))[0];
      setSelectedDate(firstMapped ? firstMapped.date : `${nextPrefix}-01`);
    }
  };

  const jumpToToday = () => {
    setViewYear(todayY);
    setViewMonth(todayM - 1);
    setSelectedDate(todayIso);
  };

  const scrollTimeline = (direction: -1 | 1) => {
    if (!scrollerRef.current) return;
    scrollerRef.current.scrollBy({ left: direction * 340, behavior: 'smooth' });
  };

  const resolveEntryChart = (
    chartId?: string,
    chartUrl?: string
  ): { src: string | null; externalLink: string | null; isLocal: boolean } => {
    if (chartId && imageCache[chartId]) {
      return { src: imageCache[chartId], externalLink: null, isLocal: true };
    }
    const resolved = resolveSnapshotPreviewUrl(chartUrl);
    if (resolved.previewUrl) {
      return { src: resolved.previewUrl, externalLink: resolved.linkUrl, isLocal: false };
    }
    return { src: null, externalLink: resolved.linkUrl, isLocal: false };
  };

  const selectedEntry = entryMap.get(selectedDate) ?? null;
  const selectedForecastMedia = resolveEntryChart(
    selectedEntry?.forecastChartId,
    selectedEntry?.forecastChartUrl
  );
  const selectedActualMedia = resolveEntryChart(
    selectedEntry?.actualChartId,
    selectedEntry?.actualChartUrl
  );

  // Open Dual-Chart Uploader pre-populated with selected date (or any date)
  const openUploaderForDate = async (targetDate: string) => {
    setModalError(null);
    setModalDate(targetDate);
    const existing = entryMap.get(targetDate);
    if (existing) {
      setModalSymbol(existing.symbol || 'XAUUSD');
      setModalBias(existing.bias || 'Bullish');
      setModalForecastChartId(existing.forecastChartId);
      setModalForecastUrl(existing.forecastChartUrl || '');
      setModalForecastNarrative(existing.forecastNarrative || '');
      setModalActualChartId(existing.actualChartId);
      setModalActualUrl(existing.actualChartUrl || '');
      setModalAccuracyStatus(existing.accuracyStatus || 'Pending EOD Review');
      setModalActualLessons(existing.actualLessons || '');

      const [fImg, aImg] = await Promise.all([
        existing.forecastChartId ? getImage(existing.forecastChartId) : Promise.resolve(null),
        existing.actualChartId ? getImage(existing.actualChartId) : Promise.resolve(null),
      ]);
      setModalForecastDataUrl(fImg);
      setModalActualDataUrl(aImg);
    } else {
      setModalSymbol('XAUUSD');
      setModalBias('Bullish');
      setModalForecastChartId(undefined);
      setModalForecastDataUrl(null);
      setModalForecastUrl('');
      setModalForecastNarrative('');
      setModalActualChartId(undefined);
      setModalActualDataUrl(null);
      setModalActualUrl('');
      setModalAccuracyStatus('Pending EOD Review');
      setModalActualLessons('');
    }
    setUploaderOpen(true);
  };

  // Switch date inside uploader modal while loading existing day if present
  const handleModalDateChange = async (nextDate: string) => {
    setModalDate(nextDate);
    const existing = entryMap.get(nextDate);
    if (existing) {
      setModalSymbol(existing.symbol || 'XAUUSD');
      setModalBias(existing.bias || 'Bullish');
      setModalForecastChartId(existing.forecastChartId);
      setModalForecastUrl(existing.forecastChartUrl || '');
      setModalForecastNarrative(existing.forecastNarrative || '');
      setModalActualChartId(existing.actualChartId);
      setModalActualUrl(existing.actualChartUrl || '');
      setModalAccuracyStatus(existing.accuracyStatus || 'Pending EOD Review');
      setModalActualLessons(existing.actualLessons || '');
      const [fImg, aImg] = await Promise.all([
        existing.forecastChartId ? getImage(existing.forecastChartId) : Promise.resolve(null),
        existing.actualChartId ? getImage(existing.actualChartId) : Promise.resolve(null),
      ]);
      setModalForecastDataUrl(fImg);
      setModalActualDataUrl(aImg);
    }
  };

  const handleCompressUpload = async (
    file: File,
    side: 'forecast' | 'actual'
  ) => {
    setModalBusy(true);
    setModalError(null);
    try {
      const compressed = await compressImageFile(file, 1600, 0.82);
      if (side === 'forecast') {
        setModalForecastDataUrl(compressed);
      } else {
        setModalActualDataUrl(compressed);
      }
    } catch {
      setModalError('Could not process that image. Please try a PNG, JPG, or WebP screenshot.');
    } finally {
      setModalBusy(false);
    }
  };

  const handleSaveModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!modalDate) return;

    const cleanForecastUrl = modalForecastUrl.trim();
    const cleanActualUrl = modalActualUrl.trim();

    if (cleanForecastUrl && !sanitizeHttpUrl(cleanForecastUrl)) {
      setModalError('Starting Forecast URL must start with https:// or http://.');
      return;
    }
    if (cleanActualUrl && !sanitizeHttpUrl(cleanActualUrl)) {
      setModalError('Ending Actual URL must start with https:// or http://.');
      return;
    }

    setModalBusy(true);
    setModalError(null);

    try {
      const existing = entryMap.get(modalDate);
      let nextForecastId: string | undefined = modalForecastChartId;
      let nextActualId: string | undefined = modalActualChartId;

      const cacheUpdates: Record<string, string> = {};

      if (modalForecastDataUrl) {
        const isExistingDemo =
          nextForecastId === 'img_demo_before_1' || nextForecastId === 'img_demo_after_1';
        if (!nextForecastId || isExistingDemo) {
          nextForecastId = `da_forecast_${modalDate}_${Date.now()}`;
        }
        await saveImage(nextForecastId, modalForecastDataUrl);
        cacheUpdates[nextForecastId] = modalForecastDataUrl;
      } else {
        if (
          existing?.forecastChartId &&
          !existing.forecastChartId.startsWith('img_demo_')
        ) {
          await deleteImage(existing.forecastChartId);
        }
        nextForecastId = undefined;
      }

      if (modalActualDataUrl) {
        const isExistingDemo =
          nextActualId === 'img_demo_before_1' || nextActualId === 'img_demo_after_1';
        if (!nextActualId || isExistingDemo) {
          nextActualId = `da_actual_${modalDate}_${Date.now()}`;
        }
        await saveImage(nextActualId, modalActualDataUrl);
        cacheUpdates[nextActualId] = modalActualDataUrl;
      } else {
        if (
          existing?.actualChartId &&
          !existing.actualChartId.startsWith('img_demo_')
        ) {
          await deleteImage(existing.actualChartId);
        }
        nextActualId = undefined;
      }

      if (Object.keys(cacheUpdates).length > 0) {
        setImageCache((prev) => ({ ...prev, ...cacheUpdates }));
      }

      const nextEntry: DailyAnalysisEntry = {
        date: modalDate,
        symbol: modalSymbol.trim().toUpperCase() || undefined,
        bias: modalBias,
        forecastChartId: nextForecastId,
        forecastChartUrl: cleanForecastUrl || undefined,
        forecastNarrative: modalForecastNarrative.trim(),
        actualChartId: nextActualId,
        actualChartUrl: cleanActualUrl || undefined,
        accuracyStatus: modalAccuracyStatus,
        actualLessons: modalActualLessons.trim(),
        updatedAt: new Date().toISOString(),
      };

      onSaveEntry(nextEntry);

      // Switch active calendar month/day to the saved date
      const [sy, sm] = modalDate.split('-').map(Number);
      if (sy && sm) {
        setViewYear(sy);
        setViewMonth(sm - 1);
      }
      setSelectedDate(modalDate);
      setUploaderOpen(false);
    } catch {
      setModalError('Failed to save daily analysis charts. Try a smaller image.');
    } finally {
      setModalBusy(false);
    }
  };

  const openLightbox = (side: 'forecast' | 'actual') => {
    setLightboxSide(side);
    setZoomScale(1);
    setPan({ x: 0, y: 0 });
  };

  const adjustZoom = (delta: number) => {
    setZoomScale((prev) => {
      const next = Math.min(3.5, Math.max(1, Number((prev + delta).toFixed(2))));
      if (next === 1) setPan({ x: 0, y: 0 });
      return next;
    });
  };

  const lightboxMedia =
    lightboxSide === 'forecast'
      ? selectedForecastMedia
      : lightboxSide === 'actual'
      ? selectedActualMedia
      : null;

  const isViewingCurrentMonth = viewYear === todayY && viewMonth === todayM - 1;

  return (
    <div className="space-y-6">
      {/* 1. Monthly Header & Controls */}
      <section className="tb-glass rounded-2xl p-5 sm:p-6">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="space-y-1">
            <h1 className="text-lg sm:text-xl font-bold tracking-tight text-[var(--text-primary)]">
              Daily Analysis
            </h1>
            <p className="text-xs sm:text-sm text-[var(--text-muted)]">
              Compare pre-session market bias (Starting Forecast) against post-session delivery
              (Ending Actual) day by day.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {/* Month Switcher (< Month Year >) */}
            <div className="inline-flex items-center gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-input)] p-1">
              <button
                type="button"
                onClick={() => shiftMonth(-1)}
                aria-label="Previous month"
                className="p-2 rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span className="min-w-[132px] text-center text-xs sm:text-sm font-semibold text-[var(--text-primary)] select-none px-1">
                {MONTH_NAMES[viewMonth]} {viewYear}
              </span>
              <button
                type="button"
                onClick={() => shiftMonth(1)}
                aria-label="Next month"
                className="p-2 rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            {!isViewingCurrentMonth && (
              <button
                type="button"
                onClick={jumpToToday}
                className="tb-btn-ghost rounded-xl px-3 py-2 text-xs font-medium cursor-pointer whitespace-nowrap"
              >
                Today
              </button>
            )}

            {/* Days Mapped Counter */}
            <div className="flex items-center gap-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3.5 py-2">
              <Calendar className="w-3.5 h-3.5 text-[var(--accent-text)] shrink-0" />
              <div className="text-xs leading-none">
                <span className="font-mono-num font-bold text-[var(--text-primary)]">
                  {monthStats.mappedDays}
                </span>
                <span className="text-[var(--text-muted)]">
                  /{monthDays.length} Days Mapped
                </span>
              </div>
            </div>

            {/* Upload Daily Charts Button */}
            <button
              type="button"
              onClick={() => void openUploaderForDate(selectedDate)}
              className="tb-btn-primary inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-semibold cursor-pointer whitespace-nowrap shadow-sm"
            >
              <Upload className="w-3.5 h-3.5" />
              Upload Daily Charts
            </button>
          </div>
        </div>
      </section>

      {/* 2. Monthly Day-Wise Chart Timeline (Horizontal Scroller) */}
      <section className="tb-glass rounded-2xl p-4 sm:p-5 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <span className="font-semibold text-[var(--text-primary)]">
              Monthly Day-Wise Timeline
            </span>
            <span className="inline-flex items-center gap-3 text-[11px] text-[var(--text-muted)]">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-white shadow-[0_0_8px_rgba(255,255,255,0.95)] border border-slate-400/50" />
                Forecast ({monthStats.forecastCount})
              </span>
              <span className="text-[var(--border-strong)]">|</span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-white shadow-[0_0_8px_rgba(255,255,255,0.95)] border border-slate-400/50" />
                Actual ({monthStats.actualCount})
              </span>
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => scrollTimeline(-1)}
              aria-label="Scroll timeline left"
              className="tb-btn-ghost p-1.5 rounded-lg cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => scrollTimeline(1)}
              aria-label="Scroll timeline right"
              className="tb-btn-ghost p-1.5 rounded-lg cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Horizontal Carousel */}
        <div
          ref={scrollerRef}
          onWheel={(e) => {
            if (Math.abs(e.deltaY) > Math.abs(e.deltaX) && scrollerRef.current) {
              scrollerRef.current.scrollLeft += e.deltaY;
            }
          }}
          className="tb-no-scrollbar flex items-stretch gap-2.5 overflow-x-auto pb-1.5 scroll-smooth touch-pan-x"
        >
          {monthDays.map((day) => {
            const entry = entryMap.get(day.iso);
            const isSelected = selectedDate === day.iso;
            const fMedia = resolveEntryChart(entry?.forecastChartId, entry?.forecastChartUrl);
            const aMedia = resolveEntryChart(entry?.actualChartId, entry?.actualChartUrl);

            const hasForecast = Boolean(
              entry &&
                (entry.forecastChartId ||
                  entry.forecastChartUrl?.trim() ||
                  entry.forecastNarrative.trim())
            );
            const hasActual = Boolean(
              entry &&
                (entry.actualChartId ||
                  entry.actualChartUrl?.trim() ||
                  entry.actualLessons.trim())
            );

            const fThumb = fMedia.src && !failedUrls[fMedia.src] ? fMedia.src : null;
            const aThumb = aMedia.src && !failedUrls[aMedia.src] ? aMedia.src : null;

            return (
              <button
                key={day.iso}
                ref={(el) => {
                  dayCardRefs.current[day.iso] = el;
                }}
                type="button"
                onClick={() => {
                  setSelectedDate(day.iso);
                  setConfirmDeleteDate(null);
                }}
                className="group relative flex w-[132px] shrink-0 flex-col rounded-xl p-2 text-left transition-all cursor-pointer"
                style={{
                  backgroundColor: isSelected ? 'var(--accent-soft)' : 'var(--bg-input)',
                  border: isSelected
                    ? '1.5px solid var(--accent)'
                    : '1px solid var(--border-subtle)',
                  opacity: day.isWeekend && !hasForecast && !hasActual && !isSelected ? 0.68 : 1,
                }}
              >
                {/* Date + Day-of-Week Header */}
                <div className="flex items-center justify-between gap-1 mb-1.5">
                  <span
                    className="font-mono-num text-xs font-bold"
                    style={{
                      color: isSelected ? 'var(--accent-text)' : 'var(--text-primary)',
                    }}
                  >
                    {day.shortLabel}
                  </span>
                  <span className="text-[10px] font-medium text-[var(--text-muted)]">
                    {day.isToday ? 'Today' : day.weekday}
                  </span>
                </div>

                {/* Mini Thumbnail Preview */}
                <div className="relative h-[64px] w-full overflow-hidden rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card-solid)]">
                  {fThumb && aThumb ? (
                    <div className="grid grid-cols-2 h-full w-full gap-px bg-[var(--border-subtle)]">
                      <img
                        src={fThumb}
                        alt={`${day.shortLabel} Forecast`}
                        loading="lazy"
                        onError={() =>
                          setFailedUrls((prev) => ({ ...prev, [fThumb]: true }))
                        }
                        className="h-full w-full object-cover"
                      />
                      <img
                        src={aThumb}
                        alt={`${day.shortLabel} Actual`}
                        loading="lazy"
                        onError={() =>
                          setFailedUrls((prev) => ({ ...prev, [aThumb]: true }))
                        }
                        className="h-full w-full object-cover"
                      />
                    </div>
                  ) : fThumb || aThumb ? (
                    <img
                      src={(fThumb || aThumb)!}
                      alt={`${day.shortLabel} Chart`}
                      loading="lazy"
                      onError={() => {
                        const bad = (fThumb || aThumb)!;
                        setFailedUrls((prev) => ({ ...prev, [bad]: true }));
                      }}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center">
                      <span className="text-[10px] text-[var(--text-muted)] opacity-60">
                        {hasForecast || hasActual ? 'Notes Only' : 'No Chart'}
                      </span>
                    </div>
                  )}

                  {entry?.symbol && (
                    <span className="absolute bottom-1 left-1 rounded bg-black/70 px-1.5 py-0.5 font-mono-num text-[9px] font-semibold text-white">
                      {entry.symbol}
                    </span>
                  )}
                </div>

                {/* Status Indicators (● Forecast | ● Actual) */}
                <div className="mt-2 flex items-center justify-between text-[10px]">
                  <span
                    className="inline-flex items-center gap-1"
                    style={{
                      color: hasForecast ? 'var(--text-primary)' : 'var(--text-muted)',
                      opacity: hasForecast ? 1 : 0.45,
                    }}
                  >
                    <span
                      className="h-1.5 w-1.5 rounded-full"
                      style={{
                        backgroundColor: hasForecast ? '#ffffff' : 'var(--border-strong)',
                        boxShadow: hasForecast
                          ? '0 0 7px rgba(255, 255, 255, 0.95), 0 0 2px rgba(15, 23, 42, 0.6)'
                          : 'none',
                      }}
                    />
                    Forecast
                  </span>
                  <span className="text-[var(--border-strong)]">|</span>
                  <span
                    className="inline-flex items-center gap-1"
                    style={{
                      color: hasActual ? 'var(--text-primary)' : 'var(--text-muted)',
                      opacity: hasActual ? 1 : 0.45,
                    }}
                  >
                    <span
                      className="h-1.5 w-1.5 rounded-full"
                      style={{
                        backgroundColor: hasActual ? '#ffffff' : 'var(--border-strong)',
                        boxShadow: hasActual
                          ? '0 0 7px rgba(255, 255, 255, 0.95), 0 0 2px rgba(15, 23, 42, 0.6)'
                          : 'none',
                      }}
                    />
                    Actual
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* 3. Side-by-Side Forecast vs. Actual Comparison View */}
      <section className="space-y-4">
        {/* Selected Day Header Bar */}
        <div className="tb-glass rounded-2xl px-5 py-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="text-base sm:text-lg font-bold text-[var(--text-primary)]">
              {formatFullDateLabel(selectedDate)}
            </h2>

            {selectedEntry?.symbol && (
              <span className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] px-2.5 py-1 font-mono-num text-xs font-bold text-[var(--text-primary)]">
                {selectedEntry.symbol}
              </span>
            )}

            {selectedEntry?.bias && (
              <span
                className="rounded-lg px-2.5 py-1 text-xs font-semibold"
                style={{
                  backgroundColor: getBiasTone(selectedEntry.bias).bg,
                  color: getBiasTone(selectedEntry.bias).color,
                }}
              >
                {selectedEntry.bias} Bias
              </span>
            )}

            {selectedEntry && (
              <span
                className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold"
                style={{
                  backgroundColor: getAccuracyTone(selectedEntry.accuracyStatus).bg,
                  color: getAccuracyTone(selectedEntry.accuracyStatus).color,
                }}
              >
                {selectedEntry.accuracyStatus === 'Forecast Played Out' ? (
                  <CheckCircle2 className="w-3.5 h-3.5" />
                ) : (
                  <Clock className="w-3.5 h-3.5" />
                )}
                {selectedEntry.accuracyStatus}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void openUploaderForDate(selectedDate)}
              className="tb-btn-primary inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold cursor-pointer"
            >
              <Pencil className="w-3.5 h-3.5" />
              {selectedEntry ? 'Edit Day Analysis' : 'Log Forecast & Actual'}
            </button>

            {selectedEntry && (
              <button
                type="button"
                onClick={() => setConfirmDeleteDate(selectedDate)}
                aria-label="Delete day analysis"
                className="p-2 rounded-xl border border-[var(--border-subtle)] text-[var(--text-muted)] hover:text-rose-400 hover:border-rose-500/40 hover:bg-rose-500/10 transition-colors cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {/* Inline Delete Confirmation (never window.confirm) */}
        {confirmDeleteDate === selectedDate && (
          <div className="rounded-2xl border border-rose-500/40 bg-rose-500/10 p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
              <p className="text-xs font-medium text-[var(--text-primary)]">
                Delete Starting Forecast and Ending Actual charts &amp; notes for{' '}
                <span className="font-mono-num font-bold">{selectedDate}</span>?
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  onDeleteEntry(selectedDate);
                  setConfirmDeleteDate(null);
                }}
                className="rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-700 cursor-pointer"
              >
                Yes, Delete Day
              </button>
              <button
                type="button"
                onClick={() => setConfirmDeleteDate(null)}
                className="tb-btn-ghost rounded-lg px-3 py-1.5 text-xs font-medium cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        {/* Two-Column Split Comparison */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* LEFT PANEL — Starting Forecast (Pre-Session Plan) */}
          <article className="tb-glass rounded-2xl p-5 flex flex-col space-y-4">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-[var(--border-subtle)]">
              <div className="flex items-center gap-2">
                <span
                  className="h-2.5 w-2.5 rounded-full"
                  style={{
                    backgroundColor: selectedEntry ? '#ffffff' : 'var(--border-strong)',
                    boxShadow: selectedEntry ? '0 0 8px rgba(255,255,255,0.9)' : 'none',
                  }}
                />
                <div>
                  <h3 className="text-sm font-bold text-[var(--text-primary)]">
                    Starting Forecast
                  </h3>
                  <p className="text-[11px] text-[var(--text-muted)]">
                    Pre-Session Plan · HTF Daily Bias &amp; Liquidity Targets
                  </p>
                </div>
              </div>

              {selectedForecastMedia.externalLink && (
                <a
                  href={selectedForecastMedia.externalLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="tb-btn-ghost inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-medium"
                >
                  <ExternalLink className="w-3 h-3" />
                  TradingView
                </a>
              )}
            </div>

            {/* Forecast Chart Preview */}
            {selectedForecastMedia.src && !failedUrls[selectedForecastMedia.src] ? (
              <div className="group relative aspect-[16/10] w-full overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-input)]">
                <img
                  src={selectedForecastMedia.src}
                  alt={`Starting Forecast ${selectedDate}`}
                  onClick={() => openLightbox('forecast')}
                  onError={() =>
                    setFailedUrls((prev) => ({ ...prev, [selectedForecastMedia.src!]: true }))
                  }
                  className="h-full w-full object-contain cursor-zoom-in transition-transform duration-200 group-hover:scale-[1.01]"
                />
                <button
                  type="button"
                  onClick={() => openLightbox('forecast')}
                  aria-label="Inspect Forecast chart fullscreen"
                  className="absolute bottom-2.5 right-2.5 inline-flex items-center gap-1.5 rounded-lg bg-black/70 px-2.5 py-1.5 text-[11px] font-semibold text-white backdrop-blur-sm opacity-90 hover:opacity-100 cursor-pointer"
                >
                  <Maximize2 className="w-3.5 h-3.5" />
                  Fullscreen Zoom
                </button>
              </div>
            ) : selectedForecastMedia.externalLink ? (
              <div className="flex aspect-[16/10] w-full flex-col items-center justify-center gap-2.5 rounded-xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-input)] p-5 text-center">
                <Link2 className="w-6 h-6 text-[var(--accent-text)]" />
                <p className="text-xs font-medium text-[var(--text-primary)]">
                  External Snapshot Linked
                </p>
                <a
                  href={selectedForecastMedia.externalLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="tb-btn-primary inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  Open TradingView Snapshot
                </a>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => void openUploaderForDate(selectedDate)}
                className="flex aspect-[16/10] w-full flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-input)] p-6 text-center hover:border-[var(--accent)] transition-colors cursor-pointer"
              >
                <ImagePlus className="w-7 h-7 text-[var(--text-muted)]" />
                <span className="text-xs font-semibold text-[var(--text-primary)]">
                  Upload Starting Forecast Chart
                </span>
                <span className="text-[11px] text-[var(--text-muted)]">
                  Upload screenshot or paste a TradingView snapshot link
                </span>
              </button>
            )}

            {/* Pre-Session Written Narrative */}
            <div className="flex-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-input)] p-4 space-y-1.5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                Pre-Session Narrative (HTF Bias, Sweep Targets &amp; Draw on Liquidity)
              </p>
              {selectedEntry?.forecastNarrative ? (
                <p className="text-xs sm:text-sm text-[var(--text-secondary)] whitespace-pre-wrap leading-relaxed">
                  {selectedEntry.forecastNarrative}
                </p>
              ) : (
                <p className="text-xs text-[var(--text-muted)] italic">
                  No pre-session forecast notes logged for this day yet.
                </p>
              )}
            </div>
          </article>

          {/* RIGHT PANEL — Ending Actual (Post-Session Delivery) */}
          <article className="tb-glass rounded-2xl p-5 flex flex-col space-y-4">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-[var(--border-subtle)]">
              <div className="flex items-center gap-2">
                <span
                  className="h-2.5 w-2.5 rounded-full"
                  style={{
                    backgroundColor:
                      selectedEntry &&
                      (selectedEntry.actualChartId ||
                        selectedEntry.actualChartUrl ||
                        selectedEntry.actualLessons)
                        ? '#ffffff'
                        : 'var(--border-strong)',
                    boxShadow:
                      selectedEntry &&
                      (selectedEntry.actualChartId ||
                        selectedEntry.actualChartUrl ||
                        selectedEntry.actualLessons)
                        ? '0 0 8px rgba(255,255,255,0.9)'
                        : 'none',
                  }}
                />
                <div>
                  <h3 className="text-sm font-bold text-[var(--text-primary)]">
                    Ending Actual
                  </h3>
                  <p className="text-[11px] text-[var(--text-muted)]">
                    Post-Session Delivery · CISD, BB &amp; FVG, Volume Imbalance Review
                  </p>
                </div>
              </div>

              {selectedActualMedia.externalLink && (
                <a
                  href={selectedActualMedia.externalLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="tb-btn-ghost inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-medium"
                >
                  <ExternalLink className="w-3 h-3" />
                  TradingView
                </a>
              )}
            </div>

            {/* Actual Chart Preview */}
            {selectedActualMedia.src && !failedUrls[selectedActualMedia.src] ? (
              <div className="group relative aspect-[16/10] w-full overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-input)]">
                <img
                  src={selectedActualMedia.src}
                  alt={`Ending Actual ${selectedDate}`}
                  onClick={() => openLightbox('actual')}
                  onError={() =>
                    setFailedUrls((prev) => ({ ...prev, [selectedActualMedia.src!]: true }))
                  }
                  className="h-full w-full object-contain cursor-zoom-in transition-transform duration-200 group-hover:scale-[1.01]"
                />
                <button
                  type="button"
                  onClick={() => openLightbox('actual')}
                  aria-label="Inspect Actual chart fullscreen"
                  className="absolute bottom-2.5 right-2.5 inline-flex items-center gap-1.5 rounded-lg bg-black/70 px-2.5 py-1.5 text-[11px] font-semibold text-white backdrop-blur-sm opacity-90 hover:opacity-100 cursor-pointer"
                >
                  <Maximize2 className="w-3.5 h-3.5" />
                  Fullscreen Zoom
                </button>
              </div>
            ) : selectedActualMedia.externalLink ? (
              <div className="flex aspect-[16/10] w-full flex-col items-center justify-center gap-2.5 rounded-xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-input)] p-5 text-center">
                <Link2 className="w-6 h-6 text-[var(--accent-text)]" />
                <p className="text-xs font-medium text-[var(--text-primary)]">
                  External Snapshot Linked
                </p>
                <a
                  href={selectedActualMedia.externalLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="tb-btn-primary inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  Open TradingView Snapshot
                </a>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => void openUploaderForDate(selectedDate)}
                className="flex aspect-[16/10] w-full flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-input)] p-6 text-center hover:border-[var(--accent)] transition-colors cursor-pointer"
              >
                <ImagePlus className="w-7 h-7 text-[var(--text-muted)]" />
                <span className="text-xs font-semibold text-[var(--text-primary)]">
                  Upload Ending Actual Chart
                </span>
                <span className="text-[11px] text-[var(--text-muted)]">
                  Capture end-of-day price delivery &amp; review forecast accuracy
                </span>
              </button>
            )}

            {/* Post-Session Lessons & Accuracy Summary */}
            <div className="flex-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-input)] p-4 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  Post-Session Lessons (CISD, BB &amp; FVG, Volume Imbalance)
                </p>
                {selectedEntry && (
                  <span
                    className="rounded-md px-2 py-0.5 text-[10px] font-semibold"
                    style={{
                      backgroundColor: getAccuracyTone(selectedEntry.accuracyStatus).bg,
                      color: getAccuracyTone(selectedEntry.accuracyStatus).color,
                    }}
                  >
                    {selectedEntry.accuracyStatus}
                  </span>
                )}
              </div>

              {selectedEntry?.actualLessons ? (
                <p className="text-xs sm:text-sm text-[var(--text-secondary)] whitespace-pre-wrap leading-relaxed">
                  {selectedEntry.actualLessons}
                </p>
              ) : (
                <p className="text-xs text-[var(--text-muted)] italic">
                  No post-session delivery review logged for this day yet.
                </p>
              )}
            </div>
          </article>
        </div>
      </section>

      {/* 4. Dual-Chart Uploader Modal */}
      {uploaderOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-3 sm:p-5 backdrop-blur-sm"
          onClick={() => setUploaderOpen(false)}
        >
          <div
            className="tb-glass w-full max-w-4xl max-h-[92vh] overflow-y-auto rounded-2xl p-5 sm:p-6 space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="flex items-center justify-between pb-3.5 border-b border-[var(--border-subtle)]">
              <div>
                <h2 className="text-base sm:text-lg font-bold text-[var(--text-primary)]">
                  Upload Daily Analysis Charts
                </h2>
                <p className="text-xs text-[var(--text-muted)]">
                  Screenshots are automatically resized &amp; compressed for fast offline storage
                  and JSON backups.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setUploaderOpen(false)}
                aria-label="Close uploader"
                className="p-2 rounded-xl text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveModal} className="space-y-5">
              {/* Top Row: Date, Symbol, HTF Daily Bias */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                <div>
                  <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                    Trading Date
                  </label>
                  <input
                    type="date"
                    required
                    value={modalDate}
                    onChange={(e) => void handleModalDateChange(e.target.value)}
                    className="tb-input font-mono-num w-full rounded-xl px-3.5 py-2.5 text-sm"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                    Instrument / Pair
                  </label>
                  <input
                    type="text"
                    value={modalSymbol}
                    onChange={(e) => setModalSymbol(e.target.value.toUpperCase())}
                    placeholder="XAUUSD"
                    className="tb-input font-mono-num w-full rounded-xl px-3.5 py-2.5 text-sm uppercase"
                  />
                  <div className="mt-1.5 flex flex-wrap gap-1">
                    {SYMBOL_CHIPS.map((sym) => (
                      <button
                        key={sym}
                        type="button"
                        onClick={() => setModalSymbol(sym)}
                        className="rounded-md px-1.5 py-0.5 text-[10px] font-mono-num cursor-pointer"
                        style={{
                          backgroundColor:
                            modalSymbol === sym ? 'var(--accent-soft)' : 'var(--bg-elevated)',
                          color:
                            modalSymbol === sym ? 'var(--accent-text)' : 'var(--text-muted)',
                        }}
                      >
                        {sym}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                    HTF Daily Bias
                  </label>
                  <div className="grid grid-cols-3 gap-1.5">
                    {BIAS_OPTIONS.map((b) => {
                      const active = modalBias === b;
                      const tone = getBiasTone(b);
                      return (
                        <button
                          key={b}
                          type="button"
                          onClick={() => setModalBias(b)}
                          className="rounded-xl px-2 py-2.5 text-[11px] font-semibold transition-all cursor-pointer truncate"
                          style={{
                            backgroundColor: active ? tone.bg : 'var(--bg-input)',
                            border: active
                              ? `1px solid ${tone.color}`
                              : '1px solid var(--border-subtle)',
                            color: active ? tone.color : 'var(--text-secondary)',
                          }}
                        >
                          {b === 'Range / Neutral' ? 'Neutral' : b}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Dual Chart Columns */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* Starting Forecast Input Card */}
                <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-input)] p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--text-primary)]">
                      1. Starting Forecast (Pre-Session)
                    </h3>
                    {modalForecastDataUrl && (
                      <button
                        type="button"
                        onClick={() => {
                          setModalForecastDataUrl(null);
                          setModalForecastChartId(undefined);
                        }}
                        className="text-[11px] font-medium text-rose-400 hover:underline cursor-pointer"
                      >
                        Remove Image
                      </button>
                    )}
                  </div>

                  {/* Upload Box or Preview */}
                  {modalForecastDataUrl ? (
                    <div className="relative aspect-[16/9] w-full overflow-hidden rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card-solid)]">
                      <img
                        src={modalForecastDataUrl}
                        alt="Forecast preview"
                        className="h-full w-full object-contain"
                      />
                      <button
                        type="button"
                        onClick={() => forecastFileRef.current?.click()}
                        className="absolute bottom-2 right-2 rounded-lg bg-black/75 px-2.5 py-1 text-[11px] font-semibold text-white cursor-pointer"
                      >
                        Replace
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={modalBusy}
                      onClick={() => forecastFileRef.current?.click()}
                      className="flex aspect-[16/9] w-full flex-col items-center justify-center gap-1.5 rounded-lg border border-dashed border-[var(--border-strong)] bg-[var(--bg-card-solid)] p-4 text-center hover:border-[var(--accent)] transition-colors cursor-pointer"
                    >
                      <ImagePlus className="w-6 h-6 text-[var(--accent-text)]" />
                      <span className="text-xs font-semibold text-[var(--text-primary)]">
                        Upload Local Forecast Chart
                      </span>
                      <span className="text-[10px] text-[var(--text-muted)]">
                        Auto-compressed PNG / JPG / WebP
                      </span>
                    </button>
                  )}

                  <input
                    ref={forecastFileRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void handleCompressUpload(f, 'forecast');
                      e.target.value = '';
                    }}
                  />

                  <div>
                    <label className="block text-[11px] font-medium text-[var(--text-muted)] mb-1">
                      Or Paste TradingView Snapshot Link
                    </label>
                    <input
                      type="url"
                      value={modalForecastUrl}
                      onChange={(e) => setModalForecastUrl(e.target.value)}
                      placeholder="https://www.tradingview.com/x/..."
                      className="tb-input font-mono-num w-full rounded-lg px-3 py-2 text-xs"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-medium text-[var(--text-secondary)] mb-1">
                      Pre-Session Narrative
                    </label>
                    <textarea
                      rows={4}
                      value={modalForecastNarrative}
                      onChange={(e) => setModalForecastNarrative(e.target.value)}
                      placeholder="HTF Daily Bias, liquidity sweep targets, expected draw on liquidity..."
                      className="tb-input w-full rounded-lg px-3 py-2 text-xs resize-none"
                    />
                  </div>
                </div>

                {/* Ending Actual Input Card */}
                <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-input)] p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--text-primary)]">
                      2. Ending Actual (Post-Session)
                    </h3>
                    {modalActualDataUrl && (
                      <button
                        type="button"
                        onClick={() => {
                          setModalActualDataUrl(null);
                          setModalActualChartId(undefined);
                        }}
                        className="text-[11px] font-medium text-rose-400 hover:underline cursor-pointer"
                      >
                        Remove Image
                      </button>
                    )}
                  </div>

                  {/* Upload Box or Preview */}
                  {modalActualDataUrl ? (
                    <div className="relative aspect-[16/9] w-full overflow-hidden rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card-solid)]">
                      <img
                        src={modalActualDataUrl}
                        alt="Actual preview"
                        className="h-full w-full object-contain"
                      />
                      <button
                        type="button"
                        onClick={() => actualFileRef.current?.click()}
                        className="absolute bottom-2 right-2 rounded-lg bg-black/75 px-2.5 py-1 text-[11px] font-semibold text-white cursor-pointer"
                      >
                        Replace
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={modalBusy}
                      onClick={() => actualFileRef.current?.click()}
                      className="flex aspect-[16/9] w-full flex-col items-center justify-center gap-1.5 rounded-lg border border-dashed border-[var(--border-strong)] bg-[var(--bg-card-solid)] p-4 text-center hover:border-[var(--accent)] transition-colors cursor-pointer"
                    >
                      <ImagePlus className="w-6 h-6 text-[var(--accent-text)]" />
                      <span className="text-xs font-semibold text-[var(--text-primary)]">
                        Upload Local EOD Actual Chart
                      </span>
                      <span className="text-[10px] text-[var(--text-muted)]">
                        Auto-compressed PNG / JPG / WebP
                      </span>
                    </button>
                  )}

                  <input
                    ref={actualFileRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void handleCompressUpload(f, 'actual');
                      e.target.value = '';
                    }}
                  />

                  <div>
                    <label className="block text-[11px] font-medium text-[var(--text-muted)] mb-1">
                      Or Paste TradingView Snapshot Link
                    </label>
                    <input
                      type="url"
                      value={modalActualUrl}
                      onChange={(e) => setModalActualUrl(e.target.value)}
                      placeholder="https://www.tradingview.com/x/..."
                      className="tb-input font-mono-num w-full rounded-lg px-3 py-2 text-xs"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-medium text-[var(--text-secondary)] mb-1">
                      Forecast Accuracy Status
                    </label>
                    <select
                      value={modalAccuracyStatus}
                      onChange={(e) =>
                        setModalAccuracyStatus(e.target.value as DailyAccuracyStatus)
                      }
                      className="tb-input w-full rounded-lg px-3 py-2 text-xs font-medium"
                    >
                      {DAILY_ACCURACY_STATUSES.map((st) => (
                        <option key={st} value={st}>
                          {st}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-medium text-[var(--text-secondary)] mb-1">
                      Post-Session Lessons
                    </label>
                    <textarea
                      rows={3}
                      value={modalActualLessons}
                      onChange={(e) => setModalActualLessons(e.target.value)}
                      placeholder="How CISD, BB & FVG, and Volume Imbalance behaved during delivery..."
                      className="tb-input w-full rounded-lg px-3 py-2 text-xs resize-none"
                    />
                  </div>
                </div>
              </div>

              {modalError && (
                <p className="text-xs font-medium" style={{ color: 'var(--negative)' }}>
                  {modalError}
                </p>
              )}

              <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-[var(--border-subtle)]">
                <button
                  type="button"
                  onClick={() => setUploaderOpen(false)}
                  className="tb-btn-ghost rounded-xl px-4 py-2.5 text-xs font-medium cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={modalBusy}
                  className="tb-btn-primary rounded-xl px-5 py-2.5 text-xs font-semibold cursor-pointer disabled:opacity-50"
                >
                  {modalBusy ? 'Compressing & Saving...' : 'Save Daily Analysis'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 5. Fullscreen Lightbox Zoom Modal */}
      {lightboxSide && lightboxMedia?.src && (
        <div
          className="fixed inset-0 z-50 flex flex-col bg-black/92 backdrop-blur-md"
          onClick={() => {
            setLightboxSide(null);
            setZoomScale(1);
            setPan({ x: 0, y: 0 });
          }}
        >
          {/* Top Toolbar */}
          <div
            className="flex flex-wrap items-center justify-between gap-3 border-b border-white/15 bg-black/70 px-4 sm:px-6 py-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex flex-wrap items-center gap-3">
              <span className="text-xs sm:text-sm font-bold text-white">
                {lightboxSide === 'forecast' ? 'Starting Forecast' : 'Ending Actual'} ·{' '}
                <span className="font-mono-num text-white/75">{selectedDate}</span>
              </span>

              {/* Quick Switch between Forecast & Actual inside Lightbox */}
              {selectedForecastMedia.src && selectedActualMedia.src && (
                <div className="flex items-center gap-1 rounded-lg border border-white/15 bg-white/10 p-0.5">
                  <button
                    type="button"
                    onClick={() => openLightbox('forecast')}
                    className={`rounded-md px-2.5 py-1 text-[11px] font-semibold cursor-pointer transition-colors ${
                      lightboxSide === 'forecast'
                        ? 'bg-white text-black'
                        : 'text-white/75 hover:text-white'
                    }`}
                  >
                    Forecast
                  </button>
                  <button
                    type="button"
                    onClick={() => openLightbox('actual')}
                    className={`rounded-md px-2.5 py-1 text-[11px] font-semibold cursor-pointer transition-colors ${
                      lightboxSide === 'actual'
                        ? 'bg-white text-black'
                        : 'text-white/75 hover:text-white'
                    }`}
                  >
                    Actual
                  </button>
                </div>
              )}
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => adjustZoom(-0.5)}
                aria-label="Zoom out"
                className="rounded-lg border border-white/15 bg-white/10 p-1.5 text-white hover:bg-white/20 cursor-pointer"
              >
                <Minus className="w-4 h-4" />
              </button>
              <span className="font-mono-num min-w-[46px] text-center text-xs font-semibold text-white">
                {Math.round(zoomScale * 100)}%
              </span>
              <button
                type="button"
                onClick={() => adjustZoom(0.5)}
                aria-label="Zoom in"
                className="rounded-lg border border-white/15 bg-white/10 p-1.5 text-white hover:bg-white/20 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setZoomScale(1);
                  setPan({ x: 0, y: 0 });
                }}
                aria-label="Reset zoom"
                className="rounded-lg border border-white/15 bg-white/10 px-2.5 py-1.5 text-[11px] font-medium text-white hover:bg-white/20 cursor-pointer inline-flex items-center gap-1"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Fit
              </button>
              <button
                type="button"
                onClick={() => {
                  setLightboxSide(null);
                  setZoomScale(1);
                  setPan({ x: 0, y: 0 });
                }}
                aria-label="Close fullscreen zoom"
                className="ml-1 rounded-lg border border-white/15 bg-white/10 p-1.5 text-white hover:bg-white/20 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Interactive Zoomable & Pannable Stage */}
          <div
            className="relative flex-1 overflow-hidden flex items-center justify-center p-4 select-none"
            style={{
              cursor: zoomScale > 1 ? 'grab' : 'zoom-in',
            }}
            onClick={(e) => e.stopPropagation()}
            onPointerDown={(e) => {
              if (zoomScale <= 1) return;
              dragStateRef.current = {
                active: true,
                startX: e.clientX,
                startY: e.clientY,
                origX: pan.x,
                origY: pan.y,
              };
            }}
            onPointerMove={(e) => {
              if (!dragStateRef.current.active) return;
              const dx = e.clientX - dragStateRef.current.startX;
              const dy = e.clientY - dragStateRef.current.startY;
              setPan({
                x: dragStateRef.current.origX + dx,
                y: dragStateRef.current.origY + dy,
              });
            }}
            onPointerUp={() => {
              dragStateRef.current.active = false;
            }}
            onPointerLeave={() => {
              dragStateRef.current.active = false;
            }}
            onDoubleClick={() => {
              if (zoomScale > 1) {
                setZoomScale(1);
                setPan({ x: 0, y: 0 });
              } else {
                setZoomScale(2);
              }
            }}
          >
            <img
              src={lightboxMedia.src}
              alt="Fullscreen chart inspection"
              draggable={false}
              className="max-h-full max-w-full object-contain transition-transform duration-150"
              style={{
                transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoomScale})`,
              }}
            />
            <div className="pointer-events-none absolute bottom-4 left-1/2 -translate-x-1/2 inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-black/70 px-3 py-1 text-[11px] text-white/80">
              <ZoomIn className="w-3.5 h-3.5" />
              Double-click to toggle 200% zoom · Drag to pan when zoomed
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
