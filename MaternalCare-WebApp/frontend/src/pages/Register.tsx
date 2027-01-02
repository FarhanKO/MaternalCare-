import { useCallback, useLayoutEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  Activity,
  ArrowLeft,
  ArrowRight,
  Briefcase,
  Wallet,
  Calendar,
  HeartPulse,
  Lock,
  Mail,
  Phone,
  ShieldCheck,
  Stethoscope,
  User,
} from 'lucide-react';
import { LiquidButton } from '@/components/ui/LiquidButton';
import { FloatingInput, type Accent } from '@/components/ui/FloatingInput';
import { GlassSelect } from '@/components/ui/GlassSelect';
import { GlassDatePicker } from '@/components/ui/GlassDatePicker';
import { DegreeFields, type DegreeDraft } from '@/components/doctor/DegreeFields';
import { FEE_FIELDS, FeeFields, NO_FEES, feesToSend, type Fees } from '@/components/doctor/FeeFields';
import { LicenceFields, type LicenceAnswer } from '@/components/doctor/LicenceFields';
import { cn } from '@/lib/cn';
import { spring, fadeUp } from '@/lib/motion';
import { api, FieldError } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useSignup } from '@/i18n/signup';
import { LanguageSwitch } from '@/components/ui/LanguageSwitch';
import { Problem } from '@/components/ui/Problem';
import { EmailTakenDialog } from '@/components/ui/EmailTakenDialog';
import { TermsModal } from '@/components/ui/TermsModal';
import { TERMS_VERSION, type TermsPart } from '@/data/terms';

type Role = 'mother' | 'doctor';

const ROLE_ACCENT: Record<Role, Accent> = { mother: 'brand', doctor: 'peach' };

/** Characters of base64, leaving room for the rest of the form. */
const MAX_PICTURES = 11_000_000;

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const BLANK = 'Please fill this in';
const PICK = 'Please choose an answer';
/** The boxes read from the form itself, by the field the server calls them. */
const FIELD_OF: Record<string, string> = { license: 'licenseNo', council: 'licenseCouncil' };

const THEME: Record<
  Role,
  { grad: string; overlay: string; img: string; chip: string; quote: string; icon: ReactNode }
> = {
  mother: {
    grad: 'from-brand-500 to-brand-700',
    overlay: 'from-brand-700/80 via-brand-800/70 to-[#0a1226]/88',
    img: '/hero/slide1.jpg',
    chip: 'Personalised maternal & child care',
    quote: 'Every mother deserves the best care, and every child the best start.',
    icon: <HeartPulse className="h-5 w-5" />,
  },
  doctor: {
    grad: 'from-peach-400 to-peach-600',
    overlay: 'from-peach-500/85 via-peach-600/75 to-[#2a1206]/90',
    img: '/hero/doctor.jpg',
    chip: 'Built for clinicians & care teams',
    quote: 'The best care happens when the right data is one tap away.',
    icon: <Stethoscope className="h-5 w-5" />,
  },
};

export function Register() {
  const [role, setRole] = useState<Role>(() =>
    new URLSearchParams(window.location.search).get('role') === 'doctor' ? 'doctor' : 'mother',
  );
  const [stage, setStage] = useState('');
  const [due, setDue] = useState('');
  const [docSpecialty, setDocSpecialty] = useState('');
  const [docExp, setDocExp] = useState('');
  const [licence, setLicence] = useState<LicenceAnswer>({ country: 'BD', council: '', number: '' });
  const [degrees, setDegrees] = useState<DegreeDraft[]>([{ key: 1, title: '' }]);
  const [card, setCard] = useState<string | undefined>();
  const [fees, setFees] = useState<Fees>(NO_FEES);
  const [submitting, setSubmitting] = useState(false);
  /** which part of the terms is open over the form, if any */
  const [terms, setTerms] = useState<TermsPart | null>(null);
  /** whichever answer the server refused, and why */
  const [fieldError, setFieldError] = useState<{ field?: string; message: string } | null>(null);
  /** every answer still missing when the button was pressed, by field */
  const [problems, setProblems] = useState<Record<string, string>>({});
  const [agreed, setAgreed] = useState(false);

  /** the address that turned out to have an account, while the dialog says so */
  const [takenEmail, setTakenEmail] = useState<string | null>(null);

  const navigate = useNavigate();
  const { acceptSession } = useAuth();
  // the clinician's side of the app is in English, and so is their form
  const { lang, say, said } = useSignup(role === 'doctor' ? 'en' : undefined);
  const accent = ROLE_ACCENT[role];
  const theme = THEME[role];
  /** the note under one field: what is missing, or what the server refused */
  const note = (field: string) => {
    const line = problems[field] ?? (fieldError?.field === field ? fieldError.message : undefined);
    return line && said(line);
  };
  /** answered now, so its note goes */
  const answered = (...fields: string[]) => {
    setProblems((p) => (fields.some((f) => p[f]) ? Object.fromEntries(Object.entries(p).filter(([f]) => !fields.includes(f))) : p));
    setFieldError((e) => (e?.field && fields.includes(e.field) ? null : e));
  };
  const tryOtherEmail = useCallback(() => {
    setTakenEmail(null);
    const field = document.querySelector<HTMLInputElement>('#m-email, #d-email');
    field?.scrollIntoView({ block: 'center' });
    field?.focus();
    field?.select();
  }, []);
  const isPregnant = stage.toLowerCase().includes('pregnant');

  // Measure the form's natural height so the box can animate its size between
  // roles (Doctor has more fields) — kept live via ResizeObserver so it stays
  // correct on role change, the conditional due-date field, and window resize.
  const innerRef = useRef<HTMLDivElement>(null);
  const [boxHeight, setBoxHeight] = useState<number | 'auto'>('auto');

  useLayoutEffect(() => {
    const el = innerRef.current;
    if (!el) return;
    const update = () => setBoxHeight(el.offsetHeight);
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  /**
   * Years of practice arrives as a band, because nobody wants to be asked for
   * a number they have to work out. The ranking wants a number, so the band
   * resolves to its floor — the claim we can actually stand behind.
   */
  const yearsFrom = (band: string) => {
    const first = band.match(/\d+/);
    return first ? Number(first[0]) : 0;
  };

  /** What is still missing. The due date is not asked for here: the next page needs her last period. */
  const missing = (value: (k: string) => string) => {
    const out: Record<string, string> = {};
    const need = (field: string, ok: unknown, message = BLANK) => { if (!ok) out[field] = message; };
    const r = role === 'mother' ? 'm' : 'd';
    need('name', value(`${r}-name`));
    need('email', EMAIL.test(value(`${r}-email`)), value(`${r}-email`) ? 'That does not look like an email address' : BLANK);
    need('phone', value(`${r}-phone`));
    need('password', value(`${r}-password`));
    need('terms', agreed, 'Please agree to the terms and privacy policy to continue');
    if (role === 'mother') need('stage', stage, PICK);
    else {
      need('specialty', docSpecialty, PICK);
      need('years', docExp, PICK);
      if (licence.country === 'XX') need('licenseCouncil', licence.council.trim());
      need('licenseNo', licence.number.trim());
      need('degrees', degrees[0].title.trim());
      for (const k of ['visitFeeBdt', 'chatFeeBdt'] as const) {
        const n = Number(fees[k]);
        need(k, fees[k] && Number.isInteger(n) && n >= 50 && n <= 20000, fees[k] ? 'This should be between 50 and 20000' : BLANK);
      }
    }
    return out;
  };

  const onSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setFieldError(null);

    const box = e.currentTarget;
    const form = new FormData(box);
    const value = (k: string) => String(form.get(k) ?? '').trim();
    const gaps = missing(value);
    setProblems(gaps);
    if (Object.keys(gaps).length) {
      // the first note may be off the screen, above the button she pressed
      requestAnimationFrame(() => box.querySelector('[aria-invalid="true"], [role="alert"]')?.scrollIntoView({ block: 'center', behavior: 'smooth' }));
      return;
    }

    if (role === 'mother') {
      const stageMap: Record<string, 'pregnant' | 'new-mother' | 'parent' | 'planning' | 'loss'> = {
        Pregnant: 'pregnant',
        'A new mother (0–12 months)': 'new-mother',
        'Parent of a young child': 'parent',
        'Planning a pregnancy': 'planning',
        'Recovering after a loss': 'loss',
      };
      setSubmitting(true);
      try {
        const user = await api.registerMother({
          name: value('m-name'), email: value('m-email'), phone: value('m-phone'),
          password: value('m-password'), stage: stageMap[stage],
          // the due date she picked here was never sent, so her pregnancy had no dates
          dueDate: isPregnant && due ? due : undefined,
          acceptedTerms: TERMS_VERSION,
        });
        /*
         * The server signed her in, but the app did not know: /onboarding's
         * guard saw nobody, sent her to the sign-in page and dropped ?stage.
         */
        // a new account starts in English: tell it the language she signed up in
        await api.setLanguage(lang).catch(() => {});
        acceptSession(user);
        navigate(`/onboarding?stage=${stageMap[stage]}`);
      } catch (err) {
        if (err instanceof FieldError && err.code === 'EMAIL_TAKEN') setTakenEmail(value('m-email'));
        setFieldError({
          field: err instanceof FieldError ? err.field : undefined,
          message: err instanceof Error ? err.message : 'Could not complete your registration',
        });
        setSubmitting(false);
      }
      return;
    }

    // A clinician's registration is real — it writes the row every patient's
    // list is built from, which is the only way into that list.
    // the server reads 12 MB at once; the rest can follow from the profile
    if (degrees.reduce((n, d) => n + (d.file?.length ?? 0), card?.length ?? 0) > MAX_PICTURES) {
      setFieldError({ field: 'file', message: 'These pictures are too large to send together. Remove one now and add it from your profile after signing in.' });
      return;
    }

    setSubmitting(true);
    try {
      await api.registerDoctor({
        name: value('d-name'),
        specialty: docSpecialty,
        years: yearsFrom(docExp),
        email: value('d-email'),
        phone: value('d-phone'),
        licenseCountry: licence.country,
        licenseCouncil: licence.country === 'XX' ? licence.council : undefined,
        licenseNo: licence.number,
        degrees: degrees.filter((d) => d.title.trim()).map((d) => ({ title: d.title, file: d.file, ...(d.key === degrees[0].key ? { basic: true } : {}) })),
        businessCard: card,
        ...feesToSend(fees),
        acceptedTerms: TERMS_VERSION,
        password: value('d-password'),
      });
      navigate('/signin?registered=1');
    } catch (err) {
      if (err instanceof FieldError && err.code === 'EMAIL_TAKEN') setTakenEmail(value('d-email'));
      setFieldError({
        field: err instanceof FieldError ? err.field : undefined,
        message: err instanceof Error ? err.message : 'Could not complete your registration',
      });
      setSubmitting(false);
    }
  };

  return (
    <div className="relative flex min-h-screen items-center justify-center px-4 py-10">
      <EmailTakenDialog email={takenEmail} onOtherEmail={tryOtherEmail} />
      <motion.div
        initial={{ opacity: 0, y: 30, filter: 'blur(12px)' }}
        animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
        transition={spring}
        className="glass-strong ring-gradient grid w-full max-w-5xl overflow-hidden rounded-[2rem] shadow-glass-lg md:grid-cols-2"
      >
        {/* brand / visual panel — themed by role, crossfading */}
        <div className="relative hidden overflow-hidden md:block">
          {(['mother', 'doctor'] as Role[]).map((r) => (
            <div
              key={r}
              className={cn(
                'absolute inset-0 transition-opacity duration-700 ease-in-out',
                role === r ? 'opacity-100' : 'opacity-0',
              )}
            >
              <img src={THEME[r].img} alt="" className="absolute inset-0 h-full w-full object-cover" />
              <div className={cn('absolute inset-0 bg-gradient-to-br', THEME[r].overlay)} />
            </div>
          ))}

          <div className="relative flex h-full flex-col justify-between p-10">
            <Link to="/" className="inline-flex items-center gap-2.5">
              <span className="grid h-9 w-9 place-items-center rounded-xl bg-white/15 backdrop-blur-md">
                <Activity className="h-[18px] w-[18px] text-white" strokeWidth={2.4} />
              </span>
              <span className="text-[17px] font-bold tracking-tight text-white">MaternalCare+</span>
            </Link>

            <motion.div
              key={role}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
            >
              <span className="inline-flex items-center gap-1.5 rounded-full border border-white/25 bg-white/10 px-3 py-1 text-xs font-semibold text-white/95 backdrop-blur-md">
                {theme.icon} {said(theme.chip)}
              </span>
              <p className="mt-5 max-w-sm font-serif text-3xl font-medium italic leading-snug text-white">
                “{said(theme.quote)}”
              </p>
              <div className="mt-8 flex items-center gap-3 text-white/85">
                <span className="grid h-10 w-10 place-items-center rounded-full bg-white/15 backdrop-blur-md">
                  <ShieldCheck className="h-5 w-5" />
                </span>
                <div className="text-sm">
                  <div className="font-semibold text-white">{say('Private & secure by design')}</div>
                  <div className="text-white/70">
                    {role === 'doctor' ? 'Mothers see the degrees we have confirmed.' : say('Your health data stays encrypted and yours.')}
                  </div>
                </div>
              </div>
            </motion.div>
          </div>
        </div>

        {/* form panel */}
        <div className="px-7 py-10 sm:px-12 sm:py-12">
          <div className="mb-6 flex items-center justify-between">
            <Link to="/" className="inline-flex items-center gap-1.5 text-sm font-semibold text-ink-muted transition-colors hover:text-ink">
              <ArrowLeft className="h-4 w-4" /> {say('Back')}
            </Link>
            {role === 'mother' && <LanguageSwitch />}
          </div>

          <h1 className="text-3xl font-extrabold tracking-tight text-ink">
            {say('Create your')}{' '}
            <span className={cn('font-serif text-[1.1em] font-medium italic', role === 'doctor' ? 'text-peach-600' : 'text-brand-600')}>
              {say('account')}
            </span>
          </h1>
          <p className="mt-2 text-[15px] text-ink-soft">{say('Tell us who you are so we can tailor your care experience.')}</p>

          {/* role switch */}
          <div className="mt-6 grid grid-cols-2 gap-2 rounded-2xl bg-ink/[0.06] p-1.5">
            {(['mother', 'doctor'] as Role[]).map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => { setRole(r); setProblems({}); setFieldError(null); }}
                className={cn(
                  'relative flex items-center justify-center gap-2 rounded-xl py-2.5 text-sm font-bold transition-colors',
                  role === r ? 'text-white' : 'text-ink-soft hover:text-ink',
                )}
              >
                {role === r && (
                  <motion.span
                    layoutId="roleHighlight"
                    transition={{ type: 'spring', stiffness: 380, damping: 32 }}
                    className={cn('absolute inset-0 rounded-xl bg-gradient-to-br shadow-soft', THEME[r].grad)}
                  />
                )}
                <span className="relative z-10 flex items-center gap-2">
                  {r === 'mother' ? <HeartPulse className="h-4 w-4" /> : <Stethoscope className="h-4 w-4" />}
                  {say(r === 'mother' ? 'Mother' : 'Doctor')}
                </span>
              </button>
            ))}
          </div>

          {/* role-specific form — the box animates its size between roles */}
          <motion.div
            animate={{ height: boxHeight }}
            transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
            className="mt-6 overflow-hidden"
          >
            <div ref={innerRef}>
              <motion.form
                key={role}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ duration: 0.4, ease: 'easeOut' }}
                onSubmit={onSubmit}
                /* the notes under the fields say it, not the browser's own bubble */
                noValidate
                onChange={(e) => {
                  const id = (e.target as HTMLElement).id.replace(/^[md]-/, '');
                  if (id) answered(FIELD_OF[id] ?? id);
                }}
                className="grid grid-cols-1 gap-4 sm:grid-cols-2"
              >
              {role === 'mother' ? (
                <>
                  <motion.div variants={fadeUp} className="sm:col-span-2">
                    <FloatingInput id="m-name" label={say('Full name')} icon={<User className="h-[18px] w-[18px]" />} accent={accent} required
                      error={note('name')} />
                  </motion.div>
                  <motion.div variants={fadeUp}>
                    <FloatingInput id="m-email" label={say('Email address')} type="email" autoComplete="email" icon={<Mail className="h-[18px] w-[18px]" />} accent={accent} required
                      error={note('email')} />
                  </motion.div>
                  <motion.div variants={fadeUp}>
                    <FloatingInput id="m-phone" label={say('Phone number')} type="tel" autoComplete="tel" icon={<Phone className="h-[18px] w-[18px]" />} accent={accent} required
                      error={note('phone')} />
                  </motion.div>
                  <motion.div variants={fadeUp} className="sm:col-span-2">
                    <FloatingInput id="m-password" label={say('Password')} type="password" autoComplete="new-password" icon={<Lock className="h-[18px] w-[18px]" />} accent={accent} required
                      error={note('password')} />
                  </motion.div>
                  <motion.div variants={fadeUp} className={isPregnant ? '' : 'sm:col-span-2'}>
                    <GlassSelect
                      label={say('I am currently')}
                      show={said}
                      icon={<HeartPulse className="h-[18px] w-[18px]" />}
                      accent={accent}
                      value={stage}
                      onChange={(v) => { setStage(v); answered('stage'); }}
                      options={['Pregnant', 'A new mother (0–12 months)', 'Parent of a young child', 'Planning a pregnancy', 'Recovering after a loss']}
                    />
                    <Problem text={note('stage')} />
                  </motion.div>
                  {isPregnant && (
                    <motion.div variants={fadeUp}>
                      <GlassDatePicker label={say('Expected due date')} icon={<Calendar className="h-[18px] w-[18px]" />} accent={accent} value={due} onChange={(v) => { setDue(v); answered('dueDate'); }} />
                      <Problem text={note('dueDate')} />
                    </motion.div>
                  )}
                  {/* an error the server did not pin on one field, such as a weak password, still has to land somewhere */}
                  {fieldError && !fieldError.field && (
                    <motion.div variants={fadeUp} className="sm:col-span-2">
                      <div role="alert" className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-[13px] font-semibold text-rose-700">
                        {said(fieldError.message)}
                      </div>
                    </motion.div>
                  )}
                </>
              ) : (
                <>
                  <motion.div variants={fadeUp} className="sm:col-span-2">
                    <FloatingInput id="d-name" label="Full name (Dr.)" icon={<User className="h-[18px] w-[18px]" />} accent={accent} required
                      error={note('name')} />
                  </motion.div>
                  <motion.div variants={fadeUp}>
                    <FloatingInput id="d-email" label="Work email" type="email" autoComplete="email" icon={<Mail className="h-[18px] w-[18px]" />} accent={accent} required
                      error={note('email')} />
                  </motion.div>
                  <motion.div variants={fadeUp}>
                    <FloatingInput id="d-phone" label="Phone number" type="tel" icon={<Phone className="h-[18px] w-[18px]" />} accent={accent} required
                      error={note('phone')} />
                  </motion.div>
                  <motion.div variants={fadeUp} className="sm:col-span-2">
                    <FloatingInput id="d-password" label="Password" type="password" autoComplete="new-password" icon={<Lock className="h-[18px] w-[18px]" />} accent={accent} required
                      error={note('password')} />
                  </motion.div>
                  <motion.div variants={fadeUp} className="sm:col-span-2">
                    <GlassSelect
                      label="Specialty"
                      icon={<Stethoscope className="h-[18px] w-[18px]" />}
                      accent={accent}
                      value={docSpecialty}
                      onChange={(v) => { setDocSpecialty(v); answered('specialty'); }}
                      // worded as the existing roster words them, so a
                      // registration reads alongside the clinicians already
                      // listed rather than as a near-duplicate of one
                      options={[
                        'Obstetrics & Gynaecology',
                        'Obstetrics & Maternal Medicine',
                        'Maternal-Fetal Medicine',
                        'Paediatrics',
                        'Perinatal Mental Health',
                        'Nutrition & Dietetics',
                        'General Practice',
                      ]}
                    />
                    <Problem text={note('specialty')} />
                  </motion.div>
                  <motion.div variants={fadeUp} className="sm:col-span-2">
                    <GlassSelect
                      label="Years of experience"
                      icon={<Briefcase className="h-[18px] w-[18px]" />}
                      accent={accent}
                      value={docExp}
                      onChange={(v) => { setDocExp(v); answered('years'); }}
                      options={['0–2 years', '3–5 years', '6–10 years', '10+ years']}
                    />
                    <Problem text={note('years')} />
                  </motion.div>
                  <LicenceFields value={licence} onChange={setLicence} error={fieldError} problems={problems} />
                  <DegreeFields degrees={degrees} onDegrees={(d) => { setDegrees(d); answered('degrees', 'qualification', 'file'); }} card={card} onCard={setCard} problem={problems.degrees}
                    error={fieldError && ['degrees', 'qualification', 'file'].includes(fieldError.field ?? '') ? said(fieldError.message) : undefined} />
                  <fieldset className="min-w-0 rounded-2xl border border-ink/10 bg-white/45 p-4 sm:col-span-2">
                    <legend className="flex items-center gap-1.5 px-1.5 text-[13px] font-bold text-peach-700"><Wallet className="h-4 w-4" /> What you charge</legend>
                    <FeeFields value={fees} problems={problems} onChange={(f) => { answered(...FEE_FIELDS.filter((k) => f[k as keyof Fees] !== fees[k as keyof Fees])); setFees(f); }} about={docSpecialty && docExp ? { specialty: docSpecialty, years: yearsFrom(docExp), country: licence.country } : undefined} error={fieldError && FEE_FIELDS.includes(fieldError.field ?? '') ? said(fieldError.message) : undefined} />
                    <p className="mt-3 text-[12px] font-medium text-ink-muted">You can change this later.</p>
                  </fieldset>
                  <motion.div variants={fadeUp} className="sm:col-span-2">
                    <div className="flex items-start gap-2.5 rounded-2xl border border-peach-200 bg-peach-50 px-4 py-3 text-[13px] text-peach-700">
                      <ShieldCheck className="mt-0.5 h-4 w-4 flex-none" />
                      <span>
                        We check your licence first. Look around meanwhile; mothers can book you once it
                        is verified. Only you and our admins see your pictures.
                      </span>
                    </div>
                  </motion.div>
                  {/* an error the server did not pin on one field still has to land somewhere */}
                  {fieldError && !fieldError.field && (
                    <motion.div variants={fadeUp} className="sm:col-span-2">
                      <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-[13px] font-semibold text-rose-700">
                        {said(fieldError.message)}
                      </div>
                    </motion.div>
                  )}
                </>
              )}

              {/* terms + submit (shared) */}
              <div className="sm:col-span-2">
              <motion.label variants={fadeUp} className="flex cursor-pointer items-start gap-2.5 text-sm text-ink-soft">
                <input
                  type="checkbox"
                  required
                  checked={agreed}
                  onChange={(e) => { setAgreed(e.target.checked); answered('terms'); }}
                  className={cn('mt-0.5 h-4 w-4 rounded border-ink/20', role === 'doctor' ? 'accent-peach-600' : 'accent-brand-600')}
                />
                <span>
                  {/* the same document the profile opens later, over the form
                      rather than away from it — what she has typed stays */}
                  {say('I agree to the')}{' '}
                  <button type="button" onClick={() => setTerms('terms')} className="font-semibold text-ink underline decoration-ink/25 underline-offset-4 hover:decoration-ink">{say('Terms')}</button>
                  {' '}{say('and')}{' '}
                  <button type="button" onClick={() => setTerms('privacy')} className="font-semibold text-ink underline decoration-ink/25 underline-offset-4 hover:decoration-ink">{say('Privacy Policy')}</button>
                  {' '}{say('(version {v}).', { v: TERMS_VERSION })}
                </span>
              </motion.label>
              <Problem text={note('terms')} />
              </div>
              <TermsModal
                open={terms !== null}
                onClose={() => setTerms(null)}
                part={terms ?? 'terms'}
                reader={role}
                accent={role === 'doctor' ? 'peach' : 'blue'}
              />

              <motion.div variants={fadeUp} className="sm:col-span-2">
                <LiquidButton
                  type="submit"
                  size="lg"
                  variant={role === 'doctor' ? 'peach' : 'primary'}
                  className="w-full"
                  iconRight={<ArrowRight className="h-[18px] w-[18px]" />}
                >
                  {submitting ? say('Creating account…') : role === 'doctor' ? 'Create clinician account' : say('Create account')}
                </LiquidButton>
              </motion.div>
              </motion.form>
            </div>
          </motion.div>

          <p className="mt-7 text-center text-sm text-ink-soft">
            {say('Already have an account?')}{' '}
            <Link to="/signin" className={cn('font-semibold hover:underline', role === 'doctor' ? 'text-peach-600' : 'text-brand-600')}>
              {say('Sign in')}
            </Link>
          </p>
        </div>
      </motion.div>
    </div>
  );
}
