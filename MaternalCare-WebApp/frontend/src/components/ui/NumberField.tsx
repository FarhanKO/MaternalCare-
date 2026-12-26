import { useEffect, useState, type InputHTMLAttributes } from 'react';

/**
 * A number she can type.
 *
 * The − and + buttons alone meant eighty taps from 120 to 200, and a row that
 * stops at 200 taps nobody finishes. It takes Bangla digits and a comma for
 * the decimal point, and keeps "36." on screen while she is still typing it.
 */

const BN_DIGITS = '০১২৩৪৫৬৭৮৯';

/** What she typed, reduced to digits and one decimal point. */
export function digits(raw: string): string {
  const latin = raw
    .replace(/[০-৯]/g, (d) => String(BN_DIGITS.indexOf(d)))
    .replace(/[,٫]/g, '.')
    .replace(/[^0-9.]/g, '');
  const dot = latin.indexOf('.');
  return dot < 0 ? latin : latin.slice(0, dot + 1) + latin.slice(dot + 1).replace(/\./g, '');
}

/** The number in it, or undefined while there is none. */
export const toNumber = (text: string): number | undefined => {
  const t = digits(text);
  return t === '' || t === '.' ? undefined : Number(t);
};

export function NumberField({
  value, onChange, onDone, ...rest
}: {
  value: number | undefined;
  /** every keystroke */
  onChange?: (v: number | undefined) => void;
  /** once, when she leaves the box or presses Enter */
  onDone?: (v: number | undefined) => void;
} & Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'type'>) {
  const [text, setText] = useState(value === undefined ? '' : String(value));

  // the buttons beside it, or a fresh load, changed the number
  useEffect(() => {
    setText((t) => (toNumber(t) === value ? t : value === undefined ? '' : String(value)));
  }, [value]);

  return (
    <input
      {...rest}
      type="text"
      inputMode="decimal"
      autoComplete="off"
      value={text}
      onChange={(e) => {
        const next = digits(e.target.value);
        setText(next);
        onChange?.(toNumber(next));
      }}
      onFocus={(e) => e.currentTarget.select()}
      onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }}
      onBlur={() => {
        const v = toNumber(text);
        setText(v === undefined ? '' : String(v));
        onDone?.(v);
      }}
    />
  );
}
