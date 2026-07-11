'use client';

import { useMemo, useState, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Cell, Pie, PieChart, ResponsiveContainer } from 'recharts';
import { cn } from '@/utils/cn';

/**
 * @file insight-dashboard.tsx
 *
 * The Intelligence Dashboard Preview — a high-fidelity analytics workspace
 * mock rendered as the "Generate Insight" payload inside `InsightFlow`'s
 * pinned scroll sequence, and standalone at `/dashboard`. Structurally this
 * mirrors a real product surface: a nested sidebar (workspace agents +
 * grouped data pipelines), a stacked filter bar, an asymmetrical KPI grid
 * (metric stack + donut centerpiece), and a pipeline execution log table
 * with contextual row actions.
 *
 * @performance
 * All interaction here — collapsible sidebar groups, the row action menu —
 * is ordinary, infrequent React state driven by clicks, never the
 * "continuous state" (cursor/scroll) the workspace rule warns against. That
 * keeps this a cheap leaf `InsightFlow` can animate in/out with zero
 * additional re-render cost of its own.
 *
 * @hydration-safety
 * Every value rendered here (labels, mock rows, chart data) is a static
 * constant — no `Date`/`Math.random()` at render time — so there is no
 * server/client markup mismatch to guard against.
 */

// ─── Types ────────────────────────────────────────────────────────────────────

type SectionKey = 'agents' | 'pipelines';

interface WorkspaceAgent {
  id: string;
  label: string;
  dot: string;
}

interface DataPipelineGroup {
  id: string;
  label: string;
  items: string[];
}

interface KpiEntry {
  label: string;
  value: string;
  unit?: string;
  trend?: {
    direction: 'up' | 'down';
    text: string;
  };
}

interface PipelineLogRow {
  id: string;
  name: string;
  agent: string;
  uploadedDocs: number;
  inputTokens: number;
  outputTokens: number;
  accuracyValue: number;
  accuracyLabel: string;
  actionsSent: number;
}

// ─── Static mock data ─────────────────────────────────────────────────────────

const WORKSPACE_AGENTS: WorkspaceAgent[] = [
  { id: 'vector-engine', label: 'Vector Engine', dot: 'bg-sky-400' },
  { id: 'autopilot-agent', label: 'Autopilot Agent', dot: 'bg-violet-400' },
  { id: 'neural-parser', label: 'Neural Parser', dot: 'bg-amber-400' },
];

const DATA_PIPELINE_GROUPS: DataPipelineGroup[] = [
  {
    id: 'business-data',
    label: 'Business Data',
    items: ['Financial Records', 'Strategy Assets', 'Anomalies Log'],
  },
  {
    id: 'operations-data',
    label: 'Operations Data',
    items: ['Integrations', 'API Endpoints'],
  },
];

const KPI_STACK: KpiEntry[] = [
  { label: 'Ingested Documents', value: '251' },
  { label: 'Parsed Nodes', value: '38' },
  { label: 'Success Acceptance Rate', value: '15.1%' },
  {
    label: 'Total Actions Dispatched',
    value: '564',
    unit: 'actions',
    trend: { direction: 'down', text: 'Trending down by 5.2% this period' },
  },
];

const ACTIVE_RUNTIME_NODES = 168;

const RUNTIME_DATA: { name: string; value: number }[] = [
  { name: 'parallel', value: 118 },
  { name: 'queued', value: 50 },
];

const RUNTIME_COLORS = ['#67E8F9', '#1E3A8A'];

const ROW_ACTIONS = ['View pipeline', 'Export logs', 'Duplicate', 'Archive'];

const PIPELINE_LOGS: PipelineLogRow[] = [
  {
    id: 'fin-analytics',
    name: 'SP25_FIN_ANALYTICS - Financials',
    agent: 'Agent Vector v4',
    uploadedDocs: 0,
    inputTokens: 0,
    outputTokens: 0,
    accuracyValue: 0,
    accuracyLabel: '0%',
    actionsSent: 0,
  },
  {
    id: 'biz-intelligence',
    name: 'SP26_BIZ_INTELLIGENCE - Audit',
    agent: 'Autopilot Agent',
    uploadedDocs: 9,
    inputTokens: 30,
    outputTokens: 8,
    accuracyValue: 25,
    accuracyLabel: '25%',
    actionsSent: 13,
  },
  {
    id: 'ops-integration',
    name: 'SP26_OPS_INTEGRATION - Sync',
    agent: 'Neural Parser',
    uploadedDocs: 4,
    inputTokens: 30,
    outputTokens: 8,
    accuracyValue: 66.67,
    accuracyLabel: '66.67%',
    actionsSent: 19,
  },
  {
    id: 'logs-diagnostic',
    name: 'SP26_LOGS_DIAGNOSTIC - Trace',
    agent: 'Agent Vector v4',
    uploadedDocs: 28,
    inputTokens: 42,
    outputTokens: 24,
    accuracyValue: 100,
    accuracyLabel: '100%',
    actionsSent: 47,
  },
];

// ─── Sortable table config ────────────────────────────────────────────────────

/** Keys of {@link PipelineLogRow} the execution-log table can be sorted on. */
type SortKey = Exclude<keyof PipelineLogRow, 'id' | 'accuracyLabel'>;
type SortDir = 'asc' | 'desc';

interface LogColumn {
  key: SortKey;
  label: string;
  /** Numeric columns sort by magnitude and right-align; text columns collate. */
  numeric: boolean;
}

const LOG_COLUMNS: LogColumn[] = [
  { key: 'name', label: 'Pipeline Name', numeric: false },
  { key: 'agent', label: 'Agent Model', numeric: false },
  { key: 'uploadedDocs', label: 'Uploaded Docs', numeric: true },
  { key: 'inputTokens', label: 'Input Tokens', numeric: true },
  { key: 'outputTokens', label: 'Output Tokens', numeric: true },
  { key: 'accuracyValue', label: '% Accuracy', numeric: true },
  { key: 'actionsSent', label: 'Actions Sent', numeric: true },
];

// ─── Style helpers ────────────────────────────────────────────────────────────

/** Maps a raw accuracy percentage to the capsule badge palette that reads its severity. */
function accuracyBadgeClasses(value: number): string {
  if (value <= 0) return 'bg-red-500/10 text-red-400 border border-red-500/20';
  if (value < 50) return 'bg-orange-500/10 text-orange-400 border border-orange-500/20';
  if (value < 100) return 'bg-amber-500/10 text-amber-400 border border-amber-500/20';
  return 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20';
}

// ─── Icons (inline SVGs — no external icon dependency) ────────────────────────

function ChevronIcon({ open, className }: { open: boolean; className?: string }) {
  return (
    <motion.svg
      animate={{ rotate: open ? 180 : 0 }}
      transition={{ duration: 0.2 }}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={cn('h-3 w-3 shrink-0 text-muted', className)}
      aria-hidden
    >
      <path d="M6 9l6 6 6-6" />
    </motion.svg>
  );
}

function BackIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      className="h-3.5 w-3.5"
      aria-hidden
    >
      <path d="M15 18l-6-6 6-6" />
    </svg>
  );
}

function CogIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      className="h-4 w-4"
      aria-hidden
    >
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
    </svg>
  );
}

function PersonIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      className="h-3.5 w-3.5"
      aria-hidden
    >
      <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
      <circle cx="12" cy="7" r="4" />
    </svg>
  );
}

function AnalyticsIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      className="h-3.5 w-3.5"
      aria-hidden
    >
      <path d="M3 3v18h18" />
      <path d="M7 15l4-6 3 4 5-7" />
    </svg>
  );
}

// ─── Sidebar building blocks ────────────────────────────────────────────────────

/** Collapsible top-level nav group (e.g. "Workspace Agents") — height-animated reveal. */
function SidebarSection({
  label,
  isOpen,
  onToggle,
  children,
}: {
  label: string;
  isOpen: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  return (
    <div>
      <button
        onClick={onToggle}
        className="flex w-full items-center justify-between rounded-md px-2 py-1.5 text-[10px] font-semibold tracking-wider text-muted uppercase hover:text-foreground/80"
      >
        <span>{label}</span>
        <ChevronIcon open={isOpen} />
      </button>
      <AnimatePresence initial={false}>
        {isOpen && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.2, ease: 'easeInOut' }}
            className="overflow-hidden"
          >
            <div className="flex flex-col gap-0.5 pt-0.5 pb-2">{children}</div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/** Nested collapsible one level inside "Data Pipelines" (e.g. "Business Data"). */
function SidebarSubgroup({
  label,
  isOpen,
  onToggle,
  children,
}: {
  label: string;
  isOpen: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  return (
    <div className="pl-2">
      <button
        onClick={onToggle}
        className="flex w-full items-center gap-1.5 rounded-md px-2 py-1.5 text-left text-[11px] text-foreground/70 hover:bg-white/[0.04] hover:text-foreground"
      >
        <ChevronIcon open={isOpen} className="h-2.5 w-2.5" />
        {label}
      </button>
      <AnimatePresence initial={false}>
        {isOpen && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.18, ease: 'easeInOut' }}
            className="overflow-hidden"
          >
            <div className="flex flex-col gap-0.5 py-0.5 pl-4">{children}</div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/** Leaf nav item for a workspace agent — colored dot doubles as a mini status glyph. */
function SidebarLeaf({ label, dot }: { label: string; dot: string }) {
  return (
    <button className="flex items-center gap-2 rounded-md px-2 py-1.5 text-left text-[12px] text-muted hover:bg-white/[0.04] hover:text-foreground">
      <span className={cn('h-1.5 w-1.5 shrink-0 rounded-full', dot)} />
      {label}
    </button>
  );
}

/** Deepest-nested leaf item (data pipeline sub-entries) — plain bullet, no color coding. */
function SidebarSubLeaf({ label }: { label: string }) {
  return (
    <button className="flex items-center gap-2 rounded-md px-2 py-1 text-left text-[11px] text-muted hover:bg-white/[0.04] hover:text-foreground">
      <span className="h-1 w-1 shrink-0 rounded-full bg-muted/60" />
      {label}
    </button>
  );
}

// ─── Filter bar building block ───────────────────────────────────────────────────

/** Static filter select — visual only, mirrors the reference's bordered dropdown chips. */
function FilterPill({ label }: { label: string }) {
  return (
    <button className="flex shrink-0 items-center gap-1.5 rounded-md border border-border px-3 py-1.5 text-[11px] text-muted hover:border-accent/30 hover:text-foreground">
      {label}
      <ChevronIcon open={false} className="h-2.5 w-2.5" />
    </button>
  );
}

// ─── KPI stack card ───────────────────────────────────────────────────────────────

/** One card in the left-column metric stack; `flex-1` so all four share the row height evenly. */
function KpiCard({ entry }: { entry: KpiEntry }) {
  return (
    // Lighter glass tier than the panel — cards float slightly *above* the
    // window (subtle lift + cyan wash on hover) so there's a visible depth
    // hierarchy: scene → panel → card.
    <div className="flex flex-1 flex-col justify-center rounded-[10px] border border-white/[0.06] bg-white/[0.03] p-3 transition-all duration-[250ms] ease-out hover:-translate-y-0.5 hover:border-accent/20 hover:bg-accent/[0.05]">
      <p className="text-[10px] text-muted">{entry.label}</p>
      <p className="mt-1 font-mono text-xl font-semibold text-foreground">
        {entry.value}
        {entry.unit && <span className="ml-1 text-xs font-normal text-muted">{entry.unit}</span>}
      </p>
      {entry.trend && (
        <p
          className={cn(
            'mt-1.5 text-[10px]',
            entry.trend.direction === 'up' ? 'text-emerald-400' : 'text-red-500',
          )}
        >
          {entry.trend.direction === 'up' ? '↗' : '↘'} {entry.trend.text}
        </p>
      )}
    </div>
  );
}

// ─── Active Run-Times donut (Recharts) ───────────────────────────────────────────

/** Wide right-column card — a two-tone Recharts donut with the node count overlaid at its center. */
function ActiveRuntimesCard() {
  return (
    <div className="col-span-3 flex flex-col rounded-[10px] border border-white/[0.06] bg-white/[0.03] p-4 transition-all duration-[250ms] ease-out hover:border-accent/20 hover:bg-accent/[0.05]">
      <p className="text-[11px] font-medium text-foreground/90">Active Run-Times</p>
      <p className="text-[10px] text-muted">Nodes currently executing parallel workflows</p>

      <div className="relative mx-auto my-2 aspect-square w-full max-w-[168px] flex-1">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={RUNTIME_DATA}
              dataKey="value"
              innerRadius="72%"
              outerRadius="100%"
              startAngle={90}
              endAngle={450}
              paddingAngle={3}
              cornerRadius={8}
              stroke="none"
            >
              {RUNTIME_DATA.map((entry, i) => (
                <Cell key={entry.name} fill={RUNTIME_COLORS[i]} />
              ))}
            </Pie>
          </PieChart>
        </ResponsiveContainer>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <p className="font-mono text-2xl font-bold text-foreground">{ACTIVE_RUNTIME_NODES}</p>
          <p className="text-[10px] text-muted">active nodes</p>
        </div>
      </div>

      <p className="text-center text-[11px] text-emerald-400">↗ Trending up by 5.2% this period</p>
    </div>
  );
}

// ─── Pipeline logs table + row action menu ───────────────────────────────────────

/** Absolute-positioned contextual menu for a single table row's "⋯" trigger. */
function RowActionsMenu({
  rowId,
  openId,
  onToggle,
  onClose,
}: {
  rowId: string;
  openId: string | null;
  onToggle: (id: string) => void;
  onClose: () => void;
}) {
  const isOpen = openId === rowId;
  return (
    <div className="relative inline-block text-right">
      <button
        onClick={() => onToggle(rowId)}
        className="inline-flex h-6 w-6 items-center justify-center rounded-md border border-border text-muted hover:border-accent/30 hover:text-foreground"
        aria-label="Row actions"
      >
        ⋯
      </button>
      <AnimatePresence>
        {isOpen && (
          <>
            {/* Invisible backdrop — closes the menu on any outside click. */}
            <div className="fixed inset-0 z-20" onClick={onClose} />
            <motion.div
              initial={{ opacity: 0, y: -4, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -4, scale: 0.96 }}
              transition={{ duration: 0.15 }}
              className="absolute top-full right-0 z-30 mt-1 w-36 overflow-hidden rounded-md border border-border bg-background shadow-xl"
            >
              {ROW_ACTIONS.map((action) => (
                <button
                  key={action}
                  onClick={onClose}
                  className="block w-full px-3 py-2 text-left text-[11px] text-muted hover:bg-white/[0.05] hover:text-foreground"
                >
                  {action}
                </button>
              ))}
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </div>
  );
}

/** Clickable column header — cycles asc → desc → unsorted and shows the state glyph. */
function SortHeader({
  col,
  sort,
  onSort,
}: {
  col: LogColumn;
  sort: { key: SortKey; dir: SortDir } | null;
  onSort: (key: SortKey) => void;
}) {
  const active = sort?.key === col.key;
  return (
    <th className={cn('px-4 py-2.5', col.numeric && 'text-left')}>
      <button
        type="button"
        onClick={() => onSort(col.key)}
        className="group inline-flex items-center gap-1 font-mono text-[10px] font-medium text-muted uppercase transition-colors hover:text-foreground"
      >
        {col.label}
        <span
          className={cn(
            'text-[9px] leading-none transition',
            active ? 'text-accent opacity-100' : 'opacity-30 group-hover:opacity-70',
          )}
          aria-hidden
        >
          {active ? (sort.dir === 'asc' ? '↑' : '↓') : '↕'}
        </span>
      </button>
    </th>
  );
}

/**
 * "Pipeline execution details" table. Owns two pieces of local UI state — which
 * row's action menu is open, and the active column sort — both driven by clicks
 * (never continuous state), so this stays a cheap leaf. Sorting is a genuine
 * interaction (not a static screenshot), which is what earns the `/demo` route
 * the "live workspace" label; it works identically in every mount of the panel.
 */
function PipelineLogsTable() {
  const [openId, setOpenId] = useState<string | null>(null);
  const [sort, setSort] = useState<{ key: SortKey; dir: SortDir } | null>(null);

  // asc → desc → cleared, so a third click on the same column restores the
  // authored order. Switching columns always starts fresh at ascending.
  const toggleSort = (key: SortKey) =>
    setSort((prev) =>
      prev?.key !== key ? { key, dir: 'asc' } : prev.dir === 'asc' ? { key, dir: 'desc' } : null,
    );

  const rows = useMemo(() => {
    if (!sort) return PIPELINE_LOGS;
    const { key, dir } = sort;
    return [...PIPELINE_LOGS].sort((a, b) => {
      const av = a[key];
      const bv = b[key];
      const cmp =
        typeof av === 'number' && typeof bv === 'number'
          ? av - bv
          : String(av).localeCompare(String(bv));
      return dir === 'asc' ? cmp : -cmp;
    });
  }, [sort]);

  return (
    <div>
      <h5 className="mb-3 text-[12px] font-medium text-foreground/90">Pipeline execution details</h5>
      <div className="overflow-x-auto rounded-xl border border-border">
        <table className="w-full min-w-[720px] text-left">
          <thead>
            <tr className="border-b border-border bg-white/[0.02]">
              {LOG_COLUMNS.map((col) => (
                <SortHeader key={col.key} col={col} sort={sort} onSort={toggleSort} />
              ))}
              <th className="px-3 py-2.5 text-right font-mono text-[10px] font-medium text-muted">Actions</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row, i) => (
              <tr
                key={row.id}
                className={cn(
                  'transition-colors hover:bg-white/[0.03]',
                  i < rows.length - 1 && 'border-b border-border',
                )}
              >
                <td className="px-4 py-3 text-[12px] text-foreground/90">{row.name}</td>
                <td className="px-4 py-3 text-[12px] text-muted">{row.agent}</td>
                <td className="px-4 py-3 font-mono text-[12px] text-muted">{row.uploadedDocs}</td>
                <td className="px-4 py-3 font-mono text-[12px] text-muted">{row.inputTokens}</td>
                <td className="px-4 py-3 font-mono text-[12px] text-muted">{row.outputTokens}</td>
                <td className="px-4 py-3">
                  <span
                    className={cn(
                      'inline-flex rounded-full px-2 py-0.5 font-mono text-[10px]',
                      accuracyBadgeClasses(row.accuracyValue),
                    )}
                  >
                    {row.accuracyLabel}
                  </span>
                </td>
                <td className="px-4 py-3 font-mono text-[12px] text-muted">{row.actionsSent}</td>
                <td className="px-3 py-3 text-right">
                  <RowActionsMenu
                    rowId={row.id}
                    openId={openId}
                    onToggle={(id) => setOpenId((prev) => (prev === id ? null : id))}
                    onClose={() => setOpenId(null)}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ─── Component ──────────────────────────────────────────────────────────────────

/**
 * The Intelligence Dashboard Preview. Owns only local UI state — collapsible
 * sidebar groups, the open row-action menu, and the table's column sort — all
 * click-driven, never continuous, so it stays a cheap leaf. Used as the real,
 * self-contained workspace surface at `/dashboard` and `/demo`. (The scroll
 * narrative no longer mounts this component — it now shows a static image.)
 */
export function InsightDashboard() {
  const [openSections, setOpenSections] = useState<Record<SectionKey, boolean>>({
    agents: true,
    pipelines: true,
  });
  const [openSubgroups, setOpenSubgroups] = useState<Record<string, boolean>>({
    'business-data': true,
    'operations-data': true,
  });

  const toggleSection = (key: SectionKey) =>
    setOpenSections((prev) => ({ ...prev, [key]: !prev[key] }));
  const toggleSubgroup = (id: string) =>
    setOpenSubgroups((prev) => ({ ...prev, [id]: !prev[id] }));

  return (
    // ── Entrance (outer) ──
    // Scale + fade the whole window in when it scrolls into view rather than a
    // hard cut. In the pinned InsightFlow sequence this fires once on mount (the
    // stage is always on-screen) and the scroll-driven flip owns the reveal;
    // on the standalone /dashboard route this is the primary entrance.
    <motion.div
      initial={{ opacity: 0, scale: 0.96, y: 20 }}
      whileInView={{ opacity: 1, scale: 1, y: 0 }}
      transition={{ duration: 0.7, ease: [0.16, 1, 0.3, 1] }}
      viewport={{ once: true, amount: 0.3 }}
      className="h-full w-full"
    >
      {/* ── Ambient float (middle) ── */}
      {/* A slow, barely-perceptible vertical drift so the window reads as
          "floating" in the scene rather than docked to it. Isolated on its own
          node so its transform never fights the hover scale below. */}
      <motion.div
        animate={{ y: [0, -8, 0] }}
        transition={{ duration: 6, repeat: Infinity, ease: 'easeInOut' }}
        className="h-full w-full"
      >
        {/* ── Floating glass panel (inner) ── */}
        {/* Dark frosted glass (not an opaque card): a real blurred surface with
            a soft drop shadow for depth, a faint cyan edge + outer glow so it
            reads as lit by the same energy as the 3D scene behind it, and a
            restrained hover (subtle scale-up + intensified glow) to signal it is
            an interactive product surface. */}
        <motion.div
          whileHover={{
            scale: 1.01,
            boxShadow:
              '0 25px 70px rgba(0,0,0,0.6), 0 0 60px rgba(79,216,232,0.15), inset 0 1px 0 rgba(255,255,255,0.06)',
          }}
          transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
          style={{
            background: 'rgba(10, 14, 20, 0.72)',
            backdropFilter: 'blur(20px) saturate(140%)',
            WebkitBackdropFilter: 'blur(20px) saturate(140%)',
            border: '1px solid rgba(79, 216, 232, 0.15)',
            boxShadow:
              '0 20px 60px rgba(0,0,0,0.5), 0 0 40px rgba(79,216,232,0.08), inset 0 1px 0 rgba(255,255,255,0.06)',
          }}
          className="relative flex h-full w-full overflow-hidden rounded-2xl"
        >
      {/* ── Sidebar ── */}
      <aside className="hidden w-60 shrink-0 flex-col border-r border-border bg-white/[0.015] p-3 md:flex">
        {/* Workspace selector + settings */}
        <div className="flex items-center gap-1.5">
          <button className="flex flex-1 items-center justify-between gap-2 rounded-lg border border-border bg-white/[0.02] px-2.5 py-2 text-left hover:border-accent/30">
            <span className="flex items-center gap-2 overflow-hidden">
              <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-accent/15 text-[10px] font-bold text-accent">
                X
              </span>
              <span className="truncate text-[12px] font-medium text-foreground">Xai Workspace</span>
            </span>
            <ChevronIcon open={false} className="h-3.5 w-3.5 shrink-0" />
          </button>
          <button
            className="flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-lg border border-border p-2 text-muted hover:border-accent/30 hover:text-foreground"
            aria-label="Workspace settings"
          >
            <CogIcon />
          </button>
        </div>

        {/* Create pipeline pill */}
        <motion.button
          whileHover={{ scale: 1.01 }}
          whileTap={{ scale: 0.98 }}
          className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-full bg-accent/10 px-4 py-2.5 text-[12px] font-medium text-accent ring-1 ring-accent/25 hover:bg-accent/15"
        >
          <span className="text-sm leading-none">+</span> Create Pipeline
        </motion.button>

        {/* Active nav */}
        <button className="mt-4 flex items-center gap-2 rounded-lg bg-accent/10 px-3 py-2.5 text-[13px] font-medium text-accent ring-1 ring-accent/20">
          <AnalyticsIcon />
          Analytics
        </button>

        {/* Collapsible groups */}
        <nav className="mt-4 flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto border-t border-border/60 pt-3">
          <SidebarSection
            label="Workspace Agents"
            isOpen={openSections.agents}
            onToggle={() => toggleSection('agents')}
          >
            {WORKSPACE_AGENTS.map((agent) => (
              <SidebarLeaf key={agent.id} label={agent.label} dot={agent.dot} />
            ))}
          </SidebarSection>

          <SidebarSection
            label="Data Pipelines"
            isOpen={openSections.pipelines}
            onToggle={() => toggleSection('pipelines')}
          >
            {DATA_PIPELINE_GROUPS.map((group) => (
              <SidebarSubgroup
                key={group.id}
                label={group.label}
                isOpen={openSubgroups[group.id] ?? false}
                onToggle={() => toggleSubgroup(group.id)}
              >
                {group.items.map((item) => (
                  <SidebarSubLeaf key={item} label={item} />
                ))}
              </SidebarSubgroup>
            ))}
          </SidebarSection>
        </nav>

        {/* Bottom branding */}
        <div className="mt-2 flex shrink-0 items-center justify-between border-t border-border/60 pt-3">
          <span className="font-mono text-sm font-bold text-accent">Xai</span>
          <div className="flex items-center gap-1.5">
            <button
              className="flex h-7 w-7 items-center justify-center rounded-full border border-border text-[11px] text-muted hover:border-accent/30 hover:text-foreground"
              aria-label="Help"
            >
              ?
            </button>
            <button
              className="flex h-7 w-7 items-center justify-center rounded-full border border-border text-muted hover:border-accent/30 hover:text-foreground"
              aria-label="Profile"
            >
              <PersonIcon />
            </button>
          </div>
        </div>
      </aside>

      {/* ── Main content ── */}
      <div className="flex flex-1 flex-col overflow-hidden">
        {/* Top filter bar */}
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <button
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-border text-muted hover:border-accent/30 hover:text-foreground"
              aria-label="Back"
            >
              <BackIcon />
            </button>
            <div>
              <h4 className="font-display text-base font-semibold text-foreground sm:text-lg">Analytics</h4>
              <p className="text-[11px] text-muted">Workspace</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <FilterPill label="Pipeline Group" />
            <FilterPill label="Agent Model" />
            <FilterPill label="Processing Role" />
            <button className="flex shrink-0 items-center gap-1.5 rounded-md border border-border px-3 py-1.5 text-[11px] text-muted hover:border-accent/30 hover:text-foreground">
              <span aria-hidden>📅</span> Jan 20, 2026 – July 10, 2026
            </button>
            <button className="shrink-0 rounded-md px-2 py-1.5 text-[11px] text-muted hover:text-accent hover:underline">
              Reset filters
            </button>
          </div>
        </header>

        {/* Scrollable body — KPI grid + pipeline logs table */}
        <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-5">
          <div className="grid grid-cols-5 items-stretch gap-3">
            <div className="col-span-2 flex flex-col gap-2">
              {KPI_STACK.map((entry) => (
                <KpiCard key={entry.label} entry={entry} />
              ))}
            </div>
            <ActiveRuntimesCard />
          </div>

          <div className="mt-5">
            <PipelineLogsTable />
          </div>
        </div>
      </div>
        </motion.div>
      </motion.div>
    </motion.div>
  );
}
