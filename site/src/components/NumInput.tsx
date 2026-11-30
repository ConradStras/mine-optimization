import { useEffect, useState } from 'react';

interface Props {
  /** Value in display units. */
  value: number;
  onChange: (v: number) => void;
  label: string;
  unit?: string;
  prefix?: string;
  digits?: number;
  min?: number;
  /** Marks a value that differs from its preset. */
  changed?: boolean;
  className?: string;
}

/** A compact number box for tables: commits on Enter or blur, Escape reverts. */
export function NumInput({
  value,
  onChange,
  label,
  unit,
  prefix,
  digits = 2,
  min = 0,
  changed,
  className,
}: Props) {
  const fmt = (v: number) => (Number.isFinite(v) ? String(Number(v.toFixed(digits))) : '');
  const [text, setText] = useState(fmt(value));
  useEffect(() => setText(fmt(value)), [value, digits]); // eslint-disable-line react-hooks/exhaustive-deps
  const commit = () => {
    const v = Number(text.replace(/[\s,]/g, ''));
    if (Number.isFinite(v) && v >= min) {
      if (Math.abs(v - value) > 1e-12) onChange(v);
    } else setText(fmt(value));
  };
  return (
    <span className={`numin${changed ? ' is-changed' : ''}${className ? ` ${className}` : ''}`}>
      {prefix && <span className="numin__affix">{prefix}</span>}
      <input
        inputMode="decimal"
        aria-label={label}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={commit}
        onFocus={(e) => e.target.select()}
        onKeyDown={(e) => {
          if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
          if (e.key === 'Escape') {
            setText(fmt(value));
            (e.target as HTMLInputElement).blur();
          }
        }}
      />
      {unit && <span className="numin__affix">{unit}</span>}
    </span>
  );
}
