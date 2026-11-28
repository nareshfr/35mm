export default function GalaxyIcon({ className = "h-3.5 w-3.5", ...props }) {
  return (
    <svg
      width={14}
      height={14}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-label="Taste Galaxy"
      className={`inline-block shrink-0 ${className}`}
      {...props}
    >
      <ellipse cx="12" cy="12" rx="9.2" ry="3.9" transform="rotate(-28 12 12)" />
      <path d="M12 6.8 13.15 10l3.2 1.15-3.2 1.15L12 15.5l-1.15-3.2-3.2-1.15 3.2-1.15L12 6.8Z" />
      <circle cx="18.6" cy="7.3" r="1.1" fill="currentColor" stroke="none" />
    </svg>
  );
}
