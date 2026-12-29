import { motion, AnimatePresence, useScroll, useMotionValueEvent } from 'framer-motion';
import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Activity, ChevronDown, Download, LogOut, Menu, X } from 'lucide-react';
import { LiquidButton } from '@/components/ui/LiquidButton';
import { ANDROID_APPS, appDownloadUrl, type AndroidApp } from '@/data/apps';
import { useAuth } from '@/lib/auth';
import { cn } from '@/lib/cn';
import { spring } from '@/lib/motion';
import { isNative } from '@/lib/native';
import { LanguageSwitch } from '@/components/ui/LanguageSwitch';
import { SteadyLabel, useT, type TKey } from '@/i18n';

interface NavLink {
  label: TKey;
  href: string;
  route?: boolean;
}

/*
 * The marketing links. In the app there is no marketing site behind them —
 * "/" is her portal — so the app's bar carries only the account.
 */
const links: NavLink[] = isNative ? [] : [
  { label: 'site.features', href: '#features' },
  { label: 'site.howItWorks', href: '#journey' },
  { label: 'site.plans', href: '/plans', route: true },
  { label: 'site.story', href: '/about', route: true },
  { label: 'site.clinicians', href: '#cta' },
];

export function Navbar() {
  const { t } = useT();
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);
  const [hovered, setHovered] = useState<number | null>(null);
  const { scrollY } = useScroll();
  const navigate = useNavigate();
  const location = useLocation();
  /*
   * The same bar sits on the marketing pages and on both portals. Signed
   * out it sells the product; signed in it must not — a mother on her own
   * dashboard was being offered "Sign in" and "Get started", and on a phone
   * the menu had no way out at all. So the right-hand end follows the
   * account: her portal and a sign-out, or the two calls to action.
   */
  const { user, signOut } = useAuth();
  const portal = user?.role === 'clinician' ? '/doctor' : user?.role === 'admin' ? '/admin' : '/mother';
  const onPortal = location.pathname === portal;
  /*
   * The full bar shows from xl (1280px) and stops growing at max-w-6xl, so
   * it has one width to fit, in both languages: every label is a SteadyLabel,
   * and nothing in the bar moves when she switches. Signed in but away from
   * her portal there is one button more, so there "Sign out" is an icon
   * (named for screen readers and on hover).
   */
  const compact = Boolean(user) && !onPortal;
  const leave = async () => {
    setOpen(false);
    await signOut();
    navigate('/signin');
  };

  useMotionValueEvent(scrollY, 'change', (y) => setScrolled(y > 24));

  const activeIndex = links.findIndex((l) => l.route && l.href === location.pathname);
  const showIndex = hovered ?? (activeIndex >= 0 ? activeIndex : null);

  // Links work from any page: hash links jump home (if needed) and smooth-scroll.
  const go = (l: NavLink) => {
    setOpen(false);
    if (l.route) {
      navigate(l.href);
      window.scrollTo({ top: 0 });
      return;
    }
    if (location.pathname === '/') {
      document.querySelector(l.href)?.scrollIntoView({ behavior: 'smooth' });
    } else {
      navigate('/');
      setTimeout(() => document.querySelector(l.href)?.scrollIntoView({ behavior: 'smooth' }), 160);
    }
  };

  const goHome = () => {
    if (location.pathname === '/') window.scrollTo({ top: 0, behavior: 'smooth' });
    else navigate('/');
  };

  /*
   * "Get the app": a small menu offering the two APKs, each link downloading
   * straight away. Not in the app — she already has it. Closes on a pick, a
   * click anywhere else, or Escape.
   */
  const [appsOpen, setAppsOpen] = useState(false);
  const appsRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!appsOpen) return;
    const away = (e: PointerEvent) => {
      if (!appsRef.current?.contains(e.target as Node)) setAppsOpen(false);
    };
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setAppsOpen(false);
    document.addEventListener('pointerdown', away);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('pointerdown', away);
      document.removeEventListener('keydown', esc);
    };
  }, [appsOpen]);

  return (
    <motion.header
      initial={{ y: -80, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      transition={{ ...spring, delay: 0.1 }}
      className="fixed inset-x-0 top-0 z-50 flex justify-center px-4 pt-4"
    >
      <nav
        className={cn(
          'flex w-full max-w-6xl items-center gap-3 rounded-2xl px-4 py-2.5 transition-all duration-500',
          scrolled
            ? 'glass-strong shadow-float'
            : 'border border-white/40 bg-white/45 shadow-soft backdrop-blur-md',
        )}
      >
        {/* brand */}
        <button onClick={goHome} className="flex shrink-0 items-center gap-2.5 pl-1">
          <span className="grid h-9 w-9 place-items-center rounded-xl bg-gradient-to-br from-brand-500 to-brand-700 shadow-glow">
            <Activity className="h-[18px] w-[18px] text-white" strokeWidth={2.4} />
          </span>
          <span className="text-[17px] font-bold tracking-tight text-ink">
            Maternal<span className="text-gradient">Care+</span>
          </span>
        </button>

        {/* desktop links, midway between the name and the language switch — sliding pill indicator follows hover / active */}
        <div className="relative mx-auto hidden items-center gap-1 pl-3 xl:flex" onMouseLeave={() => setHovered(null)}>
          {links.map((l, i) => (
            <button
              key={l.href}
              onMouseEnter={() => setHovered(i)}
              onClick={() => go(l)}
              className={cn(
                'relative whitespace-nowrap rounded-xl px-2 py-2 text-[13.5px] font-medium transition-colors duration-200',
                showIndex === i ? 'text-ink' : 'text-ink-soft hover:text-ink',
              )}
            >
              {showIndex === i && (
                <motion.span
                  layoutId="navPill"
                  transition={{ type: 'spring', stiffness: 400, damping: 32 }}
                  className="absolute inset-0 -z-10 rounded-xl bg-white/75 shadow-soft ring-1 ring-white/60"
                />
              )}
              <span className="relative z-10"><SteadyLabel k={l.label} /></span>
            </button>
          ))}
        </div>

        <div className="hidden shrink-0 items-center gap-2 whitespace-nowrap xl:flex">
          {/* without its icon: that room keeps the links in the middle, away from the name */}
          <LanguageSwitch className="[&>svg]:hidden" />
          {!isNative && (
            <div ref={appsRef} className="relative">
              <button
                onClick={() => setAppsOpen((v) => !v)}
                aria-expanded={appsOpen}
                aria-haspopup="menu"
                aria-label={t('site.getApp')}
                title={t('site.getApp')}
                className={cn(
                  'inline-flex h-9 items-center gap-1.5 rounded-xl px-3 text-[13px] font-semibold transition-colors',
                  appsOpen ? 'bg-white/75 text-ink' : 'text-ink-soft hover:bg-white/60 hover:text-ink',
                )}
              >
                <Download className="h-4 w-4" />
                <SteadyLabel k="site.getApp" />
                <ChevronDown className={cn('h-3.5 w-3.5 transition-transform', appsOpen && 'rotate-180')} />
              </button>
              <AnimatePresence>
                {appsOpen && (
                  <motion.div
                    role="menu"
                    initial={{ opacity: 0, y: -6, scale: 0.98 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: -6, scale: 0.98 }}
                    transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                    className="absolute right-0 top-full mt-2 w-64 origin-top-right rounded-2xl glass-strong p-1.5 shadow-float"
                  >
                    <div className="px-2.5 pb-1 pt-1.5 text-[11px] font-semibold uppercase tracking-wider text-ink-faint">
                      {t('site.androidApps')}
                    </div>
                    {ANDROID_APPS.map((a) => (
                      <AppDownload key={a.file} app={a} onPick={() => setAppsOpen(false)} />
                    ))}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          )}
          {user ? (
            <>
              {!onPortal && (
                <LiquidButton variant="ghost" size="sm" onClick={() => navigate(portal)}>
                  <SteadyLabel k={user.role === 'clinician' ? 'site.clinic' : 'site.dashboard'} />
                </LiquidButton>
              )}
              <LiquidButton
                variant="ghost" size="sm" className={cn(compact && 'gap-0 px-2.5')}
                onClick={leave} icon={<LogOut className="h-4 w-4" />} label={t('site.signOut')}
              >
                {!compact && <SteadyLabel k="site.signOut" />}
              </LiquidButton>
            </>
          ) : (
            <>
              <LiquidButton variant="ghost" size="sm" onClick={() => navigate('/signin')}>
                <SteadyLabel k="site.signIn" />
              </LiquidButton>
              <LiquidButton size="sm" onClick={() => navigate('/register')}>
                <SteadyLabel k="site.getStarted" />
              </LiquidButton>
            </>
          )}
        </div>

        {/* mobile toggle */}
        <button
          onClick={() => setOpen((v) => !v)}
          className="ml-auto grid h-10 w-10 place-items-center rounded-xl glass-strong text-ink xl:hidden"
          aria-label={t('site.menu')}
        >
          {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </nav>

      {/* mobile sheet */}
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: -12, filter: 'blur(8px)' }}
            animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
            exit={{ opacity: 0, y: -12, filter: 'blur(8px)' }}
            transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
            className="absolute inset-x-4 top-[76px] rounded-3xl glass-strong p-4 shadow-glass xl:hidden"
          >
            <div className="flex flex-col gap-1">
              {links.map((l) => (
                <button
                  key={l.href}
                  onClick={() => go(l)}
                  className={cn(
                    'rounded-xl px-4 py-3 text-left text-sm font-medium transition-colors',
                    l.route && l.href === location.pathname
                      ? 'bg-white/70 text-ink'
                      : 'text-ink-soft hover:bg-white/70 hover:text-ink',
                  )}
                >
                  {t(l.label)}
                </button>
              ))}
              <div className="mt-1 border-t border-white/60 px-4 pt-2">
                <LanguageSwitch />
              </div>
              {!isNative && (
                <div className="mt-1 border-t border-white/60 pt-2">
                  <div className="px-4 pb-1 text-[11px] font-semibold uppercase tracking-wider text-ink-faint">
                    {t('site.getApp')}
                  </div>
                  {ANDROID_APPS.map((a) => (
                    <AppDownload key={a.file} app={a} onPick={() => setOpen(false)} />
                  ))}
                </div>
              )}
              <div className="mt-2 flex gap-2">
                {user ? (
                  <>
                    {!onPortal && (
                      <LiquidButton variant="glass" size="sm" className="flex-1" onClick={() => { setOpen(false); navigate(portal); }}>
                        {user.role === 'clinician' ? t('site.clinic') : t('site.dashboard')}
                      </LiquidButton>
                    )}
                    <LiquidButton variant="glass" size="sm" className="flex-1" onClick={leave} icon={<LogOut className="h-4 w-4" />}>
                      {t('site.signOut')}
                    </LiquidButton>
                  </>
                ) : (
                  <>
                    <LiquidButton variant="glass" size="sm" className="flex-1" onClick={() => { setOpen(false); navigate('/signin'); }}>
                      {t('site.signIn')}
                    </LiquidButton>
                    <LiquidButton size="sm" className="flex-1" onClick={() => { setOpen(false); navigate('/register'); }}>
                      {t('site.getStarted')}
                    </LiquidButton>
                  </>
                )}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.header>
  );
}

/** One row of the "Get the app" menu: a plain link that downloads the APK. */
function AppDownload({ app, onPick }: { app: AndroidApp; onPick: () => void }) {
  const { t } = useT();
  const label = app.file === 'guardian.apk' ? t('site.guardianApp') : t('site.maternalApp');
  const note = app.file === 'guardian.apk' ? t('site.guardianAppNote') : t('site.maternalAppNote');
  return (
    <a
      role="menuitem"
      href={appDownloadUrl(app)}
      download={app.file}
      onClick={onPick}
      className="flex items-center gap-3 rounded-xl px-2.5 py-2 transition-colors hover:bg-white/80"
    >
      <span className="grid h-8 w-8 flex-none place-items-center rounded-xl bg-gradient-to-br from-brand-500 to-brand-700">
        <app.icon className="h-4 w-4 text-white" strokeWidth={2.2} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[13px] font-bold leading-tight text-ink">{label}</span>
        <span className="block truncate text-[11px] font-medium text-ink-soft">{note}</span>
      </span>
      <Download className="h-4 w-4 flex-none text-brand-500" />
    </a>
  );
}
