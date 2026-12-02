/**
 * The sidebar's animated glyphs.
 *
 * Every icon is 2D SVG on a 24px grid, drawn with the same stroke weight, and
 * animates only while its row is hovered or focused:
 *   Apps    — one box of the grid lifts out
 *   Schedule— the calendar's day cell fills in
 *   Goals   — the checklist lines write themselves
 *   Vault   — the lock rotates open
 */

type IconProps = { className?: string };

export function AppsIcon({ className }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden className={`nav-glyph icon-boxes ${className ?? ""}`}>
      <rect x="3.5" y="3.5" width="7" height="7" rx="2" stroke="currentColor" strokeWidth="1.5" />
      <rect x="13.5" y="3.5" width="7" height="7" rx="2" stroke="currentColor" strokeWidth="1.5" className="box box-tr" />
      <rect x="3.5" y="13.5" width="7" height="7" rx="2" stroke="currentColor" strokeWidth="1.5" />
      <rect x="13.5" y="13.5" width="7" height="7" rx="2" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  );
}

export function ScheduleIcon({ className }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden className={`nav-glyph icon-calendar ${className ?? ""}`}>
      <rect x="3.5" y="5" width="17" height="15.5" rx="3" stroke="currentColor" strokeWidth="1.5" />
      <path d="M8 3v3.5M16 3v3.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      <path d="M3.5 9.5h17" stroke="currentColor" strokeWidth="1.5" />
      <rect x="7" y="12.5" width="4.5" height="4.5" rx="1.4" className="day" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  );
}

export function GoalsIcon({ className }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden className={`nav-glyph icon-checklist ${className ?? ""}`}>
      <rect x="3.5" y="3.5" width="17" height="17" rx="4" stroke="currentColor" strokeWidth="1.5" />
      <path d="M8 9.5h8" className="line line-1" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      <path d="M8 14.5h8" className="line line-2" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      <path d="M8 19h5" className="line line-3" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

export function VaultIcon({ className }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden className={`nav-glyph icon-vault ${className ?? ""}`}>
      <rect x="3.5" y="8.5" width="17" height="12" rx="3.4" stroke="currentColor" strokeWidth="1.5" />
      <circle cx="12" cy="14.5" r="2.6" stroke="currentColor" strokeWidth="1.5" />
      <path d="M12 17.1v1.4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      <path
        d="M8.5 8.5V6.6a3.5 3.5 0 0 1 7 0v1.9"
        className="shackle"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function SettingsIcon({ className }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden className={`nav-glyph icon-gear ${className ?? ""}`}>
      <circle cx="12" cy="12" r="3.2" stroke="currentColor" strokeWidth="1.5" />
      <path
        d="M19.3 14.2a1.7 1.7 0 0 0 .34 1.87l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.7 1.7 0 0 0-1.87-.34 1.7 1.7 0 0 0-1.03 1.56V20a2 2 0 1 1-4 0v-.09a1.7 1.7 0 0 0-1.11-1.56 1.7 1.7 0 0 0-1.87.34l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.7 1.7 0 0 0 .34-1.87 1.7 1.7 0 0 0-1.56-1.03H4a2 2 0 1 1 0-4h.09a1.7 1.7 0 0 0 1.56-1.11 1.7 1.7 0 0 0-.34-1.87l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.7 1.7 0 0 0 1.87.34H10a1.7 1.7 0 0 0 1.03-1.56V4a2 2 0 1 1 4 0v.09a1.7 1.7 0 0 0 1.03 1.56 1.7 1.7 0 0 0 1.87-.34l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.7 1.7 0 0 0-.34 1.87V10a1.7 1.7 0 0 0 1.56 1.03H20a2 2 0 1 1 0 4h-.09a1.7 1.7 0 0 0-1.56 1.03Z"
        stroke="currentColor"
        strokeWidth="1.3"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function ProvidersIcon({ className }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden className={`nav-glyph icon-key ${className ?? ""}`}>
      <circle cx="8" cy="8" r="4.2" stroke="currentColor" strokeWidth="1.5" />
      <path d="M11 11l8.5 8.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      <path d="M16 16l2-2 1.8 1.8-2 2" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
