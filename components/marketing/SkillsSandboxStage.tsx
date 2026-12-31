import React, { useMemo, useState } from 'react';
import clsx from 'clsx';
import { Code2, Eye, FileCode2, Minus, Plus, RotateCcw } from 'lucide-react';

type ShowcaseSkillId = 'html-tool' | 'react-manifest' | 'data-analyst' | 'sql-helper';
type StageView = 'preview' | 'source';
type ScenarioId = 'base' | 'best' | 'worst';
type SqlPlanFilter = 'all' | 'active' | 'trial';

interface SkillMeta {
  id: ShowcaseSkillId;
  label: string;
  shortLabel: string;
  category: string;
  sourceLabel: string;
}

const SHOWCASE_SKILLS: SkillMeta[] = [
  {
    id: 'html-tool',
    label: 'Interactive UI & Tool Builder',
    shortLabel: 'HTML Tool',
    category: 'Coding',
    sourceLabel: 'tip-split.html',
  },
  {
    id: 'react-manifest',
    label: 'Sandbox App Builder',
    shortLabel: 'React Manifest',
    category: 'Coding',
    sourceLabel: 'app.manifest.json',
  },
  {
    id: 'data-analyst',
    label: 'Data & Spreadsheet Analyst',
    shortLabel: 'Data & Sheets',
    category: 'Analysis',
    sourceLabel: 'runway-formulas.txt',
  },
  {
    id: 'sql-helper',
    label: 'SQL & Data Helper',
    shortLabel: 'SQL Simulation',
    category: 'Analysis',
    sourceLabel: 'cohort_summary.sql',
  },
];

const HTML_TOOL_SOURCE = `<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8" /><title>Bill Split</title></head>
<body>
  <input id="bill" type="range" min="20" max="300" value="84" />
  <input id="tip" type="range" min="0" max="30" value="18" />
  <output id="per-person">$33.04</output>
  <script>
    // Zero-CDN client state with try/catch persistence
  </script>
</body>
</html>`;

const MANIFEST_FILES: Record<'App.tsx' | 'components/CounterCard.tsx' | 'index.css', string> = {
  'App.tsx': `import { CounterCard } from './components/CounterCard';

export default function App() {
  return (
    <main className="min-h-screen p-6 bg-zinc-950 text-white">
      <CounterCard label="Sprint Velocity" initial={12} />
    </main>
  );
}`,
  'components/CounterCard.tsx': `import { useState } from 'react';

export function CounterCard({ label, initial }: { label: string; initial: number }) {
  const [count, setCount] = useState(initial);
  return (
    <button onClick={() => setCount((c) => c + 1)}>
      {label}: {count} pts
    </button>
  );
}`,
  'index.css': `/* Tailwind v4 CDN loaded automatically by sandbox */
:root { color-scheme: dark light; }`,
};

const SCENARIOS: Record<
  ScenarioId,
  {
    label: string;
    mrr: number;
    burn: number;
    cash: number;
    ltvCac: number;
    note: string;
  }
> = {
  base: {
    label: 'Base',
    mrr: 48000,
    burn: 62000,
    cash: 520000,
    ltvCac: 3.4,
    note: 'Steady 8% MoM growth with current hiring plan.',
  },
  best: {
    label: 'Best',
    mrr: 64000,
    burn: 58000,
    cash: 520000,
    ltvCac: 4.3,
    note: 'Higher annual conversions narrow net burn sharply.',
  },
  worst: {
    label: 'Worst',
    mrr: 36000,
    burn: 69000,
    cash: 520000,
    ltvCac: 2.2,
    note: 'Longer enterprise sales cycles compress runway.',
  },
};

const DATA_FORMULAS = `Inputs tab:  B2 = Starting Cash, B3 = Monthly Burn, B4 = MRR
Net Burn:    =MAX(0, Inputs!B3 - Inputs!B4)
Runway (mo): =IFERROR(Inputs!B2 / Net_Burn, "Cash-Flow Positive")
Lookup MRR:  =IFERROR(XLOOKUP(A2, Cohort!A:A, Cohort!D:D, 0), 0)`;

const SQL_SAMPLE_ROWS = [
  { team: 'Northstar Ops', plan: 'active', seats: 18, mrr: 1440 },
  { team: 'Harbor Labs', plan: 'trial', seats: 6, mrr: 0 },
  { team: 'Kite Studio', plan: 'active', seats: 11, mrr: 880 },
  { team: 'Fieldwork Co', plan: 'trial', seats: 9, mrr: 0 },
] as const;

const SQL_SOURCE = `WITH filtered AS (
  SELECT team_name, plan_status, seats, mrr_usd
  FROM workspace_accounts
  WHERE plan_status IN ('active', 'trial')
)
SELECT team_name, plan_status, seats, mrr_usd
FROM filtered
ORDER BY mrr_usd DESC, seats DESC;`;

export const SkillsSandboxStage: React.FC = () => {
  const [activeSkillId, setActiveSkillId] = useState<ShowcaseSkillId>('html-tool');
  const [view, setView] = useState<StageView>('preview');

  // HTML Tool live calculator state
  const [bill, setBill] = useState(84);
  const [tipPct, setTipPct] = useState(18);
  const [splitCount, setSplitCount] = useState(3);

  // React manifest live preview state
  const [manifestFile, setManifestFile] = useState<keyof typeof MANIFEST_FILES>('App.tsx');
  const [velocityCount, setVelocityCount] = useState(12);

  // Data Analyst scenario state
  const [scenario, setScenario] = useState<ScenarioId>('base');

  // SQL simulation state
  const [planFilter, setPlanFilter] = useState<SqlPlanFilter>('all');

  const activeSkill = SHOWCASE_SKILLS.find((s) => s.id === activeSkillId) ?? SHOWCASE_SKILLS[0];

  const tipAmount = bill * (tipPct / 100);
  const totalAmount = bill + tipAmount;
  const perPerson = totalAmount / splitCount;

  const activeScenario = SCENARIOS[scenario];
  const netBurn = Math.max(0, activeScenario.burn - activeScenario.mrr);
  const runwayMonths = netBurn > 0 ? Math.round(activeScenario.cash / netBurn) : null;
  const burnRatioPct = Math.min(100, Math.round((activeScenario.mrr / activeScenario.burn) * 100));

  const filteredSqlRows = useMemo(() => {
    const base =
      planFilter === 'all'
        ? SQL_SAMPLE_ROWS
        : SQL_SAMPLE_ROWS.filter((row) => row.plan === planFilter);
    return [...base].sort((a, b) => b.mrr - a.mrr || b.seats - a.seats);
  }, [planFilter]);

  const filteredMrr = filteredSqlRows.reduce((sum, row) => sum + row.mrr, 0);

  return (
    <div className="space-y-3.5 animate-in fade-in slide-in-from-bottom-1 duration-200 motion-reduce:animate-none">
      {/* Skill Selector + Preview/Source Switch */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div
          role="group"
          aria-label="Choose a built-in sandbox skill"
          className="flex items-center gap-1 overflow-x-auto rounded-md border border-white/10 bg-[#12141a] p-0.5 no-scrollbar max-w-full"
        >
          {SHOWCASE_SKILLS.map((skill) => {
            const isSelected = skill.id === activeSkillId;
            return (
              <button
                key={skill.id}
                type="button"
                onClick={() => setActiveSkillId(skill.id)}
                className={clsx(
                  'min-h-[40px] sm:min-h-0 px-2.5 py-1 rounded text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#34d399]',
                  isSelected
                    ? 'bg-white/15 text-white'
                    : 'text-zinc-400 hover:text-zinc-200'
                )}
              >
                {skill.shortLabel}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-1 rounded-md border border-white/10 bg-[#12141a] p-0.5 shrink-0">
          <button
            type="button"
            onClick={() => setView('preview')}
            className={clsx(
              'min-h-[40px] sm:min-h-0 inline-flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-medium whitespace-nowrap transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#34d399]',
              view === 'preview' ? 'bg-white/15 text-white' : 'text-zinc-400 hover:text-zinc-200'
            )}
          >
            <Eye size={12} aria-hidden="true" />
            <span>Live Preview</span>
          </button>
          <button
            type="button"
            onClick={() => setView('source')}
            className={clsx(
              'min-h-[40px] sm:min-h-0 inline-flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-medium whitespace-nowrap transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#34d399]',
              view === 'source' ? 'bg-white/15 text-white' : 'text-zinc-400 hover:text-zinc-200'
            )}
          >
            <Code2 size={12} aria-hidden="true" />
            <span>Source</span>
          </button>
        </div>
      </div>

      {/* Unboxed quiet skill metadata */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-400">
        <span>
          <span className="font-medium text-zinc-200">{activeSkill.label}</span>
          <span aria-hidden="true"> · </span>
          <span>{activeSkill.category}</span>
        </span>
        <span className="font-mono text-zinc-400">{activeSkill.sourceLabel}</span>
      </div>

      {/* Stage Output */}
      {view === 'preview' ? (
        <div className="rounded-xl border border-white/10 bg-[#12141a] p-4">
          {activeSkillId === 'html-tool' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                <label className="block space-y-1.5 text-xs">
                  <span className="flex items-center justify-between text-zinc-400">
                    <span>Bill</span>
                    <span className="font-mono tabular-nums text-white">${bill}</span>
                  </span>
                  <input
                    type="range"
                    min={20}
                    max={300}
                    step={2}
                    value={bill}
                    onChange={(e) => setBill(Number(e.target.value))}
                    className="w-full accent-[#34d399]"
                  />
                </label>
                <label className="block space-y-1.5 text-xs">
                  <span className="flex items-center justify-between text-zinc-400">
                    <span>Tip</span>
                    <span className="font-mono tabular-nums text-white">{tipPct}%</span>
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={30}
                    step={1}
                    value={tipPct}
                    onChange={(e) => setTipPct(Number(e.target.value))}
                    className="w-full accent-[#34d399]"
                  />
                </label>
                <label className="block space-y-1.5 text-xs">
                  <span className="flex items-center justify-between text-zinc-400">
                    <span>People</span>
                    <span className="font-mono tabular-nums text-white">{splitCount}</span>
                  </span>
                  <input
                    type="range"
                    min={1}
                    max={8}
                    step={1}
                    value={splitCount}
                    onChange={(e) => setSplitCount(Number(e.target.value))}
                    className="w-full accent-[#34d399]"
                  />
                </label>
              </div>

              <div className="grid grid-cols-3 gap-3 pt-3 border-t border-white/10">
                <div>
                  <p className="text-[11px] text-zinc-400">Tip</p>
                  <p className="mt-1 font-mono tabular-nums text-base sm:text-lg font-semibold text-zinc-200">
                    ${tipAmount.toFixed(2)}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-zinc-400">Total</p>
                  <p className="mt-1 font-mono tabular-nums text-base sm:text-lg font-semibold text-white">
                    ${totalAmount.toFixed(2)}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-zinc-400">Per person</p>
                  <p className="mt-1 font-mono tabular-nums text-base sm:text-lg font-semibold text-[#34d399]">
                    ${perPerson.toFixed(2)}
                  </p>
                </div>
              </div>
            </div>
          )}

          {activeSkillId === 'react-manifest' && (
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-center">
              <div className="sm:col-span-5 space-y-1 border-b sm:border-b-0 sm:border-r border-white/10 pb-3 sm:pb-0 sm:pr-4">
                <p className="text-[11px] font-medium text-zinc-400 mb-2">Manifest files (3)</p>
                {(Object.keys(MANIFEST_FILES) as Array<keyof typeof MANIFEST_FILES>).map((path) => (
                  <button
                    key={path}
                    type="button"
                    onClick={() => {
                      setManifestFile(path);
                      setView('source');
                    }}
                    className={clsx(
                      'w-full min-h-[36px] sm:min-h-0 flex items-center gap-2 rounded-md px-2 py-1.5 text-left font-mono text-[11px] transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#34d399]',
                      manifestFile === path
                        ? 'bg-white/10 text-white'
                        : 'text-zinc-400 hover:bg-white/[0.04] hover:text-zinc-200'
                    )}
                  >
                    <FileCode2 size={13} className="shrink-0 text-[#34d399]" aria-hidden="true" />
                    <span className="truncate">{path}</span>
                  </button>
                ))}
              </div>

              <div className="sm:col-span-7 flex flex-col items-start justify-between gap-3">
                <div>
                  <p className="text-[11px] text-zinc-400">Live React 19 Counter</p>
                  <p className="mt-1 font-mono tabular-nums text-2xl font-semibold text-white">
                    {velocityCount} <span className="text-sm font-normal text-zinc-400">pts</span>
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setVelocityCount((c) => Math.max(0, c - 1))}
                    className="min-h-[40px] sm:min-h-0 inline-flex items-center gap-1 rounded-md border border-white/15 px-2.5 py-1.5 text-xs font-medium text-zinc-200 hover:bg-white/[0.06] transition-colors"
                  >
                    <Minus size={13} aria-hidden="true" />
                    <span>Remove</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setVelocityCount((c) => c + 1)}
                    className="min-h-[40px] sm:min-h-0 inline-flex items-center gap-1 rounded-md bg-[#34d399] px-3 py-1.5 text-xs font-semibold text-[#062218] hover:opacity-90 transition-opacity"
                  >
                    <Plus size={13} aria-hidden="true" />
                    <span>Add point</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setVelocityCount(12)}
                    className="min-h-[40px] sm:min-h-0 inline-flex items-center gap-1 rounded-md px-2 py-1.5 text-xs text-zinc-400 hover:text-white transition-colors"
                    aria-label="Reset counter"
                  >
                    <RotateCcw size={13} aria-hidden="true" />
                  </button>
                </div>
              </div>
            </div>
          )}

          {activeSkillId === 'data-analyst' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1 rounded-md border border-white/10 bg-[#0d0f14] p-0.5">
                  {(['base', 'best', 'worst'] as const).map((id) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setScenario(id)}
                      className={clsx(
                        'min-h-[36px] sm:min-h-0 px-2.5 py-1 rounded text-[11px] font-medium whitespace-nowrap transition-colors',
                        scenario === id
                          ? 'bg-white/15 text-white'
                          : 'text-zinc-400 hover:text-zinc-200'
                      )}
                    >
                      {SCENARIOS[id].label}
                    </button>
                  ))}
                </div>
                <span className="text-[11px] text-zinc-400">Cash $520k · Monthly model</span>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <p className="text-[11px] text-zinc-400">MRR</p>
                  <p className="mt-1 font-mono tabular-nums text-base sm:text-lg font-semibold text-white">
                    ${(activeScenario.mrr / 1000).toFixed(0)}k
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-zinc-400">Runway</p>
                  <p className="mt-1 font-mono tabular-nums text-base sm:text-lg font-semibold text-[#34d399]">
                    {runwayMonths === null ? 'Profitable' : `${runwayMonths} mo`}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-zinc-400">LTV : CAC</p>
                  <p className="mt-1 font-mono tabular-nums text-base sm:text-lg font-semibold text-zinc-200">
                    {activeScenario.ltvCac.toFixed(1)}x
                  </p>
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px] text-zinc-400">
                  <span>Burn coverage</span>
                  <span className="font-mono tabular-nums text-zinc-200">{burnRatioPct}%</span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-white/10">
                  <div
                    className="h-full rounded-full bg-[#34d399] transition-transform duration-200 origin-left"
                    style={{ transform: `scaleX(${burnRatioPct / 100})` }}
                  />
                </div>
                <p className="text-[11px] text-zinc-400">{activeScenario.note}</p>
              </div>
            </div>
          )}

          {activeSkillId === 'sql-helper' && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1 rounded-md border border-white/10 bg-[#0d0f14] p-0.5">
                  {(['all', 'active', 'trial'] as const).map((filter) => (
                    <button
                      key={filter}
                      type="button"
                      onClick={() => setPlanFilter(filter)}
                      className={clsx(
                        'min-h-[36px] sm:min-h-0 px-2.5 py-1 rounded text-[11px] font-medium capitalize whitespace-nowrap transition-colors',
                        planFilter === filter
                          ? 'bg-white/15 text-white'
                          : 'text-zinc-400 hover:text-zinc-200'
                      )}
                    >
                      {filter}
                    </button>
                  ))}
                </div>
                <span className="font-mono tabular-nums text-[11px] text-zinc-300">
                  {filteredSqlRows.length} rows · ${filteredMrr.toLocaleString()} MRR
                </span>
              </div>

              <div className="overflow-x-auto custom-scrollbar">
                <table className="w-full min-w-[300px] text-left text-xs">
                  <thead className="border-b border-white/10 text-zinc-400">
                    <tr>
                      <th className="py-1.5 pr-3 font-medium">Team</th>
                      <th className="py-1.5 px-3 font-medium">Plan</th>
                      <th className="py-1.5 px-3 font-medium text-right">Seats</th>
                      <th className="py-1.5 pl-3 font-medium text-right">MRR</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.06]">
                    {filteredSqlRows.map((row) => (
                      <tr key={row.team}>
                        <td className="py-1.5 pr-3 font-medium text-white">{row.team}</td>
                        <td className="py-1.5 px-3 capitalize text-zinc-400">{row.plan}</td>
                        <td className="py-1.5 px-3 text-right font-mono tabular-nums text-zinc-300">
                          {row.seats}
                        </td>
                        <td className="py-1.5 pl-3 text-right font-mono tabular-nums text-[#34d399]">
                          ${row.mrr.toLocaleString()}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="rounded-xl border border-white/10 bg-[#0d0f14] p-3.5 overflow-x-auto space-y-2.5">
          {activeSkillId === 'react-manifest' && (
            <div className="flex flex-wrap items-center gap-1 border-b border-white/10 pb-2">
              {(Object.keys(MANIFEST_FILES) as Array<keyof typeof MANIFEST_FILES>).map((path) => (
                <button
                  key={path}
                  type="button"
                  onClick={() => setManifestFile(path)}
                  className={clsx(
                    'min-h-[34px] sm:min-h-0 rounded px-2 py-1 font-mono text-[11px] whitespace-nowrap transition-colors',
                    manifestFile === path
                      ? 'bg-white/15 text-white'
                      : 'text-zinc-400 hover:text-zinc-200'
                  )}
                >
                  {path}
                </button>
              ))}
            </div>
          )}
          <pre className="font-mono text-[11px] leading-relaxed text-zinc-300">
            <code>
              {activeSkillId === 'html-tool'
                ? HTML_TOOL_SOURCE
                : activeSkillId === 'react-manifest'
                  ? MANIFEST_FILES[manifestFile]
                  : activeSkillId === 'data-analyst'
                    ? DATA_FORMULAS
                    : SQL_SOURCE}
            </code>
          </pre>
        </div>
      )}
    </div>
  );
};

export default SkillsSandboxStage;
