import { ArrowUpRight, Briefcase, FolderGit2, Mail, PersonStanding } from 'lucide-react';
import { cn } from '@/utils/cn';

/**
 * @file footer.tsx
 *
 * The global site footer for the Xai Intelligence Workspace. A calm, modern
 * closing band that mirrors the app's dark/cyan theme: a brand column, three
 * navigation columns (Xai product, its parent company Raco AI, and resources),
 * a developer credit with outbound social links, and a legal baseline.
 *
 * @architecture
 * A pure React Server Component — it holds no state and no effects, so it ships
 * zero client JavaScript. Every interaction is expressed with CSS
 * (`transition-colors`, `group-hover`), and all link/label data lives in the
 * {@link FOOTER_COLUMNS} / {@link DEVELOPER} constants so copy edits never touch
 * markup. Colours are driven entirely by the `@theme` tokens in `globals.css`
 * (`bg-background`, `text-foreground`, `text-muted`, `border-border`,
 * `text-accent`) so the footer stays in lock-step with the rest of the site.
 */

// ─── Link data ────────────────────────────────────────────────────────────────

interface FooterLink {
  label: string;
  href: string;
  /** Marks an outbound link so an ↗ glyph and the correct `rel` are applied. */
  external?: boolean;
}

interface FooterColumn {
  heading: string;
  links: FooterLink[];
}

/**
 * The three navigation columns. `Xai Product` deep-links to on-page sections;
 * `Raco AI` (the parent company) and `Resources` point outward. Replace the
 * `#` placeholders with real destinations as those pages come online.
 */
const FOOTER_COLUMNS: FooterColumn[] = [
  {
    heading: 'Xai Product',
    links: [
      { label: 'Insight Flow', href: '#' },
      { label: 'Automation Layer', href: '#automation-layer' },
      { label: 'Live Dashboard', href: '#' },
      { label: 'Pricing', href: '#' },
      { label: 'Changelog', href: '#' },
    ],
  },
  {
    heading: 'Raco AI',
    links: [
      { label: 'About', href: 'https://raco.ai', external: true },
      { label: 'Research', href: 'https://raco.ai', external: true },
      { label: 'Careers', href: 'https://raco.ai', external: true },
      { label: 'Contact', href: 'mailto:hello@raco.ai' },
    ],
  },
  {
    heading: 'Resources',
    links: [
      { label: 'Documentation', href: '#' },
      { label: 'API Reference', href: '#' },
      { label: 'System Status', href: '#' },
      { label: 'Privacy Policy', href: '#' },
      { label: 'Terms of Service', href: '#' },
    ],
  },
];

/**
 * The website's author. Edit the `links` to point at your real profiles — these
 * are the developer's own outbound handles, distinct from the company links
 * above (which describe the Xai product and its parent, Raco AI).
 */
const DEVELOPER = {
  name: 'Sifat Bin Asad',
  role: 'Frontend Architect & Creative Technologist',
  socials: [
    { label: 'GitHub', href: 'https://github.com/sii-fu', icon: FolderGit2 },
    { label: 'LinkedIn', href: 'https://www.linkedin.com/in/sifatbinasad/', icon: Briefcase },
    { label: 'X / Twitter', href: 'https://sifatbinasad.vercel.app/', icon: PersonStanding },
    { label: 'Email', href: 'mailto:sifatbinasad@gmail.com', icon: Mail },
  ],
} as const;

const YEAR = new Date().getFullYear();

// ─── Footer ───────────────────────────────────────────────────────────────────

/**
 * **Footer** — the site-wide closing band. Mounted once at the bottom of the
 * page composition; requires no props.
 */
export function Footer() {
  return (
    <footer className="relative overflow-hidden border-t border-border bg-background">
      {/* Accent hairline + soft glow seating the footer against the section above. */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-accent/60 to-transparent"
      />
      <div
        aria-hidden
        className="pointer-events-none absolute -top-24 left-1/2 h-48 w-[42rem] max-w-full -translate-x-1/2 rounded-full bg-accent/10 blur-3xl"
      />

      <div className="relative mx-auto max-w-7xl px-6 py-16">
        <div className="grid gap-12 lg:grid-cols-[1.6fr_1fr_1fr_1fr]">
          {/* ── Brand column ── */}
          <div>
            <a href="#" className="inline-flex items-center gap-2">
              <span className="flex items-center gap-0.5">
                <span className="h-2.5 w-2.5 rounded-full bg-accent" />
                <span className="h-2.5 w-2.5 rounded-full bg-accent-light" />
              </span>
              <span className="font-display text-lg font-semibold text-foreground">Xai</span>
            </a>
            <p className="mt-4 max-w-xs text-sm leading-relaxed text-muted">
              The intelligence workspace that turns raw signals into verified insight — and verified
              insight into autonomous, governed execution.
            </p>

            {/* Developer socials */}
            <div className="mt-6 flex items-center gap-2.5">
              {DEVELOPER.socials.map(({ label, href, icon: Icon }) => (
                <a
                  key={label}
                  href={href}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={label}
                  className={cn(
                    'flex h-9 w-9 items-center justify-center rounded-lg border border-border/80 text-muted',
                    'transition-colors duration-300 hover:border-accent/60 hover:text-accent',
                  )}
                >
                  <Icon className="h-4 w-4" strokeWidth={1.75} />
                </a>
              ))}
            </div>
          </div>

          {/* ── Navigation columns ── */}
          {FOOTER_COLUMNS.map((column) => (
            <nav key={column.heading} aria-label={column.heading}>
              <h3 className="font-mono text-xs tracking-widest text-muted/70 uppercase">
                {column.heading}
              </h3>
              <ul className="mt-4 space-y-3">
                {column.links.map((link) => (
                  <li key={link.label}>
                    <a
                      href={link.href}
                      {...(link.external
                        ? { target: '_blank', rel: 'noopener noreferrer' }
                        : {})}
                      className="group inline-flex items-center gap-1 text-sm text-muted transition-colors duration-300 hover:text-foreground"
                    >
                      {link.label}
                      {link.external && (
                        <ArrowUpRight className="h-3.5 w-3.5 opacity-0 transition-opacity duration-300 group-hover:opacity-100" />
                      )}
                    </a>
                  </li>
                ))}
              </ul>
            </nav>
          ))}
        </div>

        {/* ── Baseline ── */}
        <div className="mt-14 flex flex-col gap-4 border-t border-border pt-8 text-sm text-muted/80 md:flex-row md:items-center md:justify-between">
          <p>
            © {YEAR} Raco AI. All rights reserved. Xai is a product of{' '}
            <a
              href="https://raco.ai"
              target="_blank"
              rel="noopener noreferrer"
              className="text-muted transition-colors hover:text-foreground"
            >
              Raco AI
            </a>
            .
          </p>

          <p>
            Designed &amp; built by{' '}
            <a
              href={DEVELOPER.socials[2].href}
              target="_blank"
              rel="noopener noreferrer"
              className="font-medium text-foreground transition-colors hover:text-accent"
            >
              {DEVELOPER.name}
            </a>
            <span className="text-muted/60"> · {DEVELOPER.role}</span>
          </p>
        </div>
      </div>
    </footer>
  );
}
