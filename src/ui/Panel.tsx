import { type ReactNode, useEffect, useRef } from 'react';
import { CloseIcon } from './icons';

/** Slides over the growers, so the truck and the rows stay in view while you change things. */
export function Panel({ name, title, onClose, children }: { name: string; title: ReactNode; onClose: () => void; children: ReactNode }) {
  const panel = useRef<HTMLElement>(null);
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });
  // On the window, so Escape also works after you clicked somewhere on the board.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && !document.querySelector('dialog[open]') && close.current();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  useEffect(() => {
    const opener = document.activeElement;
    panel.current?.focus({ preventScroll: true });
    return () => {
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus({ preventScroll: true });
    };
  }, []);
  return (
    <aside ref={panel} className="panel" role="dialog" aria-label={name} tabIndex={-1}>
      <div className="panel-head">
        {title}
        <button type="button" className="tool" onClick={onClose} aria-label="Close">
          <CloseIcon />
        </button>
      </div>
      {children}
    </aside>
  );
}

/** A slider with its name in front and its value behind. */
export function Slider(props: {
  name: string;
  value: number;
  shown: string;
  min?: number;
  max: number;
  step?: number;
  onChange: (value: number) => void;
}) {
  const { name, value, shown, min = 0, max, step = 1, onChange } = props;
  const part = max > min ? (value - min) / (max - min) : 0;
  return (
    <label className="slider">
      <span>{name}</span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        aria-valuetext={shown}
        style={{ '--part': part } as React.CSSProperties}
        onChange={(event) => onChange(Number(event.target.value))}
      />
      <b>{shown}</b>
    </label>
  );
}
