import { useEffect, useState } from 'react';
import { BadgeCheck, Globe, Landmark } from 'lucide-react';
import { api } from '@/lib/api';
import type { RegisterOption } from '@/data/care';
import { FloatingInput } from '@/components/ui/FloatingInput';
import { GlassSelect } from '@/components/ui/GlassSelect';

export interface LicenceAnswer { country: string; council: string; number: string }

/** What the form shows until, or if ever, the list has not arrived. */
const HOME: RegisterOption = { code: 'BD', country: 'Bangladesh', council: 'BMDC', label: 'BMDC registration number', example: 'A-12345', check: 'manual' };

/**
 * The licence: which country, and the number as that country's council calls
 * it. Kept outside the form's own fields, because the label changes with the
 * country and the number typed so far must not be lost.
 */
export function LicenceFields({ value, onChange, error, problems }: {
  value: LicenceAnswer;
  onChange: (v: LicenceAnswer) => void;
  error?: { field?: string; message: string } | null;
  /** several at once, by field: what the sign-up form found missing */
  problems?: Record<string, string>;
}) {
  const [options, setOptions] = useState<RegisterOption[]>([HOME]);
  useEffect(() => {
    let live = true;
    api.doctorRegisters().then((list) => { if (live && list.length) setOptions(list); }).catch(() => { /* Bangladesh alone still works */ });
    return () => { live = false; };
  }, []);

  const chosen = options.find((o) => o.code === value.country) ?? HOME;
  const at = (field: string) => problems?.[field] ?? (error?.field === field ? error.message : undefined);
  return (
    <>
      <div className="sm:col-span-2">
        <GlassSelect label="Country you are registered in" icon={<Globe className="h-[18px] w-[18px]" />} accent="peach" value={chosen.country}
          options={options.map((o) => o.country)} onChange={(name) => onChange({ ...value, country: options.find((o) => o.country === name)?.code ?? 'BD' })} />
        {at('licenseCountry') && <p className="mt-1.5 px-1 text-[12px] font-semibold text-rose-600">{at('licenseCountry')}</p>}
      </div>
      {chosen.code === 'XX' && (
        <div className="sm:col-span-2" onChange={(e) => onChange({ ...value, council: (e.target as HTMLInputElement).value })}>
          <FloatingInput id="d-council" label="Country and its medical council" icon={<Landmark className="h-[18px] w-[18px]" />} accent="peach" required defaultValue={value.council}
            error={at('licenseCouncil')} hint="We may ask you for a certificate of good standing from them." />
        </div>
      )}
      <div className="sm:col-span-2" onChange={(e) => onChange({ ...value, number: (e.target as HTMLInputElement).value })}>
        <FloatingInput id="d-license" label={chosen.label} icon={<BadgeCheck className="h-[18px] w-[18px]" />} accent="peach" required defaultValue={value.number}
          error={at('licenseNo')} hint={`For example: ${chosen.example}`} />
      </div>
    </>
  );
}
