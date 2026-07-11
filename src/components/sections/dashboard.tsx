'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Bell,
  ChevronDown,
  ChevronRight,
  Download,
  FileText,
  LayoutGrid,
  Layers,
  Moon,
  Package,
  Plus,
  Search,
  Sun,
  TrendingDown,
  TrendingUp,
  Users,
  X,
  Zap,
} from 'lucide-react';
import { cn } from '@/utils/cn';

// ─── Domain types ───────────────────────────────────────────────────────────

type Theme = 'light' | 'dark';

/** One of the three demo timelines the chart data can be swapped between. */
type DateRange = 'Jan 2024 - Dec 2024' | 'Last 30 Days' | '2025 Model Run';

type ExportFormat = 'CSV' | 'PDF';

/** A single Recharts datum for the dual-area revenue chart. */
interface RevenuePoint {
  label: string;
  revenue: number;
  expenses: number;
}

/** A single datum for the profit bar chart and the sessions line chart. */
interface SeriesPoint {
  label: string;
  value: number;
}

/** Headline figures rendered above each chart, swapped per {@link DateRange}. */
interface RangeTotals {
  revenue: string;
  revenueTrend: string;
  profit: string;
  profitTrend: string;
  sessions: string;
  sessionsTrend: string;
}

/** The full data payload for a single timeline selection. */
interface RangeDataset {
  revenue: RevenuePoint[];
  profit: SeriesPoint[];
  sessions: SeriesPoint[];
  totals: RangeTotals;
}

interface KpiMetric {
  id: string;
  label: string;
  value: string;
  delta: string;
  positive: boolean;
}

/** A mock transaction pushed into the "system" when a report is generated. */
interface TransactionLog {
  id: string;
  name: string;
  type: string;
  createdAt: string;
}

interface ToastState {
  id: number;
  message: string;
}

// ─── Design tokens ───────────────────────────────────────────────────────────

/**
 * Resolves the full palette for the active theme. Centralising the class
 * strings here keeps every sub-component theme-aware without threading a dozen
 * conditionals through the JSX. Colours mirror the "Dashdark X" spec exactly.
 */
function useTokens(dark: boolean) {
  return useMemo(
    () => ({
      canvas: dark ? 'bg-[#0B0F19]' : 'bg-[#F3F4F6]',
      card: dark ? 'bg-[#111827]' : 'bg-white',
      cardSoft: dark ? 'bg-[#0B0F19]' : 'bg-[#F9FAFB]',
      border: dark ? 'border-[#1F2937]' : 'border-[#E5E7EB]',
      borderColor: dark ? '#1F2937' : '#E5E7EB',
      text: dark ? 'text-[#F9FAFB]' : 'text-[#111827]',
      textMuted: dark ? 'text-gray-400' : 'text-gray-500',
      textSubtle: dark ? 'text-gray-500' : 'text-gray-400',
      hover: dark ? 'hover:bg-white/[0.04]' : 'hover:bg-gray-100',
      inputBg: dark ? 'bg-[#0B0F19]' : 'bg-[#F3F4F6]',
      // Recharts primitives can't read Tailwind classes — expose raw hex too.
      axis: dark ? '#6B7280' : '#9CA3AF',
      grid: dark ? '#1F2937' : '#E5E7EB',
      tooltipBg: dark ? '#111827' : '#FFFFFF',
    }),
    [dark],
  );
}

type Tokens = ReturnType<typeof useTokens>;

const ACCENT = '#8B5CF6';
const ACCENT_CYAN = '#06B6D4';

// ─── Mock data ───────────────────────────────────────────────────────────────

const KPI_METRICS: KpiMetric[] = [
  { id: 'pageviews', label: 'Pageviews', value: '50.8K', delta: '+28.4%', positive: true },
  { id: 'users', label: 'Monthly Users', value: '23.6K', delta: '-12.6%', positive: false },
  { id: 'signups', label: 'New Sign-ups', value: '756', delta: '+3.1%', positive: true },
  { id: 'subs', label: 'Subscriptions', value: '2.3K', delta: '+11.3%', positive: true },
];

/**
 * Three fully distinct datasets keyed by timeline. Switching {@link DateRange}
 * swaps the entire object so every chart and headline re-animates with new
 * numbers — simulating a real backend fetch without any network layer.
 */
const DATASETS: Record<DateRange, RangeDataset> = {
  'Jan 2024 - Dec 2024': {
    revenue: [
      { label: 'Jan', revenue: 18, expenses: 11 },
      { label: 'Feb', revenue: 22, expenses: 13 },
      { label: 'Mar', revenue: 19, expenses: 12 },
      { label: 'Apr', revenue: 27, expenses: 15 },
      { label: 'May', revenue: 24, expenses: 14 },
      { label: 'Jun', revenue: 33, expenses: 18 },
      { label: 'Jul', revenue: 30, expenses: 17 },
      { label: 'Aug', revenue: 38, expenses: 21 },
      { label: 'Sep', revenue: 35, expenses: 19 },
      { label: 'Oct', revenue: 42, expenses: 23 },
      { label: 'Nov', revenue: 39, expenses: 22 },
      { label: 'Dec', revenue: 48, expenses: 25 },
    ],
    profit: [
      { label: 'Q1', value: 32 },
      { label: 'Q2', value: 48 },
      { label: 'Q3', value: 41 },
      { label: 'Q4', value: 63 },
    ],
    sessions: [
      { label: 'Mon', value: 220 },
      { label: 'Tue', value: 280 },
      { label: 'Wed', value: 250 },
      { label: 'Thu', value: 340 },
      { label: 'Fri', value: 400 },
      { label: 'Sat', value: 360 },
      { label: 'Sun', value: 310 },
    ],
    totals: {
      revenue: '$240.8K',
      revenueTrend: '+24.6%',
      profit: '$144.6K',
      profitTrend: '+18.2%',
      sessions: '400',
      sessionsTrend: '+9.4%',
    },
  },
  'Last 30 Days': {
    revenue: [
      { label: 'W1', revenue: 12, expenses: 8 },
      { label: 'W2', revenue: 16, expenses: 9 },
      { label: 'W3', revenue: 14, expenses: 10 },
      { label: 'W4', revenue: 21, expenses: 11 },
    ],
    profit: [
      { label: 'W1', value: 12 },
      { label: 'W2', value: 19 },
      { label: 'W3', value: 15 },
      { label: 'W4', value: 24 },
    ],
    sessions: [
      { label: 'W1', value: 96 },
      { label: 'W2', value: 118 },
      { label: 'W3', value: 104 },
      { label: 'W4', value: 142 },
    ],
    totals: {
      revenue: '$63.2K',
      revenueTrend: '+6.8%',
      profit: '$28.4K',
      profitTrend: '+4.1%',
      sessions: '142',
      sessionsTrend: '+12.7%',
    },
  },
  '2025 Model Run': {
    revenue: [
      { label: 'Jan', revenue: 30, expenses: 14 },
      { label: 'Feb', revenue: 41, expenses: 18 },
      { label: 'Mar', revenue: 52, expenses: 22 },
      { label: 'Apr', revenue: 47, expenses: 20 },
      { label: 'May', revenue: 61, expenses: 26 },
      { label: 'Jun', revenue: 74, expenses: 30 },
    ],
    profit: [
      { label: 'Q1', value: 58 },
      { label: 'Q2', value: 72 },
      { label: 'Q3', value: 66 },
      { label: 'Q4', value: 91 },
    ],
    sessions: [
      { label: 'Mon', value: 410 },
      { label: 'Tue', value: 520 },
      { label: 'Wed', value: 480 },
      { label: 'Thu', value: 610 },
      { label: 'Fri', value: 720 },
      { label: 'Sat', value: 660 },
      { label: 'Sun', value: 590 },
    ],
    totals: {
      revenue: '$612.4K',
      revenueTrend: '+62.9%',
      profit: '$358.1K',
      profitTrend: '+41.5%',
      sessions: '720',
      sessionsTrend: '+38.2%',
    },
  },
};

const DATE_RANGES: DateRange[] = ['Jan 2024 - Dec 2024', 'Last 30 Days', '2025 Model Run'];

// ─── Small primitives ─────────────────────────────────────────────────────────

/**
 * Renders `text` with any substring matching `query` wrapped in a highlight
 * mark. Used across the dashboard so typing in the search box visually
 * surfaces matching labels in real time. Matching is case-insensitive.
 */
function Highlight({ text, query }: { text: string; query: string }) {
  const q = query.trim();
  if (!q) return <>{text}</>;

  // Escape regex metacharacters so a raw "(" etc. can't throw.
  const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const parts = text.split(new RegExp(`(${escaped})`, 'gi'));

  return (
    <>
      {parts.map((part, i) =>
        part.toLowerCase() === q.toLowerCase() ? (
          <mark key={i} className="rounded bg-purple-500/40 px-0.5 text-inherit">
            {part}
          </mark>
        ) : (
          <span key={i}>{part}</span>
        ),
      )}
    </>
  );
}

/** Emerald / red trend capsule shared by KPI cards and chart headers. */
function TrendBadge({ delta, positive }: { delta: string; positive: boolean }) {
  const Icon = positive ? TrendingUp : TrendingDown;
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium',
        positive ? 'bg-emerald-500/10 text-emerald-400' : 'bg-red-500/10 text-red-400',
      )}
    >
      <Icon className="h-3 w-3" strokeWidth={2.5} />
      {delta}
    </span>
  );
}

// ─── Custom chart tooltip ──────────────────────────────────────────────────────

interface TooltipEntry {
  name?: string;
  value?: number;
  color?: string;
  dataKey?: string | number;
}

interface CustomTooltipProps {
  active?: boolean;
  label?: string | number;
  payload?: readonly TooltipEntry[];
  tokens: Tokens;
}

/**
 * Dark-first custom tooltip matching the reference: bold headline value, a
 * green trend line, and a muted date subtitle. Numbers are formatted as
 * `$Xk` to echo the card headline styling.
 */
function ChartTooltip({ active, label, payload, tokens }: CustomTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;

  const primary = payload[0]?.value ?? 0;

  return (
    <div
      className={cn('rounded-xl border p-3 shadow-2xl', tokens.border)}
      style={{ backgroundColor: tokens.tooltipBg, minWidth: 150 }}
    >
      <p className={cn('text-lg font-semibold', tokens.text)}>${primary.toFixed(1)}K</p>
      <p className="mt-0.5 flex items-center gap-1 text-xs font-medium text-emerald-400">
        <TrendingUp className="h-3 w-3" strokeWidth={2.5} />
        12.5%
      </p>
      <p className={cn('mt-1 text-[11px]', tokens.textMuted)}>{label} · June 21, 2023</p>
      <div className="mt-2 space-y-1 border-t pt-2" style={{ borderColor: tokens.borderColor }}>
        {payload.map((entry) => (
          <div key={String(entry.dataKey)} className="flex items-center justify-between gap-4 text-xs">
            <span className="flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full" style={{ backgroundColor: entry.color }} />
              <span className={tokens.textMuted}>{entry.name}</span>
            </span>
            <span className={cn('font-medium', tokens.text)}>${entry.value?.toFixed(1)}K</span>
          </div>
        ))}
      </div>
    </div>
  );
}

// ─── Theme toggle switch ────────────────────────────────────────────────────────

/** Physical slide-switch. The knob animates via a layout spring, not CSS. */
function ThemeToggle({ theme, onToggle }: { theme: Theme; onToggle: () => void }) {
  const dark = theme === 'dark';
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-label="Toggle color theme"
      className={cn(
        'relative flex h-8 w-14 items-center rounded-full border px-1 transition-colors duration-300',
        dark ? 'border-[#1F2937] bg-[#0B0F19]' : 'border-[#E5E7EB] bg-gray-200',
      )}
    >
      <motion.span
        layout
        transition={{ type: 'spring', stiffness: 500, damping: 30 }}
        className={cn(
          'flex h-6 w-6 items-center justify-center rounded-full shadow-md',
          dark ? 'ml-auto bg-purple-500' : 'mr-auto bg-white',
        )}
      >
        {dark ? (
          <Moon className="h-3.5 w-3.5 text-white" />
        ) : (
          <Sun className="h-3.5 w-3.5 text-amber-500" />
        )}
      </motion.span>
    </button>
  );
}

// ─── Sidebar ────────────────────────────────────────────────────────────────────

interface SidebarProps {
  tokens: Tokens;
  activeTab: string;
  onTabChange: (tab: string) => void;
  searchQuery: string;
  onSearch: (q: string) => void;
  expanded: boolean;
  onToggleExpanded: () => void;
  collapsed: boolean;
  onToggleCollapsed: () => void;
  onProfileClick: () => void;
}

const DASHBOARD_ITEMS = ['All pages', 'Reports', 'Products', 'Task'];
const ACCORDION_LINKS: { label: string; icon: typeof Zap }[] = [
  { label: 'Features', icon: Zap },
  { label: 'Users', icon: Users },
  { label: 'Pricing', icon: FileText },
  { label: 'Integrations', icon: Layers },
];

function Sidebar({
  tokens,
  activeTab,
  onTabChange,
  searchQuery,
  onSearch,
  expanded,
  onToggleExpanded,
  collapsed,
  onToggleCollapsed,
  onProfileClick,
}: SidebarProps) {
  const itemIcon: Record<string, typeof LayoutGrid> = {
    'All pages': LayoutGrid,
    Reports: FileText,
    Products: Package,
    Task: Zap,
  };

  return (
    <motion.aside
      animate={{ width: collapsed ? 76 : 264 }}
      transition={{ type: 'spring', stiffness: 200, damping: 26 }}
      className={cn(
        'hidden shrink-0 flex-col border-r md:flex',
        tokens.card,
        tokens.border,
      )}
    >
      {/* Logo header */}
      <div className={cn('flex items-center justify-between border-b px-4 py-4', tokens.border)}>
        <div className={cn('flex items-center gap-2 overflow-hidden', collapsed && 'justify-center')}>
          <span className="flex shrink-0 items-center gap-0.5">
            <span className="h-2.5 w-2.5 rounded-full bg-purple-500" />
            <span className="h-2.5 w-2.5 rounded-full bg-cyan-400" />
          </span>
          {!collapsed && (
            <span className={cn('whitespace-nowrap text-sm font-semibold', tokens.text)}>
              Dashdark X
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={onToggleCollapsed}
          aria-label="Collapse sidebar"
          className={cn('rounded-md p-1 transition-colors', tokens.textMuted, tokens.hover)}
        >
          <ChevronRight
            className={cn('h-4 w-4 transition-transform duration-300', !collapsed && 'rotate-180')}
          />
        </button>
      </div>

      {!collapsed && (
        <>
          {/* Search bar */}
          <div className="px-4 py-4">
            <div className="relative">
              <Search
                className={cn('pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2', tokens.textMuted)}
              />
              <input
                value={searchQuery}
                onChange={(e) => onSearch(e.target.value)}
                placeholder="Search..."
                className={cn(
                  'w-full rounded-lg border py-2 pl-9 pr-3 text-sm outline-none transition-all duration-200',
                  'focus:ring-2 focus:ring-purple-500/50',
                  tokens.inputBg,
                  tokens.border,
                  tokens.text,
                )}
              />
            </div>
          </div>

          {/* Collapsible Dashboard folder */}
          <nav className="flex-1 space-y-1 overflow-y-auto px-3 pb-4">
            <button
              type="button"
              onClick={onToggleExpanded}
              className={cn(
                'flex w-full items-center justify-between rounded-lg px-3 py-2 text-sm font-medium transition-colors',
                tokens.text,
                tokens.hover,
              )}
            >
              <span className="flex items-center gap-2.5">
                <LayoutGrid className="h-4 w-4 text-purple-400" />
                Dashboard
              </span>
              <ChevronDown
                className={cn('h-4 w-4 transition-transform duration-300', !expanded && '-rotate-90')}
              />
            </button>

            <AnimatePresence initial={false}>
              {expanded && (
                <motion.div
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: 'auto', opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  transition={{ duration: 0.25, ease: 'easeInOut' }}
                  className="overflow-hidden"
                >
                  <div className="space-y-0.5 pl-3 pt-1">
                    {DASHBOARD_ITEMS.map((item) => {
                      const Icon = itemIcon[item];
                      const active = activeTab === item;
                      return (
                        <button
                          key={item}
                          type="button"
                          onClick={() => onTabChange(item)}
                          className={cn(
                            'relative flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm transition-colors',
                            active
                              ? 'bg-[#8B5CF6]/10 font-medium text-purple-400'
                              : cn(tokens.textMuted, tokens.hover),
                          )}
                        >
                          {active && (
                            <motion.span
                              layoutId="active-indicator"
                              className="absolute left-0 top-1/2 h-5 w-0.5 -translate-y-1/2 rounded-full bg-purple-500"
                            />
                          )}
                          <Icon className="h-4 w-4" />
                          <Highlight text={item} query={searchQuery} />
                        </button>
                      );
                    })}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Primary accordion links */}
            <div className="pt-2">
              {ACCORDION_LINKS.map(({ label, icon: Icon }) => (
                <button
                  key={label}
                  type="button"
                  onClick={() => onTabChange(label)}
                  className={cn(
                    'flex w-full items-center justify-between rounded-lg px-3 py-2 text-sm transition-colors',
                    activeTab === label ? cn('font-medium', tokens.text) : tokens.textMuted,
                    tokens.hover,
                  )}
                >
                  <span className="flex items-center gap-2.5">
                    <Icon className="h-4 w-4" />
                    <Highlight text={label} query={searchQuery} />
                  </span>
                  <ChevronDown className="h-3.5 w-3.5 opacity-50" />
                </button>
              ))}
            </div>
          </nav>

          {/* Footer profile */}
          <div className={cn('border-t p-3', tokens.border)}>
            <button
              type="button"
              onClick={onProfileClick}
              className={cn(
                'flex w-full items-center gap-3 rounded-lg p-2 text-left transition-colors',
                tokens.hover,
              )}
            >
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-purple-500 to-cyan-400 text-sm font-semibold text-white">
                JC
              </span>
              <span className="min-w-0">
                <span className={cn('block truncate text-sm font-medium', tokens.text)}>John Carter</span>
                <span className={cn('block truncate text-xs', tokens.textMuted)}>Account settings</span>
              </span>
            </button>
          </div>
        </>
      )}
    </motion.aside>
  );
}

// ─── Chart cards ────────────────────────────────────────────────────────────────

function RevenueCard({
  tokens,
  data,
  totals,
  dateRange,
  onRangeChange,
}: {
  tokens: Tokens;
  data: RevenuePoint[];
  totals: RangeTotals;
  dateRange: DateRange;
  onRangeChange: (r: DateRange) => void;
}) {
  const [open, setOpen] = useState(false);

  return (
    <div className={cn('rounded-2xl border p-5', tokens.card, tokens.border)}>
      <div className="mb-6 flex items-start justify-between gap-4">
        <div>
          <p className={cn('text-sm', tokens.textMuted)}>Total Revenue</p>
          <div className="mt-1 flex items-center gap-3">
            <span className={cn('text-2xl font-semibold', tokens.text)}>{totals.revenue}</span>
            <TrendBadge delta={totals.revenueTrend} positive />
          </div>
        </div>

        {/* Interactive timeline dropdown */}
        <div className="relative">
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            className={cn(
              'flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors',
              tokens.border,
              tokens.text,
              tokens.hover,
            )}
          >
            {dateRange}
            <ChevronDown className={cn('h-3.5 w-3.5 transition-transform', open && 'rotate-180')} />
          </button>
          <AnimatePresence>
            {open && (
              <motion.ul
                initial={{ opacity: 0, y: -6, scale: 0.97 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -6, scale: 0.97 }}
                transition={{ duration: 0.16 }}
                className={cn(
                  'absolute right-0 z-20 mt-2 w-48 overflow-hidden rounded-xl border shadow-2xl',
                  tokens.card,
                  tokens.border,
                )}
              >
                {DATE_RANGES.map((r) => (
                  <li key={r}>
                    <button
                      type="button"
                      onClick={() => {
                        onRangeChange(r);
                        setOpen(false);
                      }}
                      className={cn(
                        'flex w-full items-center justify-between px-3 py-2 text-left text-xs transition-colors',
                        tokens.hover,
                        r === dateRange ? 'font-medium text-purple-400' : tokens.text,
                      )}
                    >
                      {r}
                      {r === dateRange && <span className="h-1.5 w-1.5 rounded-full bg-purple-500" />}
                    </button>
                  </li>
                ))}
              </motion.ul>
            )}
          </AnimatePresence>
        </div>
      </div>

      <div className="h-64 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={data} margin={{ top: 8, right: 8, left: -20, bottom: 0 }}>
            <defs>
              <linearGradient id="revFill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={ACCENT} stopOpacity={0.4} />
                <stop offset="100%" stopColor={ACCENT} stopOpacity={0} />
              </linearGradient>
              <linearGradient id="expFill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={ACCENT_CYAN} stopOpacity={0.35} />
                <stop offset="100%" stopColor={ACCENT_CYAN} stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 3" stroke={tokens.grid} vertical={false} />
            <XAxis dataKey="label" stroke={tokens.axis} fontSize={11} tickLine={false} axisLine={false} />
            <YAxis stroke={tokens.axis} fontSize={11} tickLine={false} axisLine={false} />
            <Tooltip
              content={({ active, label, payload }) => (
                <ChartTooltip
                  active={active}
                  label={label}
                  payload={payload as readonly TooltipEntry[] | undefined}
                  tokens={tokens}
                />
              )}
              cursor={{ stroke: ACCENT, strokeWidth: 1, strokeDasharray: '4 4' }}
            />
            <Area
              type="monotone"
              dataKey="revenue"
              name="Revenue"
              stroke={ACCENT}
              strokeWidth={2.5}
              fill="url(#revFill)"
              animationDuration={700}
            />
            <Area
              type="monotone"
              dataKey="expenses"
              name="Expenses"
              stroke={ACCENT_CYAN}
              strokeWidth={2.5}
              fill="url(#expFill)"
              animationDuration={700}
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

function ProfitCard({
  tokens,
  data,
  totals,
  onViewReport,
}: {
  tokens: Tokens;
  data: SeriesPoint[];
  totals: RangeTotals;
  onViewReport: () => void;
}) {
  return (
    <div className={cn('rounded-2xl border p-5', tokens.card, tokens.border)}>
      <p className={cn('text-sm', tokens.textMuted)}>Total Profit</p>
      <div className="mt-1 flex items-center gap-3">
        <span className={cn('text-xl font-semibold', tokens.text)}>{totals.profit}</span>
        <TrendBadge delta={totals.profitTrend} positive />
      </div>

      <div className="mt-4 h-32 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 4, right: 0, left: -28, bottom: 0 }}>
            <defs>
              <linearGradient id="barFill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={ACCENT} />
                <stop offset="100%" stopColor={ACCENT_CYAN} />
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 3" stroke={tokens.grid} vertical={false} />
            <XAxis dataKey="label" stroke={tokens.axis} fontSize={10} tickLine={false} axisLine={false} />
            <YAxis stroke={tokens.axis} fontSize={10} tickLine={false} axisLine={false} />
            <Tooltip
              content={({ active, label, payload }) => (
                <ChartTooltip
                  active={active}
                  label={label}
                  payload={payload as readonly TooltipEntry[] | undefined}
                  tokens={tokens}
                />
              )}
              cursor={{ fill: ACCENT, fillOpacity: 0.08 }}
            />
            <Bar dataKey="value" name="Profit" fill="url(#barFill)" radius={[8, 8, 8, 8]} barSize={16} animationDuration={700} />
          </BarChart>
        </ResponsiveContainer>
      </div>

      <button
        type="button"
        onClick={onViewReport}
        className="mt-3 text-xs font-medium text-purple-400 transition-colors hover:text-purple-300"
      >
        View report →
      </button>
    </div>
  );
}

function SessionsCard({
  tokens,
  data,
  totals,
}: {
  tokens: Tokens;
  data: SeriesPoint[];
  totals: RangeTotals;
}) {
  return (
    <div className={cn('rounded-2xl border p-5', tokens.card, tokens.border)}>
      <p className={cn('text-sm', tokens.textMuted)}>Total Sessions</p>
      <div className="mt-1 flex items-center gap-3">
        <span className={cn('text-xl font-semibold', tokens.text)}>{totals.sessions}</span>
        <TrendBadge delta={totals.sessionsTrend} positive />
      </div>

      <div className="mt-4 h-32 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 4, right: 8, left: -28, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke={tokens.grid} vertical={false} />
            <XAxis dataKey="label" stroke={tokens.axis} fontSize={10} tickLine={false} axisLine={false} />
            <YAxis stroke={tokens.axis} fontSize={10} tickLine={false} axisLine={false} />
            <Tooltip
              contentStyle={{
                backgroundColor: tokens.tooltipBg,
                border: `1px solid ${tokens.borderColor}`,
                borderRadius: 12,
                fontSize: 12,
              }}
              labelStyle={{ color: tokens.axis }}
              cursor={{ stroke: ACCENT, strokeWidth: 1, strokeDasharray: '4 4' }}
            />
            <Line
              type="monotone"
              dataKey="value"
              name="Sessions"
              stroke={ACCENT}
              strokeWidth={2.5}
              dot={{ r: 3, fill: ACCENT }}
              activeDot={{ r: 5, fill: ACCENT, stroke: '#fff', strokeWidth: 2 }}
              animationDuration={700}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

// ─── Create-report modal ─────────────────────────────────────────────────────────

function CreateReportModal({
  tokens,
  open,
  onClose,
  onGenerate,
}: {
  tokens: Tokens;
  open: boolean;
  onClose: () => void;
  onGenerate: (name: string, type: string) => void;
}) {
  const [name, setName] = useState('');
  const [type, setType] = useState('Revenue Summary');

  const handleGenerate = () => {
    onGenerate(name.trim() || 'Untitled Report', type);
    setName('');
    setType('Revenue Summary');
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.94, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.94, y: 12 }}
            transition={{ type: 'spring', stiffness: 260, damping: 25 }}
            onClick={(e) => e.stopPropagation()}
            className={cn('w-full max-w-md rounded-2xl border p-6 shadow-2xl', tokens.card, tokens.border)}
          >
            <div className="mb-5 flex items-center justify-between">
              <h3 className={cn('text-lg font-semibold', tokens.text)}>Create Report</h3>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close"
                className={cn('rounded-md p-1 transition-colors', tokens.textMuted, tokens.hover)}
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-4">
              <label className="block">
                <span className={cn('mb-1.5 block text-xs font-medium', tokens.textMuted)}>Report name</span>
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Q4 Growth Analysis"
                  className={cn(
                    'w-full rounded-lg border px-3 py-2 text-sm outline-none transition-all focus:ring-2 focus:ring-purple-500/50',
                    tokens.inputBg,
                    tokens.border,
                    tokens.text,
                  )}
                />
              </label>

              <label className="block">
                <span className={cn('mb-1.5 block text-xs font-medium', tokens.textMuted)}>Report type</span>
                <select
                  value={type}
                  onChange={(e) => setType(e.target.value)}
                  className={cn(
                    'w-full rounded-lg border px-3 py-2 text-sm outline-none transition-all focus:ring-2 focus:ring-purple-500/50',
                    tokens.inputBg,
                    tokens.border,
                    tokens.text,
                  )}
                >
                  <option>Revenue Summary</option>
                  <option>User Engagement</option>
                  <option>Session Breakdown</option>
                  <option>Model Run Export</option>
                </select>
              </label>
            </div>

            <div className="mt-6 flex justify-end gap-3">
              <button
                type="button"
                onClick={onClose}
                className={cn(
                  'rounded-lg border px-4 py-2 text-sm font-medium transition-colors',
                  tokens.border,
                  tokens.text,
                  tokens.hover,
                )}
              >
                Cancel
              </button>
              <motion.button
                type="button"
                whileHover={{ scale: 1.03 }}
                whileTap={{ scale: 0.97 }}
                onClick={handleGenerate}
                className="rounded-lg bg-purple-500 px-4 py-2 text-sm font-medium text-white shadow-lg shadow-purple-500/25 transition-colors hover:bg-purple-600"
              >
                Generate
              </motion.button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

// ─── Account settings drawer ─────────────────────────────────────────────────────

function AccountDrawer({
  tokens,
  open,
  onClose,
  reports,
}: {
  tokens: Tokens;
  open: boolean;
  onClose: () => void;
  reports: TransactionLog[];
}) {
  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm"
        >
          <motion.div
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ type: 'spring', stiffness: 260, damping: 30 }}
            onClick={(e) => e.stopPropagation()}
            className={cn('absolute right-0 top-0 flex h-full w-full max-w-sm flex-col border-l', tokens.card, tokens.border)}
          >
            <div className={cn('flex items-center justify-between border-b p-5', tokens.border)}>
              <h3 className={cn('text-lg font-semibold', tokens.text)}>Account Settings</h3>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close"
                className={cn('rounded-md p-1 transition-colors', tokens.textMuted, tokens.hover)}
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex items-center gap-3 p-5">
              <span className="flex h-12 w-12 items-center justify-center rounded-full bg-gradient-to-br from-purple-500 to-cyan-400 font-semibold text-white">
                JC
              </span>
              <div>
                <p className={cn('font-medium', tokens.text)}>John Carter</p>
                <p className={cn('text-sm', tokens.textMuted)}>john@dashdark.io</p>
              </div>
            </div>

            <div className="px-5">
              <p className={cn('mb-2 text-xs font-semibold uppercase tracking-wide', tokens.textMuted)}>
                Generated reports ({reports.length})
              </p>
              <div className="space-y-2 overflow-y-auto">
                {reports.length === 0 ? (
                  <p className={cn('text-sm', tokens.textSubtle)}>No reports generated yet.</p>
                ) : (
                  reports.map((r) => (
                    <div key={r.id} className={cn('rounded-lg border p-3', tokens.border, tokens.cardSoft)}>
                      <p className={cn('text-sm font-medium', tokens.text)}>{r.name}</p>
                      <p className={cn('text-xs', tokens.textMuted)}>
                        {r.type} · {r.createdAt}
                      </p>
                    </div>
                  ))
                )}
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

// ─── Root component ──────────────────────────────────────────────────────────────

/**
 * **Dashboard** — a fully interactive, single-page "Dashdark X" analytics demo.
 *
 * @architecture
 * A single client component owning all demo state. It is intentionally
 * self-theming: rather than relying on the global `@theme` tokens (which are
 * dark-only), it drives a local `theme` state through {@link useTokens} so the
 * light/dark slide-switch can flip the entire surface with a 300ms transition.
 *
 * State-driven mechanics (all wired to real UI):
 *  - `theme`            → light / dark palette swap
 *  - `activeTab`        → sidebar selection with animated active indicator
 *  - `searchQuery`      → live text highlighting across labels
 *  - `dateRange`        → swaps every chart's underlying dataset
 *  - `dropdownOpen`     → Export menu → toast on CSV/PDF
 *  - `createReportOpen` → modal that pushes a mock transaction log
 *  - `collapsibleExpanded` / `sidebarCollapsed` → Framer height/width springs
 *
 * @performance
 * Chart datasets are memoised per range; the tokens object is memoised per
 * theme so sub-components receive stable references between unrelated renders.
 */
export function Dashboard() {
  const [theme, setTheme] = useState<Theme>('dark');
  const [activeTab, setActiveTab] = useState('Reports');
  const [searchQuery, setSearchQuery] = useState('');
  const [dateRange, setDateRange] = useState<DateRange>('Jan 2024 - Dec 2024');
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [createReportOpen, setCreateReportOpen] = useState(false);
  const [collapsibleExpanded, setCollapsibleExpanded] = useState(true);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [reports, setReports] = useState<TransactionLog[]>([]);
  const [toast, setToast] = useState<ToastState | null>(null);

  const dark = theme === 'dark';
  const tokens = useTokens(dark);
  const dataset = useMemo(() => DATASETS[dateRange], [dateRange]);

  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const exportRef = useRef<HTMLDivElement>(null);
  const idCounter = useRef(0);

  /** Fire an auto-dismissing toast, replacing any in-flight one. */
  const pushToast = (message: string) => {
    if (toastTimer.current) clearTimeout(toastTimer.current);
    idCounter.current += 1;
    setToast({ id: idCounter.current, message });
    toastTimer.current = setTimeout(() => setToast(null), 2600);
  };

  useEffect(() => () => {
    if (toastTimer.current) clearTimeout(toastTimer.current);
  }, []);

  // Close the export dropdown on any outside click.
  useEffect(() => {
    if (!dropdownOpen) return;
    const handler = (e: MouseEvent) => {
      if (exportRef.current && !exportRef.current.contains(e.target as Node)) {
        setDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [dropdownOpen]);

  const handleExport = (format: ExportFormat) => {
    setDropdownOpen(false);
    pushToast(`Exporting data as ${format}...`);
  };

  const handleGenerateReport = (name: string, type: string) => {
    idCounter.current += 1;
    const entry: TransactionLog = {
      id: `rpt-${idCounter.current}`,
      name,
      type,
      createdAt: new Date().toLocaleString(),
    };
    setReports((prev) => [entry, ...prev]);
    setCreateReportOpen(false);
    pushToast(`Report "${name}" generated successfully.`);
  };

  const handleViewReport = () =>
    pushToast(`Report telemetry: ${dataset.totals.profit} profit across ${dateRange}.`);

  return (
    <div className={cn('flex h-screen w-full overflow-hidden font-sans transition-all duration-300', tokens.canvas)}>
      <Sidebar
        tokens={tokens}
        activeTab={activeTab}
        onTabChange={setActiveTab}
        searchQuery={searchQuery}
        onSearch={setSearchQuery}
        expanded={collapsibleExpanded}
        onToggleExpanded={() => setCollapsibleExpanded((v) => !v)}
        collapsed={sidebarCollapsed}
        onToggleCollapsed={() => setSidebarCollapsed((v) => !v)}
        onProfileClick={() => setAccountOpen(true)}
      />

      {/* Main column */}
      <div className="flex flex-1 flex-col overflow-hidden">
        {/* Top bar */}
        <header
          className={cn(
            'flex items-center justify-between gap-4 border-b px-6 py-4 transition-all duration-300',
            tokens.card,
            tokens.border,
          )}
        >
          <div>
            <h1 className={cn('text-lg font-semibold', tokens.text)}>
              <Highlight text={activeTab} query={searchQuery} />
            </h1>
            <p className={cn('text-xs', tokens.textMuted)}>Welcome back, John 👋</p>
          </div>

          <div className="flex items-center gap-3">
            {/* Mobile search */}
            <div className="relative hidden sm:block">
              <Search className={cn('pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2', tokens.textMuted)} />
              <input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search dashboard..."
                className={cn(
                  'w-44 rounded-lg border py-2 pl-9 pr-3 text-sm outline-none transition-all focus:w-56 focus:ring-2 focus:ring-purple-500/50',
                  tokens.inputBg,
                  tokens.border,
                  tokens.text,
                )}
              />
            </div>

            {/* Export dropdown */}
            <div className="relative" ref={exportRef}>
              <motion.button
                type="button"
                whileTap={{ scale: 0.96 }}
                onClick={() => setDropdownOpen((v) => !v)}
                className={cn(
                  'flex items-center gap-2 rounded-lg border px-3 py-2 text-sm font-medium transition-colors',
                  tokens.border,
                  tokens.text,
                  tokens.hover,
                )}
              >
                <Download className="h-4 w-4" />
                <span className="hidden sm:inline">Export Data</span>
                <ChevronDown className={cn('h-3.5 w-3.5 transition-transform', dropdownOpen && 'rotate-180')} />
              </motion.button>
              <AnimatePresence>
                {dropdownOpen && (
                  <motion.div
                    initial={{ opacity: 0, y: -6, scale: 0.97 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: -6, scale: 0.97 }}
                    transition={{ duration: 0.16 }}
                    className={cn('absolute right-0 z-30 mt-2 w-40 overflow-hidden rounded-xl border shadow-2xl', tokens.card, tokens.border)}
                  >
                    {(['CSV', 'PDF'] as ExportFormat[]).map((f) => (
                      <button
                        key={f}
                        type="button"
                        onClick={() => handleExport(f)}
                        className={cn('flex w-full items-center gap-2 px-3 py-2 text-left text-sm transition-colors', tokens.text, tokens.hover)}
                      >
                        <FileText className="h-4 w-4 text-purple-400" />
                        Export as {f}
                      </button>
                    ))}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {/* Create report */}
            <motion.button
              type="button"
              whileHover={{ scale: 1.03 }}
              whileTap={{ scale: 0.96 }}
              onClick={() => setCreateReportOpen(true)}
              className="flex items-center gap-2 rounded-lg bg-purple-500 px-3 py-2 text-sm font-medium text-white shadow-lg shadow-purple-500/25 transition-colors hover:bg-purple-600"
            >
              <Plus className="h-4 w-4" />
              <span className="hidden sm:inline">Create Report</span>
            </motion.button>

            {/* Notifications */}
            <button
              type="button"
              onClick={() => setAccountOpen(true)}
              className={cn('relative rounded-lg border p-2 transition-colors', tokens.border, tokens.text, tokens.hover)}
              aria-label="Notifications"
            >
              <Bell className="h-4 w-4" />
              {reports.length > 0 && (
                <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-purple-500 px-1 text-[10px] font-semibold text-white">
                  {reports.length}
                </span>
              )}
            </button>

            <ThemeToggle theme={theme} onToggle={() => setTheme(dark ? 'light' : 'dark')} />
          </div>
        </header>

        {/* Scrollable content */}
        <main className="flex-1 overflow-y-auto p-6">
          {/* KPI grid */}
          <motion.div
            initial="hidden"
            animate="visible"
            variants={{ hidden: {}, visible: { transition: { staggerChildren: 0.07 } } }}
            className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4"
          >
            {KPI_METRICS.map((kpi) => (
              <motion.div
                key={kpi.id}
                variants={{
                  hidden: { opacity: 0, y: 16 },
                  visible: { opacity: 1, y: 0, transition: { type: 'spring', stiffness: 120, damping: 25 } },
                }}
                className={cn('rounded-2xl border p-5 transition-all duration-300', tokens.card, tokens.border)}
              >
                <p className={cn('text-sm', tokens.textMuted)}>
                  <Highlight text={kpi.label} query={searchQuery} />
                </p>
                <div className="mt-2 flex items-end justify-between gap-2">
                  <span className={cn('text-2xl font-semibold', tokens.text)}>{kpi.value}</span>
                  <TrendBadge delta={kpi.delta} positive={kpi.positive} />
                </div>
              </motion.div>
            ))}
          </motion.div>

          {/* Analytics split */}
          <div className="mt-6 grid grid-cols-1 gap-4 lg:grid-cols-3">
            <div className="lg:col-span-2">
              <RevenueCard
                tokens={tokens}
                data={dataset.revenue}
                totals={dataset.totals}
                dateRange={dateRange}
                onRangeChange={setDateRange}
              />
            </div>
            <div className="flex flex-col gap-4">
              <ProfitCard tokens={tokens} data={dataset.profit} totals={dataset.totals} onViewReport={handleViewReport} />
              <SessionsCard tokens={tokens} data={dataset.sessions} totals={dataset.totals} />
            </div>
          </div>
        </main>
      </div>

      {/* Overlays */}
      <CreateReportModal
        tokens={tokens}
        open={createReportOpen}
        onClose={() => setCreateReportOpen(false)}
        onGenerate={handleGenerateReport}
      />
      <AccountDrawer tokens={tokens} open={accountOpen} onClose={() => setAccountOpen(false)} reports={reports} />

      {/* Toast */}
      <AnimatePresence>
        {toast && (
          <motion.div
            key={toast.id}
            initial={{ opacity: 0, y: 24, x: '-50%' }}
            animate={{ opacity: 1, y: 0, x: '-50%' }}
            exit={{ opacity: 0, y: 24, x: '-50%' }}
            transition={{ type: 'spring', stiffness: 220, damping: 24 }}
            className={cn(
              'fixed bottom-6 left-1/2 z-50 flex items-center gap-2 rounded-xl border px-4 py-3 text-sm shadow-2xl',
              tokens.card,
              tokens.border,
              tokens.text,
            )}
          >
            <span className="h-2 w-2 rounded-full bg-purple-500" />
            {toast.message}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
