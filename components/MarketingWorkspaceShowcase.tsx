import React, { useEffect, useRef, useState } from 'react';
import clsx from 'clsx';
import {
  Brain,
  Code2,
  Eye,
  FileSpreadsheet,
  Globe,
  Layers,
  Mic,
  MicOff,
  SlidersHorizontal,
} from 'lucide-react';
import heroWorkspaceVisual from '../src/assets/images/hero_wesai_workspace_1798444393886.jpg';
import SkillsSandboxStage from './marketing/SkillsSandboxStage';

type WorkflowMode = 'skills' | 'chat' | 'artifacts' | 'docs' | 'voice';
type ChatSubMode = 'fast' | 'think' | 'search';
type ArtifactView = 'preview' | 'code';
type DocSampleId = 'audit' | 'sheet';
type VoicePanelTab = 'live' | 'memory';

const CHAT_PRESETS: Record<
  ChatSubMode,
  {
    label: string;
    routeLabel: string;
    prompt: string;
    trace?: string;
    answer: string;
    citations?: Array<{ title: string; domain: string }>;
  }
> = {
  fast: {
    label: 'Fast',
    routeLabel: 'Auto fallback · Low latency',
    prompt: 'Summarize the Redis connection pool timeout rule for Node 22 workers.',
    answer:
      'Set connectTimeout to 3000ms and enable lazyConnect so startup probes do not fail while cache replicas warm up. Pair with a maxRetriesPerRequest bound of 2 to surface upstream stalls early.',
  },
  think: {
    label: 'Think',
    routeLabel: 'Deep reasoning · Thinking budget',
    prompt: 'Compare optimistic UI writes vs transactional outbox for collaborative threads.',
    trace:
      'Evaluating write latency, offline retry ordering, and Firestore rule guarantees across single-user vs shared links.',
    answer:
      'Use optimistic state locally paired with idempotent document IDs for thread creation, and reserve transactional batching for artifact version snapshots where sequence order matters.',
  },
  search: {
    label: 'Search',
    routeLabel: 'Web grounding · Live citations',
    prompt: 'What HTML meta tag and sitemap format does Google Search Console verify?',
    answer:
      'Place a single google-site-verification meta tag inside <head> on the canonical homepage and serve a UTF-8 XML urlset sitemap listing public indexable routes.',
    citations: [
      { title: 'Verify your site ownership', domain: 'support.google.com' },
      { title: 'Build and submit a sitemap', domain: 'developers.google.com' },
    ],
  },
};

const ARTIFACT_SNIPPET = `export function calculateTokenRunRate(dailyPrompts: number, avgTokens: number) {
  const monthlyPrompts = dailyPrompts * 30;
  const totalTokens = monthlyPrompts * avgTokens;
  return {
    monthlyPrompts,
    totalTokens,
    estimatedMegabytes: Number(((totalTokens * 4) / 1_000_000).toFixed(2)),
  };
}`;

export const MarketingWorkspaceShowcase: React.FC = () => {
  const [mode, setMode] = useState<WorkflowMode>('skills');
  const [chatSubMode, setChatSubMode] = useState<ChatSubMode>('think');
  const [artifactView, setArtifactView] = useState<ArtifactView>('preview');
  const [dailyPrompts, setDailyPrompts] = useState<number>(40);
  const [avgTokens, setAvgTokens] = useState<number>(1800);
  const [docSample, setDocSample] = useState<DocSampleId>('audit');
  const [voiceTab, setVoiceTab] = useState<VoicePanelTab>('live');
  const [voiceMuted, setVoiceMuted] = useState<boolean>(false);
  const [activeSkills, setActiveSkills] = useState<string[]>([
    'Concise engineering prose',
    'Strict TypeScript types',
  ]);
  const [heroImgFailed, setHeroImgFailed] = useState<boolean>(false);

  const stageRef = useRef<HTMLDivElement>(null);
  const rafRef = useRef<number | null>(null);
  const tiltEnabledRef = useRef<boolean>(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    const finePointer = window.matchMedia('(pointer: fine)');
    const sync = () => {
      tiltEnabledRef.current = !reduced.matches && finePointer.matches;
      if (!tiltEnabledRef.current && stageRef.current) {
        stageRef.current.style.transform = '';
      }
    };
    sync();
    reduced.addEventListener?.('change', sync);
    finePointer.addEventListener?.('change', sync);
    return () => {
      reduced.removeEventListener?.('change', sync);
      finePointer.removeEventListener?.('change', sync);
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, []);

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!tiltEnabledRef.current || e.pointerType !== 'mouse' || !stageRef.current) return;
    // Skip tilt when actively interacting with range sliders or inputs
    if ((e.target as HTMLElement)?.closest('input, button, a')) return;
    const rect = stageRef.current.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / Math.max(1, rect.width) - 0.5;
    const ny = (e.clientY - rect.top) / Math.max(1, rect.height) - 0.5;
    const rotateY = nx * 4.5;
    const rotateX = ny * -3.5;

    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    rafRef.current = requestAnimationFrame(() => {
      if (!stageRef.current) return;
      stageRef.current.style.transform = `perspective(1200px) rotateX(${rotateX.toFixed(2)}deg) rotateY(${rotateY.toFixed(2)}deg) translate3d(0, -2px, 0)`;
    });
  };

  const handlePointerLeave = () => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (stageRef.current) {
      stageRef.current.style.transform = 'perspective(1200px) rotateX(0deg) rotateY(0deg) translate3d(0, 0, 0)';
    }
  };

  const activeChat = CHAT_PRESETS[chatSubMode];
  const monthlyTokens = dailyPrompts * 30 * avgTokens;
  const estimatedPayloadMb = ((monthlyTokens * 4) / 1_000_000).toFixed(1);

  const toggleSkill = (skill: string) => {
    setActiveSkills((prev) =>
      prev.includes(skill) ? prev.filter((item) => item !== skill) : [...prev, skill]
    );
  };

  return (
    <div
      ref={stageRef}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      className="flex-1 flex flex-col rounded-2xl border border-zinc-800/90 bg-[#0a0b0e] text-zinc-100 shadow-xl overflow-hidden transition-transform duration-200 ease-out will-change-transform motion-reduce:transition-none motion-reduce:transform-none"
    >
      {/* Bespoke Obsidian Architectural Header Strip */}
      <div className="relative h-28 sm:h-32 w-full overflow-hidden border-b border-white/10 bg-gradient-to-br from-[#0f1715] via-[#0a0b0e] to-[#0d1117]">
        {!heroImgFailed ? (
          <img
            src={heroWorkspaceVisual}
            alt="WesAI precision obsidian architectural glass geometry"
            referrerPolicy="no-referrer"
            onError={() => setHeroImgFailed(true)}
            className="h-full w-full object-cover opacity-85"
          />
        ) : (
          <div
            aria-hidden="true"
            className="h-full w-full bg-[radial-gradient(circle_at_25%_30%,rgba(52,211,153,0.18),transparent_55%),radial-gradient(circle_at_80%_70%,rgba(34,211,238,0.14),transparent_50%)]"
          />
        )}
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-t from-[#0a0b0e] via-[#0a0b0e]/45 to-transparent"
        />
        <div className="absolute inset-x-0 bottom-0 flex items-center justify-between gap-3 px-4 sm:px-5 pb-3">
          <div className="flex items-center gap-2.5 text-xs text-zinc-300">
            <span className="font-semibold text-white">WesAI Workspace</span>
            <span aria-hidden="true" className="text-zinc-500">
              /
            </span>
            <span className="font-mono text-[11px] text-zinc-400 whitespace-nowrap">
              Interactive Preview
            </span>
          </div>
          <span className="font-mono tabular-nums text-[11px] text-zinc-400 whitespace-nowrap">
            5 Modes · 14 Skills
          </span>
        </div>
      </div>

      {/* Mode Switcher Bar */}
      <div className="px-4 sm:px-5 pt-4">
        <div
          role="tablist"
          aria-label="WesAI interactive workflow modes"
          className="flex items-center gap-1 overflow-x-auto rounded-lg border border-white/10 bg-[#12141a] p-1 no-scrollbar"
        >
          {(
            [
              { id: 'skills', label: 'Skills & Sandbox', icon: Layers },
              { id: 'chat', label: 'Chat & Search', icon: Globe },
              { id: 'artifacts', label: 'HTML & Code', icon: Code2 },
              { id: 'docs', label: 'Docs & Sheets', icon: FileSpreadsheet },
              { id: 'voice', label: 'Voice & Memory', icon: Mic },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const isActive = mode === item.id;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => setMode(item.id)}
                className={clsx(
                  'min-h-[44px] sm:min-h-0 inline-flex flex-1 min-w-fit items-center justify-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#34d399]',
                  isActive
                    ? 'bg-white text-[#0a0b0e] shadow-sm'
                    : 'text-zinc-400 hover:text-white hover:bg-white/[0.04]'
                )}
              >
                <Icon size={13} aria-hidden="true" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Interactive Stage Body */}
      <div className="flex-1 p-4 sm:p-5 flex flex-col justify-between gap-4">
        {mode === 'skills' && <SkillsSandboxStage />}

        {mode === 'chat' && (
          <div className="space-y-3.5 animate-in fade-in slide-in-from-bottom-1 duration-200 motion-reduce:animate-none">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1 rounded-md border border-white/10 bg-[#12141a] p-0.5">
                {(['fast', 'think', 'search'] as const).map((sub) => (
                  <button
                    key={sub}
                    type="button"
                    onClick={() => setChatSubMode(sub)}
                    className={clsx(
                      'min-h-[40px] sm:min-h-0 px-2.5 py-1 rounded text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors',
                      chatSubMode === sub
                        ? 'bg-white/15 text-white'
                        : 'text-zinc-400 hover:text-zinc-200'
                    )}
                  >
                    {CHAT_PRESETS[sub].label}
                  </button>
                ))}
              </div>
              <span className="font-mono text-[11px] text-zinc-400">{activeChat.routeLabel}</span>
            </div>

            <div className="rounded-xl border border-white/10 bg-[#12141a] p-3.5 text-xs text-zinc-300">
              <p className="text-[11px] font-mono text-zinc-500">Prompt</p>
              <p className="mt-1 text-white font-medium leading-relaxed">{activeChat.prompt}</p>
            </div>

            <div className="rounded-xl border border-white/10 bg-[#0e1015] p-3.5 space-y-2.5">
              {activeChat.trace && (
                <div className="rounded-lg border border-white/[0.08] bg-white/[0.03] px-3 py-2 text-[11px] text-zinc-400 flex items-start gap-2">
                  <Brain size={13} className="mt-0.5 shrink-0 text-[#34d399]" aria-hidden="true" />
                  <span>{activeChat.trace}</span>
                </div>
              )}
              <p className="text-xs sm:text-[13px] text-zinc-200 leading-relaxed">
                {activeChat.answer}
              </p>
              {activeChat.citations && (
                <div className="pt-2 border-t border-white/[0.08] flex flex-wrap gap-3 text-[11px]">
                  {activeChat.citations.map((cite) => (
                    <span key={cite.title} className="text-zinc-400">
                      <span className="text-[#34d399] font-medium">{cite.title}</span>
                      <span className="text-zinc-600"> · {cite.domain}</span>
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {mode === 'artifacts' && (
          <div className="space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-medium text-zinc-300">
                Token Run-Rate Utility · Split Artifact
              </span>
              <div className="flex items-center gap-1 rounded-md border border-white/10 bg-[#12141a] p-0.5">
                <button
                  type="button"
                  onClick={() => setArtifactView('preview')}
                  className={clsx(
                    'min-h-[40px] sm:min-h-0 inline-flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-medium whitespace-nowrap transition-colors',
                    artifactView === 'preview'
                      ? 'bg-white/15 text-white'
                      : 'text-zinc-400 hover:text-zinc-200'
                  )}
                >
                  <Eye size={12} aria-hidden="true" />
                  <span>Preview</span>
                </button>
                <button
                  type="button"
                  onClick={() => setArtifactView('code')}
                  className={clsx(
                    'min-h-[40px] sm:min-h-0 inline-flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-medium whitespace-nowrap transition-colors',
                    artifactView === 'code'
                      ? 'bg-white/15 text-white'
                      : 'text-zinc-400 hover:text-zinc-200'
                  )}
                >
                  <Code2 size={12} aria-hidden="true" />
                  <span>Code</span>
                </button>
              </div>
            </div>

            {artifactView === 'preview' ? (
              <div className="rounded-xl border border-white/10 bg-[#12141a] p-4 space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <label className="block space-y-1.5 text-xs">
                    <span className="flex items-center justify-between text-zinc-400">
                      <span>Daily prompts</span>
                      <span className="font-mono tabular-nums text-white">{dailyPrompts}</span>
                    </span>
                    <input
                      type="range"
                      min={10}
                      max={200}
                      step={5}
                      value={dailyPrompts}
                      onChange={(e) => setDailyPrompts(Number(e.target.value))}
                      className="w-full accent-[#34d399]"
                    />
                  </label>
                  <label className="block space-y-1.5 text-xs">
                    <span className="flex items-center justify-between text-zinc-400">
                      <span>Avg tokens / turn</span>
                      <span className="font-mono tabular-nums text-white">
                        {avgTokens.toLocaleString()}
                      </span>
                    </span>
                    <input
                      type="range"
                      min={400}
                      max={6000}
                      step={200}
                      value={avgTokens}
                      onChange={(e) => setAvgTokens(Number(e.target.value))}
                      className="w-full accent-[#22d3ee]"
                    />
                  </label>
                </div>

                <div className="grid grid-cols-2 gap-3 pt-3 border-t border-white/10">
                  <div>
                    <p className="text-[11px] text-zinc-400">30-Day Token Volume</p>
                    <p className="mt-1 font-mono tabular-nums text-lg font-semibold text-white">
                      {(monthlyTokens / 1_000_000).toFixed(2)}M
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-zinc-400">Estimated Text Footprint</p>
                    <p className="mt-1 font-mono tabular-nums text-lg font-semibold text-[#34d399]">
                      {estimatedPayloadMb} MB
                    </p>
                  </div>
                </div>
              </div>
            ) : (
              <div className="rounded-xl border border-white/10 bg-[#0d0f14] p-3.5 overflow-x-auto">
                <pre className="font-mono text-[11px] leading-relaxed text-zinc-300">
                  <code>{ARTIFACT_SNIPPET}</code>
                </pre>
              </div>
            )}
          </div>
        )}

        {mode === 'docs' && (
          <div className="space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1 rounded-md border border-white/10 bg-[#12141a] p-0.5">
                <button
                  type="button"
                  onClick={() => setDocSample('audit')}
                  className={clsx(
                    'min-h-[40px] sm:min-h-0 px-2.5 py-1 rounded text-[11px] font-medium whitespace-nowrap transition-colors',
                    docSample === 'audit'
                      ? 'bg-white/15 text-white'
                      : 'text-zinc-400 hover:text-zinc-200'
                  )}
                >
                  Architecture_Audit.pdf
                </button>
                <button
                  type="button"
                  onClick={() => setDocSample('sheet')}
                  className={clsx(
                    'min-h-[40px] sm:min-h-0 px-2.5 py-1 rounded text-[11px] font-medium whitespace-nowrap transition-colors',
                    docSample === 'sheet'
                      ? 'bg-white/15 text-white'
                      : 'text-zinc-400 hover:text-zinc-200'
                  )}
                >
                  Vendor_Matrix.xlsx
                </button>
              </div>
              <span className="font-mono text-[11px] text-zinc-400">Structured Output</span>
            </div>

            <div className="rounded-xl border border-white/10 bg-[#12141a] overflow-x-auto custom-scrollbar">
              <table className="w-full min-w-[340px] text-left text-xs">
                <thead className="border-b border-white/10 bg-white/[0.03] text-zinc-400">
                  <tr>
                    <th className="px-3.5 py-2 font-medium">
                      {docSample === 'audit' ? 'Control Area' : 'Provider Option'}
                    </th>
                    <th className="px-3.5 py-2 font-medium">Finding</th>
                    <th className="px-3.5 py-2 font-medium text-right">Score</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06] text-zinc-200">
                  {(docSample === 'audit'
                    ? [
                        { area: 'Tenant Rules', detail: 'Scoped to /users/{uid}', score: 'Pass' },
                        { area: 'Key Rotation', detail: '3-slot quota cooldown', score: 'Active' },
                        { area: 'Artifact Sandbox', detail: 'Isolated iframe preview', score: 'Verified' },
                      ]
                    : [
                        { area: 'Gemini Flash', detail: 'Low latency default', score: '9.4' },
                        { area: 'Gemini Thinking', detail: 'Multi-step rubric', score: '9.6' },
                        { area: 'Local Ollama', detail: 'Offline fallback route', score: '8.7' },
                      ]
                  ).map((row) => (
                    <tr key={row.area}>
                      <td className="px-3.5 py-2 font-medium text-white">{row.area}</td>
                      <td className="px-3.5 py-2 text-zinc-400">{row.detail}</td>
                      <td className="px-3.5 py-2 text-right font-mono tabular-nums text-[#34d399]">
                        {row.score}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {mode === 'voice' && (
          <div className="space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1 rounded-md border border-white/10 bg-[#12141a] p-0.5">
                <button
                  type="button"
                  onClick={() => setVoiceTab('live')}
                  className={clsx(
                    'min-h-[40px] sm:min-h-0 px-2.5 py-1 rounded text-[11px] font-medium whitespace-nowrap transition-colors',
                    voiceTab === 'live'
                      ? 'bg-white/15 text-white'
                      : 'text-zinc-400 hover:text-zinc-200'
                  )}
                >
                  Live Voice Session
                </button>
                <button
                  type="button"
                  onClick={() => setVoiceTab('memory')}
                  className={clsx(
                    'min-h-[40px] sm:min-h-0 px-2.5 py-1 rounded text-[11px] font-medium whitespace-nowrap transition-colors',
                    voiceTab === 'memory'
                      ? 'bg-white/15 text-white'
                      : 'text-zinc-400 hover:text-zinc-200'
                  )}
                >
                  Memory &amp; Skills
                </button>
              </div>
              <span className="font-mono text-[11px] text-zinc-400">
                {voiceTab === 'live' ? 'Bidirectional PCM' : `${activeSkills.length} active`}
              </span>
            </div>

            {voiceTab === 'live' ? (
              <div className="rounded-xl border border-white/10 bg-[#12141a] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4">
                <div className="space-y-1">
                  <p className="text-xs font-semibold text-white">
                    {voiceMuted ? 'Microphone muted' : 'Streaming real-time audio bridge'}
                  </p>
                  <p className="text-[11px] text-zinc-400 leading-relaxed">
                    Talk through code architecture, brainstorm drafts hands-free, or interrupt
                    mid-sentence cleanly.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setVoiceMuted((prev) => !prev)}
                  className={clsx(
                    'min-h-[44px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium whitespace-nowrap shrink-0 transition-colors',
                    voiceMuted
                      ? 'border-white/15 bg-white/[0.04] text-zinc-300 hover:text-white'
                      : 'border-[#34d399]/40 bg-[#34d399]/15 text-[#34d399]'
                  )}
                >
                  {voiceMuted ? (
                    <>
                      <MicOff size={14} aria-hidden="true" />
                      <span>Unmute</span>
                    </>
                  ) : (
                    <>
                      <Mic size={14} aria-hidden="true" />
                      <span>Active</span>
                    </>
                  )}
                </button>
              </div>
            ) : (
              <div className="rounded-xl border border-white/10 bg-[#12141a] p-3.5 space-y-2">
                <div className="flex items-center gap-1.5 text-[11px] text-zinc-400">
                  <SlidersHorizontal size={12} aria-hidden="true" />
                  <span>Toggle saved workspace instructions</span>
                </div>
                <div className="flex flex-wrap gap-2 pt-1">
                  {[
                    'Concise engineering prose',
                    'Strict TypeScript types',
                    'Cite documentation URLs',
                  ].map((rule) => {
                    const enabled = activeSkills.includes(rule);
                    return (
                      <button
                        key={rule}
                        type="button"
                        onClick={() => toggleSkill(rule)}
                        className={clsx(
                          'min-h-[40px] sm:min-h-0 rounded-md border px-2.5 py-1.5 text-[11px] font-medium whitespace-nowrap transition-colors',
                          enabled
                            ? 'border-[#34d399]/40 bg-[#34d399]/15 text-white'
                            : 'border-white/10 bg-white/[0.03] text-zinc-400 hover:text-zinc-200'
                        )}
                      >
                        {rule}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}

        <div className="pt-3 border-t border-white/[0.08] flex flex-wrap items-center justify-between gap-2 sm:gap-3 text-[11px] text-zinc-400">
          <span>Account-isolated threads, artifacts, and JSON export</span>
          <a href="/privacy" className="text-[#34d399] hover:underline whitespace-nowrap shrink-0">
            Data architecture &rarr;
          </a>
        </div>
      </div>
    </div>
  );
};

export default MarketingWorkspaceShowcase;
