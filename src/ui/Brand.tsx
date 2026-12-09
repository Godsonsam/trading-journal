// The TP Edge mark: T and P share one unbroken top line. That line is the take-profit level,
// the thing the whole app exists to get you to reach by keeping your own rules.
export function Mark({ size = 36 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" role="img" aria-label="TP Edge" style={{ flex: 'none' }}>
      <rect width="64" height="64" rx="18" fill="#c2185b" />
      <g fill="none" stroke="#fff" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round">
        <path d="M13 19.5h29" />
        <path d="M25.5 19.5V48" />
        <path d="M42 48V19.5h5.5a8.25 8.25 0 0 1 0 16.5H42" />
      </g>
    </svg>
  );
}

export function Wordmark({ size = 22 }: { size?: number }) {
  return (
    <span className="display" style={{ fontSize: size, fontWeight: 800, lineHeight: 1, letterSpacing: '-0.03em' }}>
      TP <span style={{ color: 'var(--brand-text)' }}>Edge</span>
    </span>
  );
}

export function Lockup() {
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}>
      <Mark size={36} />
      <Wordmark />
    </span>
  );
}
