import { Baby, HeartPulse, Lightbulb, Smile, Sparkles, Sprout, Stethoscope } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { GlassCard } from '@/components/ui/GlassCard';
import { Reveal } from '@/components/ui/Reveal';
import { cn } from '@/lib/cn';
import { TONE_CLASS } from '@/lib/health';
import type { AiInsightItem, AiInsights, AiInsightStatus } from '@/lib/api';
import type { InsightPanels as Panels, PanelInsight } from '@/lib/insights';

const C = { rose: '#f2789f', mint: '#2fbf9b', violet: '#8b7bf3', peach: '#fb7534' };

const OTHER_ICON: Record<'baby' | 'child' | 'prep', { icon: LucideIcon; tint: string }> = {
  baby: { icon: Baby, tint: C.mint },
  child: { icon: Smile, tint: C.mint },
  prep: { icon: Sprout, tint: C.peach },
};

/**
 * The panel as she sees it: today's rules (they react instantly to her logs),
 * with the AI items from the server's merged answer. The server already
 * dropped AI items that repeat a rule; the title check here only covers a
 * rule that changed since that answer came back.
 */
function withAi(rules: PanelInsight[], merged: AiInsightItem[] = []): PanelInsight[] {
  const titles = new Set(rules.map((r) => r.title.toLowerCase()));
  const ai = merged.filter((m) => m.source !== 'rules' && !titles.has(m.title.toLowerCase()));
  // an assessment that says "act soon" comes right after the rules' emergencies; the rest follow the rules
  const urgent = ai.filter((m) => m.source === 'infermedica' && (m.tone === 'danger' || m.tone === 'warn'));
  const emergencies = rules.filter((r) => r.tone === 'danger');
  return [...emergencies, ...urgent, ...rules.filter((r) => r.tone !== 'danger'), ...ai.filter((m) => !urgent.includes(m))];
}

function SourceTag({ source }: { source?: PanelInsight['source'] }) {
  if (source === 'ai') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-violet-500/12 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide text-violet-700">
        <Sparkles className="h-2.5 w-2.5" /> Written by AI
      </span>
    );
  }
  if (source === 'infermedica') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-sky-500/12 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide text-sky-700">
        <Stethoscope className="h-2.5 w-2.5" /> Triage · Infermedica
      </span>
    );
  }
  return null;
}

function Item({ it, roomy = false }: { it: PanelInsight; roomy?: boolean }) {
  return (
    <div className={cn(roomy ? 'rounded-2xl px-4 py-3' : 'rounded-xl px-3 py-2.5', 'ring-1', TONE_CLASS[it.tone])}>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="text-[12px] font-bold">{it.title}</span>
        <SourceTag source={it.source} />
      </div>
      <div className={cn(roomy ? 'mt-1' : 'mt-0.5', 'text-[11px] font-medium leading-relaxed opacity-90')}>{it.detail}</div>
    </div>
  );
}

function Header({ icon: Icon, tint, title, subtitle }: { icon: LucideIcon; tint: string; title: string; subtitle?: string }) {
  return (
    <div className="flex items-center gap-2.5">
      <span className="grid h-9 w-9 flex-none place-items-center rounded-xl" style={{ background: `${tint}1f`, color: tint }}>
        <Icon className="h-[18px] w-[18px]" />
      </span>
      <div>
        <div className="text-sm font-bold text-ink">{title}</div>
        {subtitle && <div className="text-xs text-ink-muted">{subtitle}</div>}
      </div>
    </div>
  );
}

/** Why there is nothing from the AI, where she can do something about it. */
const WHY: Partial<Record<AiInsightStatus['ai'], string>> = {
  consent: 'Your plan includes AI suggestions. Turn them on under “Your plan” in your profile.',
  'few-days': 'Log your water, sleep or mood on two days this week and AI suggestions can start.',
  urgent: 'AI suggestions are paused. Follow the urgent advice first.',
  limit: 'You have used today’s AI suggestions. New ones can come tomorrow.',
  unavailable: 'AI suggestions are unavailable right now. The app’s own rules still work as usual.',
  budget: 'AI suggestions are unavailable right now. The app’s own rules still work as usual.',
};

/** What the AI layer is doing, in one line under the panels. */
function aiNote(status: AiInsightStatus | null, insights: AiInsights | null): string | null {
  if (!status) return null;
  const parts: string[] = [];
  const shown = Object.values(insights?.panels ?? {}).flat();
  if (shown.some((i) => i.source === 'ai') && insights?.generatedAt) {
    const at = new Date(insights.generatedAt).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' });
    parts.push(`AI suggestions written ${at}.`);
  }
  const why = WHY[status.ai];
  if (why) parts.push(why);
  if (status.infermedica === 'unavailable') parts.push('Symptom triage is unavailable right now.');
  if (shown.some((i) => i.source !== 'rules')) parts.push('AI can be wrong. These are ideas to discuss with your care team, not medical advice.');
  return parts.join(' ') || null;
}

interface Props {
  panels: Panels;
  ai: AiInsights | null;
  status: AiInsightStatus | null;
}

/** "Effect on you" beside the baby / child / preparation panel. */
export function InsightPair({ panels, ai }: Props) {
  const you = withAi(panels.you.items, ai?.panels.you);
  const other = panels.other ? withAi(panels.other.items, ai?.panels.other) : [];
  const otherIcon = panels.other ? OTHER_ICON[panels.other.kind] : null;

  return (
    <div className={cn('grid gap-5', panels.other && 'sm:grid-cols-2')}>
      <Reveal delay={0.05}>
        <GlassCard float className="h-full p-5">
          <Header icon={HeartPulse} tint={C.rose} title={panels.you.title} subtitle={panels.you.subtitle} />
          <div className="mt-4 space-y-2.5">
            {you.map((it) => <Item key={`${it.source ?? 'rules'}-${it.title}`} it={it} />)}
          </div>
        </GlassCard>
      </Reveal>

      {panels.other && otherIcon && (
        <Reveal delay={0.1}>
          <GlassCard float className="h-full p-5">
            <Header icon={otherIcon.icon} tint={otherIcon.tint} title={panels.other.title} subtitle={panels.other.subtitle} />
            <div className="mt-4 space-y-2.5">
              {other.map((it) => <Item key={`${it.source ?? 'rules'}-${it.title}`} it={it} />)}
            </div>
          </GlassCard>
        </Reveal>
      )}
    </div>
  );
}

/** "Good to know" for her stage, with the AI layer's status line under it. */
export function GoodToKnow({ panels, ai, status }: Props) {
  const tips = withAi(panels.goodToKnow.items, ai?.panels.goodToKnow);
  const note = aiNote(status, ai);
  return (
    <GlassCard float className="p-6">
      <Header icon={Lightbulb} tint={C.violet} title={panels.goodToKnow.title} subtitle={panels.goodToKnow.subtitle} />
      <div className="mt-5 grid gap-3 md:grid-cols-2">
        {tips.map((it) => <Item key={`${it.source ?? 'rules'}-${it.title}`} it={it} roomy />)}
      </div>
      {note && <p className="mt-4 text-[11px] leading-relaxed text-ink-faint">{note}</p>}
    </GlassCard>
  );
}
