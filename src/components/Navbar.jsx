const categories = ["All", "Movies", "Shows", "Books", "Manga"];

export default function Navbar({ active, onChange, className = "" }) {
  return (
    <nav
      aria-label="Filter library by media type"
      className={`flex flex-nowrap items-center w-fit max-w-full gap-1 overflow-x-auto no-scrollbar scroll-smooth rounded-full border border-[var(--mv-border)] bg-[var(--mv-card)]/90 backdrop-blur-md p-1 shadow-none [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden ${className}`}
    >
      {categories.map((category) => (
        <button
          key={category}
          type="button"
          aria-pressed={active === category}
          onClick={() => onChange(category)}
          className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-medium whitespace-nowrap transition-all sm:px-5 sm:py-2 sm:text-sm ${
            active === category
              ? "bg-[var(--mv-accent)] text-[var(--mv-active-text)] font-semibold shadow-xs"
              : "text-[var(--mv-muted)] hover:text-[var(--mv-text)] hover:bg-black/5 dark:hover:bg-white/5"
          }`}
        >
          {category}
        </button>
      ))}
    </nav>
  );
}