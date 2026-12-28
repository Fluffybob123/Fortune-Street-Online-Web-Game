import { Link, NavLink } from "react-router-dom";
import { BrandMark } from "../art/Glyphs";

const navLinkClass = ({ isActive }: { isActive: boolean }) =>
  `whitespace-nowrap rounded-full px-2 py-1 text-[0.78rem] font-extrabold transition sm:px-2.5 sm:text-[0.84rem] ${
    isActive ? "bg-ink text-cream" : "text-ink hover:bg-ink/10"
  }`;

export function SiteHeader({ resumeAvailable = false }: { resumeAvailable?: boolean }) {
  return (
    <header className="sticky top-0 z-40 border-b-2 border-ink/80 bg-cream/95 backdrop-blur">
      <div className="mx-auto flex max-w-[1400px] items-center justify-between gap-2 px-3 py-1.5 sm:gap-3 sm:px-4">
        <Link to="/" className="group flex min-w-0 items-center gap-2" aria-label="Fortune Avenue home">
          <BrandMark size={32} className="shrink-0 transition group-hover:-rotate-3" />
          <span className="min-w-0">
            <span className="block truncate font-display text-base font-black leading-none tracking-tight sm:text-lg">
              Fortune Avenue
            </span>
            <span className="hidden text-[0.66rem] font-extrabold uppercase tracking-[0.18em] text-ink-soft sm:block">
              A storybook market game
            </span>
          </span>
        </Link>
        <nav aria-label="Main navigation" className="flex shrink-0 items-center gap-0.5 sm:gap-2">
          <NavLink to="/" end className={navLinkClass}>
            Home
          </NavLink>
          <NavLink to="/how-to-play" className={navLinkClass}>
            How to Play
          </NavLink>
          <NavLink to="/setup" className={navLinkClass}>
            Play Local
          </NavLink>
          {resumeAvailable ? (
            <NavLink to="/game" className={({ isActive }) => `${navLinkClass({ isActive })} hidden sm:inline-flex`}>
              Resume
            </NavLink>
          ) : null}
        </nav>
      </div>
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className="mx-auto max-w-[1400px] px-4 pb-6 pt-7 text-center text-xs font-bold text-ink-soft sm:px-4">
      <div className="story-divider mb-4 opacity-60" aria-hidden="true" />
      <p>Fortune Avenue · An original storybook market game for 2–4 players.</p>
      <p className="mt-1 font-semibold">Played entirely in your browser. No accounts and no external game services.</p>
    </footer>
  );
}
