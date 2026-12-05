export function CoreGlyph({ size = 20 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="8.4" stroke="currentColor" strokeOpacity="0.5" strokeWidth="0.9" />
      <circle cx="12" cy="12" r="3.1" fill="currentColor" fillOpacity="0.9" />
      <path
        d="M12 3.6v5M12 15.4v5M3.6 12h5M15.4 12h5M6 6l3.2 3.2M14.8 14.8L18 18M18 6l-3.2 3.2M9.2 14.8L6 18"
        stroke="currentColor"
        strokeOpacity="0.55"
        strokeWidth="0.9"
        strokeLinecap="round"
      />
    </svg>
  );
}
