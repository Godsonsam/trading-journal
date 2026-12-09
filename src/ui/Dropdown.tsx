'use client';
// Custom dropdown. Works with touch, mouse and keyboard (arrows, Home, End, Enter, Escape),
// closes when you tap outside, and opens upward when there is no room below.
import { useEffect, useId, useRef, useState } from 'react';
import { Icon } from './icons.tsx';

export interface DropdownOption {
  value: string;
  label: string;
  hint?: string;
}

export function Dropdown({ value, onChange, options, placeholder = 'Select...', ariaLabel, pill = false, disabled = false }: {
  value: string;
  onChange: (v: string) => void;
  options: DropdownOption[];
  placeholder?: string;
  ariaLabel: string;
  pill?: boolean;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [dir, setDir] = useState<'down' | 'up'>('down');
  const root = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const uid = useId();
  const selected = options.findIndex((o) => o.value === value);

  const openMenu = () => {
    if (disabled) return;
    const r = root.current?.getBoundingClientRect();
    if (r) {
      const below = window.innerHeight - r.bottom;
      setDir(below < 300 && r.top > below ? 'up' : 'down');
    }
    setActive(selected >= 0 ? selected : 0);
    setOpen(true);
  };
  const choose = (i: number) => {
    const o = options[i];
    if (o) onChange(o.value);
    setOpen(false);
  };

  // Tap or click outside closes the menu.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (root.current && !root.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', onDown);
    return () => document.removeEventListener('pointerdown', onDown);
  }, [open]);

  // Keep the highlighted option in view.
  useEffect(() => {
    if (open && active >= 0) list.current?.children[active]?.scrollIntoView({ block: 'nearest' });
  }, [open, active]);

  const onKeyDown = (e: { key: string; preventDefault(): void }) => {
    if (!open) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        openMenu();
      }
      return;
    }
    const last = options.length - 1;
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => Math.min(last, a + 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(0, a - 1)); }
    else if (e.key === 'Home') { e.preventDefault(); setActive(0); }
    else if (e.key === 'End') { e.preventDefault(); setActive(last); }
    else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); choose(active); }
    else if (e.key === 'Escape') { e.preventDefault(); setOpen(false); }
    else if (e.key === 'Tab') setOpen(false);
  };

  const current = selected >= 0 ? options[selected] : undefined;
  return (
    <div className={`dd${pill ? ' dd-pill' : ''}`} ref={root}>
      <button
        type="button" className="dd-btn" disabled={disabled} aria-label={ariaLabel} aria-haspopup="listbox" aria-expanded={open}
        aria-controls={`${uid}-list`} aria-activedescendant={open && active >= 0 ? `${uid}-o${active}` : undefined}
        onClick={() => (open ? setOpen(false) : openMenu())} onKeyDown={onKeyDown}
      >
        <span className={current ? 'dd-value' : 'dd-value dd-placeholder'}>{current ? current.label : placeholder}</span>
        <Icon name="down" size={18} className="dd-chev" />
      </button>
      {open && (
        <ul id={`${uid}-list`} role="listbox" aria-label={ariaLabel} className="dd-menu" data-dir={dir} ref={list}>
          {options.length === 0 && <li className="dd-opt" style={{ cursor: 'default', color: 'var(--muted)' }}>Nothing to choose yet</li>}
          {options.map((o, i) => (
            <li
              key={o.value} id={`${uid}-o${i}`} role="option" aria-selected={i === selected} data-active={i === active} className="dd-opt"
              onPointerEnter={() => setActive(i)} onClick={() => choose(i)}
            >
              <span>
                {o.label}
                {o.hint && <span className="dd-hint">{o.hint}</span>}
              </span>
              {i === selected && <Icon name="check" size={18} />}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
