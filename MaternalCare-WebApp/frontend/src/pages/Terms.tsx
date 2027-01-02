import { useEffect, useState } from 'react';
import { useLocation, useSearchParams } from 'react-router-dom';
import { ScrollText } from 'lucide-react';
import { Navbar } from '@/components/landing/Navbar';
import { Footer } from '@/components/landing/Footer';
import { Badge } from '@/components/ui/Badge';
import { GlassCard } from '@/components/ui/GlassCard';
import { LanguageSwitch } from '@/components/ui/LanguageSwitch';
import { Reveal } from '@/components/ui/Reveal';
import { TermsContent, TermsTabs } from '@/components/ui/TermsContent';
import { cn } from '@/lib/cn';
import { useAuth } from '@/lib/auth';
import { useT, type Lang } from '@/i18n';
import { TERMS_SECTIONS, TERMS_WORDS, type TermsPart, type TermsReader } from '@/data/terms';

/**
 * /terms — the same document the registration form and the profile panel
 * open in a modal, as a page that can be linked to, read before signing up,
 * and reached from the footer. "#privacy" opens on that tab; a section id
 * in the hash ("#who-can-see") scrolls to it. "?for=doctor" opens the doctor's
 * document and "?lang=bn" the Bangla one; without them it is the reader's own.
 */
export default function Terms() {
  const { hash } = useLocation();
  const [params] = useSearchParams();
  const { user } = useAuth();
  const app = useT();
  const id = hash.replace(/^#/, '');
  const asked = TERMS_SECTIONS.find((s) => s.id === id);
  const startPart: TermsPart = id === 'privacy' ? 'privacy' : asked?.part ?? 'terms';
  const [part, setPart] = useState<TermsPart>(startPart);

  const wanted = params.get('for');
  const startReader: TermsReader = asked?.who
    ?? (wanted === 'doctor' || wanted === 'mother' ? wanted : user?.role === 'clinician' ? 'doctor' : 'mother');
  const [reader, setReader] = useState<TermsReader>(startReader);

  /* the link's language first; after that, whichever switch was pressed last */
  const linked = params.get('lang');
  const [lang, setLang] = useState<Lang>(linked === 'en' || linked === 'bn' ? linked : app.lang);
  const [appLang, setAppLang] = useState<Lang>(app.lang);
  if (app.lang !== appLang) { setAppLang(app.lang); setLang(app.lang); }
  const words = TERMS_WORDS[lang];

  useEffect(() => { setPart(startPart); }, [startPart]);
  useEffect(() => { setReader(startReader); }, [startReader]);

  return (
    <div className="min-h-screen">
      <Navbar />
      <main>
        <section className="px-4 pt-24 sm:pt-28">
          <div className="mx-auto max-w-3xl text-center">
            <Reveal className="flex justify-center">
              <Badge icon={<ScrollText className="h-3.5 w-3.5" />}>{words.heading}</Badge>
            </Reveal>
            <Reveal delay={0.05}>
              <h1 className={cn('mt-5 text-balance text-4xl font-extrabold tracking-tight text-ink sm:text-5xl', lang === 'bn' ? 'leading-[1.3]' : 'leading-[1.06]')}>
                {words.titleStart}{' '}
                <span className="font-serif italic font-medium text-brand-600">{words.titleEnd}</span>
              </h1>
            </Reveal>
            <Reveal delay={0.1}>
              <p className="mx-auto mt-5 max-w-xl text-lg leading-relaxed text-ink-soft">
                {words.intro}
              </p>
            </Reveal>
            <Reveal delay={0.15} className="mt-7 flex flex-col items-center gap-3">
              <div className="inline-flex gap-5 text-[13.5px] font-bold">
                {([['mother', words.forMothers], ['doctor', words.forDoctors]] as const).map(([who, label]) => (
                  <button
                    key={who}
                    type="button"
                    aria-pressed={reader === who}
                    onClick={() => setReader(who)}
                    className={cn(
                      'border-b-2 px-0.5 py-1.5 transition-colors',
                      reader === who ? 'border-brand-500 text-ink' : 'border-transparent text-ink-muted hover:text-ink',
                    )}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2">
                <TermsTabs part={part} onChange={setPart} lang={lang} />
                <LanguageSwitch value={lang} onPick={setLang} className="[&>svg]:hidden" />
              </div>
            </Reveal>
          </div>
        </section>

        <section className="px-4 py-12 sm:py-16">
          <div className="mx-auto max-w-3xl">
            <Reveal>
              <GlassCard strong className="p-7 sm:p-10">
                <TermsContent part={part} reader={reader} lang={lang} focus={asked?.part === part ? id : undefined} />
              </GlassCard>
            </Reveal>
          </div>
        </section>
      </main>
      <Footer />
    </div>
  );
}
