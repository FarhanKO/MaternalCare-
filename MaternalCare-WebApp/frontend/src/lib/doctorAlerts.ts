import type { Alert, Patient } from '@/data/doctor';

export const ALERT_LABEL: Record<Alert['severity'], string> = {
  emergency: 'emergency', today: 'today', watch: 'to review',
};

const RANK: Record<Alert['severity'], number> = { emergency: 0, today: 1, watch: 2 };

/**
 * What needs this doctor, one line per thing, the most urgent first.
 *
 * One dangerous reading used to become four "critical" lines (the urgency, the
 * score, the reading, and any mild symptom beside it), so a real emergency sat
 * in a list of eight. Everything urgent about one woman is now one line; the
 * rest keep their own, marked as able to wait.
 */
export function alertsFor(roster: Patient[]): Alert[] {
  return roster.flatMap((p) => {
    const first = p.name.split(' ')[0];
    const base = { patientId: p.id, patient: p.name };
    const concerns = p.concerns ?? p.flags.map((title) => ({ title, urgency: 'watch' as const, when: null }));
    const urgent = concerns.filter((c) => c.urgency === 'emergency' || c.urgency === 'today');
    const now = p.urgency === 'emergency' || p.urgency === 'today' ? p.urgency : null;
    const out: Alert[] = [];

    if (now) {
      out.push({
        ...base, id: `u-${p.id}`, severity: now, ago: urgent.find((c) => c.when)?.when ?? 'today',
        title: p.urgencyLabel ?? 'Needs to be seen today',
        detail: `${urgent.map((c) => c.title).join('. ') || 'Something on her record needs a clinician'}. She has been told to go; call her to check that she has.`,
      });
    } else if (p.risk === 'high') {
      out.push({
        ...base, id: `r-${p.id}`, severity: 'watch', ago: concerns.find((c) => c.when)?.when ?? 'on her record',
        title: `Assessed high risk${p.week ? ` at week ${p.week}` : ''}`,
        detail: p.bp
          ? `Latest blood pressure ${p.bp.sys}/${p.bp.dia}. Open her record for the reasons behind it.`
          : 'No blood pressure logged yet. Open her record for what the score is based on.',
      });
    }

    const listed = new Set(urgent.map((c) => c.title));
    concerns.filter((c) => !listed.has(c.title)).forEach((c, i) => out.push({
      ...base, id: `f-${p.id}-${i}`, severity: 'watch', ago: c.when ?? 'on her record', title: c.title,
      detail: `From what ${first} logged. She has been told what to do.`,
    }));
    // things worth knowing that are not findings: a symptom on day 6, no recent pressure
    p.flags.filter((f) => p.concerns && !p.concerns.some((c) => c.title === f)).forEach((f, i) => out.push({
      ...base, id: `n-${p.id}-${i}`, severity: 'watch', ago: 'on her record', title: f, detail: 'Open her record for more.',
    }));
    return out;
  }).sort((a, b) => RANK[a.severity] - RANK[b.severity]);
}
