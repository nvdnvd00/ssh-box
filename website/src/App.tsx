import { useEffect, useState } from "react";
import {
  Activity,
  ArrowLeftRight,
  ArrowUp,
  Check,
  ChevronDown,
  Code2,
  Columns2,
  Copy,
  Download,
  ExternalLink,
  FolderTree,
  GitBranch,
  Github,
  KeyRound,
  Keyboard,
  Lock,
  Menu,
  Monitor,
  Moon,
  Network,
  Package,
  RefreshCw,
  Search,
  Server,
  Shield,
  ShieldCheck,
  Sparkles,
  Sun,
  Terminal,
  Wrench,
  X,
  Zap,
} from "lucide-react";
import { SHOWCASE_ASSETS, iconSvg } from "./assets";
import {
  FibreCanvas,
  LiveTelemetryRibbon,
  PerspectiveStage,
  Reveal,
  ScrollProgressBar,
  SpotlightCard,
} from "./components/Motion";
import {
  CHANGELOG_URL,
  CLI_SNIPPET,
  CONTENT,
  DOWNLOAD_URLS,
  ISSUES_URL,
  LICENSE_URL,
  MCP_SNIPPET,
  RELEASES_URL,
  REPO_URL,
  SHORTCUTS,
  TOOL_INSTALLER_PACKAGES,
  type Lang,
  type OsKey,
  type Theme,
} from "./content";

function detectOs(): OsKey {
  if (typeof navigator === "undefined") return "macos";
  const ua = navigator.userAgent.toLowerCase();
  if (ua.includes("win")) return "windows";
  if (ua.includes("linux")) return "linux";
  return "macos";
}

function getPrimaryDownloadUrl(os: OsKey): string {
  if (os === "windows") return DOWNLOAD_URLS.windows;
  if (os === "linux") return DOWNLOAD_URLS.linuxAppImage;
  return DOWNLOAD_URLS.macos;
}

const FEATURE_ICONS = [
  Columns2,
  Search,
  RefreshCw,
  FolderTree,
  ArrowLeftRight,
  GitBranch,
];

const OPS_ICONS = [Activity, ShieldCheck, Server, Code2];
const PILLAR_ICONS = [Zap, Network, Shield, Lock];
const TOPOLOGY_ICONS = [Network, Monitor, Code2];
const AI_ICONS = [Terminal, Sparkles, ShieldCheck];
const CLI_ICONS = [Terminal, Package, Shield];

function SectionHeader({
  id,
  eyebrow,
  title,
  subtitle,
  align = "center",
}: {
  id?: string;
  eyebrow: string;
  title: string;
  subtitle: string;
  align?: "center" | "left";
}) {
  const isCenter = align === "center";
  return (
    <div className={isCenter ? "mx-auto max-w-3xl text-center" : "max-w-2xl"}>
      <p className="font-mono text-xs font-semibold tracking-wider text-blue-600 uppercase dark:text-blue-400">
        {eyebrow}
      </p>
      <h2
        id={id}
        className="mt-2.5 text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl dark:text-slate-100"
      >
        {title}
      </h2>
      <p className="mt-3 text-base leading-relaxed text-slate-600 sm:text-lg dark:text-slate-400">
        {subtitle}
      </p>
    </div>
  );
}

/**
 * Dual-theme zero-CLS showcase image frame.
 * Renders both dark and light SVGs toggled via CSS `dark:` so SSR HTML
 * matches initial client hydration with zero flash and exact aspect dimensions.
 */
function ShowcaseFrame({
  darkSrc,
  lightSrc,
  alt,
  width,
  height,
  priority = false,
}: {
  darkSrc: string;
  lightSrc: string;
  alt: string;
  width: number;
  height: number;
  priority?: boolean;
}) {
  const priorityAttr = priority
    ? ({ fetchpriority: "high" } as Record<string, string>)
    : {};

  return (
    <div className="overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)] shadow-2xl shadow-slate-900/10 dark:shadow-black/50">
      <img
        src={darkSrc}
        alt={alt}
        width={width}
        height={height}
        loading={priority ? "eager" : "lazy"}
        decoding="async"
        {...priorityAttr}
        className="hidden h-auto w-full dark:block"
      />
      <img
        src={lightSrc}
        alt={alt}
        width={width}
        height={height}
        loading={priority ? "eager" : "lazy"}
        decoding="async"
        {...priorityAttr}
        className="block h-auto w-full dark:hidden"
      />
    </div>
  );
}

function CopyButton({
  value,
  label,
  copiedLabel,
  className = "",
}: {
  value: string;
  label: string;
  copiedLabel: string;
  className?: string;
}) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard API may be unavailable in restricted contexts
    }
  };

  return (
    <button
      type="button"
      onClick={handleCopy}
      className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-[var(--surface-muted)] dark:text-slate-200 ${className}`}
    >
      {copied ? (
        <>
          <Check className="h-3.5 w-3.5 text-emerald-500" />
          <span>{copiedLabel}</span>
        </>
      ) : (
        <>
          <Copy className="h-3.5 w-3.5" />
          <span>{label}</span>
        </>
      )}
    </button>
  );
}

function KeyCapGroup({ keys }: { keys: string[] }) {
  return (
    <span className="inline-flex flex-wrap items-center justify-end gap-1.5">
      {keys.map((key, idx) =>
        key === "/" ? (
          <span
            key={`${key}-${idx}`}
            className="px-0.5 text-xs text-slate-400 dark:text-slate-500"
          >
            /
          </span>
        ) : (
          <kbd key={`${key}-${idx}`} className="kbd-cap">
            {key}
          </kbd>
        ),
      )}
    </span>
  );
}

export default function App() {
  // Deterministic initial state so SSR HTML and initial client hydration match 100%
  const [lang, setLang] = useState<Lang>("en");
  const [theme, setTheme] = useState<Theme>("dark");
  const [detectedOs, setDetectedOs] = useState<OsKey>("macos");
  const [version, setVersion] = useState<string>(`v${__APP_VERSION__}`);
  const [codeTab, setCodeTab] = useState<"cli" | "mcp">("cli");
  const [shortcutOs, setShortcutOs] = useState<"mac" | "win">("mac");
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const t = CONTENT[lang];

  // Hydrate client preferences once after mount (zero mismatch warnings)
  useEffect(() => {
    const isDark = document.documentElement.classList.contains("dark");
    setTheme(isDark ? "dark" : "light");

    const os = detectOs();
    setDetectedOs(os);
    setShortcutOs(os === "macos" ? "mac" : "win");

    const params = new URLSearchParams(window.location.search);
    const urlLang = params.get("lang");
    if (urlLang === "vi" || urlLang === "en") {
      setLang(urlLang);
      document.documentElement.lang = urlLang;
    } else {
      let saved: string | null = null;
      try {
        saved = localStorage.getItem("sshbox-site-lang");
      } catch {
        // ignore storage errors
      }
      const initialLang: Lang =
        saved === "vi" || saved === "en"
          ? saved
          : navigator.language.toLowerCase().startsWith("vi")
            ? "vi"
            : "en";
      setLang(initialLang);
      document.documentElement.lang = initialLang;
    }
  }, []);

  const handleLangChange = (next: Lang) => {
    setLang(next);
    document.documentElement.lang = next;
    try {
      localStorage.setItem("sshbox-site-lang", next);
    } catch {
      // ignore storage errors
    }
  };

  const handleThemeToggle = () => {
    const next: Theme = theme === "dark" ? "light" : "dark";
    setTheme(next);
    document.documentElement.classList.toggle("dark", next === "dark");
    document.documentElement.style.colorScheme = next;
    try {
      localStorage.setItem("sshbox-site-theme", next);
    } catch {
      // ignore storage errors
    }
  };

  useEffect(() => {
    const controller = new AbortController();
    fetch("https://api.github.com/repos/nvdnvd00/ssh-box/releases/latest", {
      signal: controller.signal,
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { tag_name?: string } | null) => {
        if (data?.tag_name) setVersion(data.tag_name);
      })
      .catch(() => {
        // Keep bundled __APP_VERSION__ on network or rate-limit errors
      });
    return () => controller.abort();
  }, []);

  const navItems = [
    { href: "#features", label: t.nav.features },
    { href: "#topology", label: t.nav.topology },
    { href: "#ai", label: t.nav.ai },
    { href: "#cli", label: t.nav.cli },
    { href: "#faq", label: t.nav.faq },
    { href: "#download", label: t.nav.download },
  ];

  const activeCode = codeTab === "cli" ? CLI_SNIPPET : MCP_SNIPPET;

  return (
    <div
      id="top"
      className="min-h-screen bg-[var(--bg)] text-[var(--fg)] transition-colors duration-200"
    >
      <a
        href="#main-content"
        className="sr-only fixed top-3 left-3 z-[60] rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white shadow-lg focus:not-sr-only"
      >
        Skip to main content
      </a>

      {/* Header */}
      <header className="sticky top-0 z-50 border-b border-[var(--border)] bg-[var(--bg)]/85 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6 lg:px-8">
          <a href="#top" className="flex items-center gap-2.5">
            <img
              src={iconSvg}
              alt="SSH Box logo"
              width={32}
              height={32}
              className="h-8 w-8 rounded-lg shadow-sm"
            />
            <span className="font-mono text-base font-bold tracking-tight text-slate-900 dark:text-slate-100">
              ssh box
            </span>
          </a>

          <nav aria-label="Primary" className="hidden items-center gap-5 md:flex">
            {navItems.map((item) => (
              <a
                key={item.href}
                href={item.href}
                className="text-sm font-medium text-slate-600 transition hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
              >
                {item.label}
              </a>
            ))}
          </nav>

          <div className="flex items-center gap-2">
            {/* Language toggle */}
            <div
              role="group"
              aria-label="Language selector"
              className="inline-flex rounded-lg border border-[var(--border)] bg-[var(--surface)] p-0.5 text-xs font-semibold"
            >
              <button
                type="button"
                onClick={() => handleLangChange("en")}
                aria-pressed={lang === "en"}
                className={`cursor-pointer rounded-md px-2 py-1 transition ${
                  lang === "en"
                    ? "bg-blue-600 text-white"
                    : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
                }`}
              >
                EN
              </button>
              <button
                type="button"
                onClick={() => handleLangChange("vi")}
                aria-pressed={lang === "vi"}
                className={`cursor-pointer rounded-md px-2 py-1 transition ${
                  lang === "vi"
                    ? "bg-blue-600 text-white"
                    : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
                }`}
              >
                VI
              </button>
            </div>

            {/* Theme toggle */}
            <button
              type="button"
              onClick={handleThemeToggle}
              aria-label={t.nav.themeToggle}
              title={t.nav.themeToggle}
              className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--surface)] text-slate-700 transition hover:bg-[var(--surface-muted)] dark:text-slate-200"
            >
              {theme === "dark" ? (
                <Sun className="h-4 w-4" />
              ) : (
                <Moon className="h-4 w-4" />
              )}
            </button>

            <a
              href={REPO_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="hidden items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-xs font-semibold text-slate-800 transition hover:bg-[var(--surface-muted)] sm:inline-flex dark:text-slate-100"
            >
              <Github className="h-3.5 w-3.5" />
              <span>{t.nav.github}</span>
            </a>

            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label="Toggle navigation menu"
              aria-expanded={mobileMenuOpen}
              className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--surface)] text-slate-700 md:hidden dark:text-slate-200"
            >
              {mobileMenuOpen ? (
                <X className="h-4 w-4" />
              ) : (
                <Menu className="h-4 w-4" />
              )}
            </button>
          </div>
        </div>

        {/* Mobile menu */}
        {mobileMenuOpen && (
          <nav
            aria-label="Mobile"
            className="border-t border-[var(--border)] bg-[var(--bg)] px-4 py-3 md:hidden"
          >
            <div className="flex flex-col gap-1">
              {navItems.map((item) => (
                <a
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileMenuOpen(false)}
                  className="rounded-lg px-3 py-2 text-sm font-medium text-slate-700 transition hover:bg-[var(--surface-muted)] dark:text-slate-200"
                >
                  {item.label}
                </a>
              ))}
              <a
                href={REPO_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium text-slate-700 transition hover:bg-[var(--surface-muted)] dark:text-slate-200"
              >
                <Github className="h-4 w-4" />
                <span>{t.nav.github}</span>
              </a>
            </div>
          </nav>
        )}

        <ScrollProgressBar />
      </header>

      <main id="main-content">
        {/* Hero */}
        <section
          aria-labelledby="hero-heading"
          className="relative overflow-hidden border-b border-[var(--border)]"
        >
          <div className="hero-grid canvas-mask pointer-events-none absolute inset-0 opacity-60" />
          <div className="pointer-events-none absolute inset-x-0 -top-24 mx-auto h-96 max-w-4xl rounded-full bg-gradient-to-r from-blue-600/20 via-indigo-600/20 to-cyan-500/15 blur-3xl dark:from-blue-600/25 dark:via-indigo-600/20 dark:to-cyan-500/15" />

          {/* Ambrel-inspired GPU energy-fibre topology canvas */}
          <FibreCanvas theme={theme} />

          <div className="relative mx-auto max-w-6xl px-4 pt-14 pb-16 sm:px-6 sm:pt-20 sm:pb-24 lg:px-8">
            <div className="mx-auto max-w-3xl text-center">
              <div
                className="hero-enter inline-flex flex-wrap items-center justify-center gap-2"
                style={{ ["--delay" as string]: "40ms" }}
              >
                <a
                  href={RELEASES_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-full border border-blue-500/30 bg-blue-500/10 px-3 py-1 font-mono text-xs font-semibold text-blue-700 backdrop-blur-sm transition hover:bg-blue-500/15 dark:text-blue-300"
                >
                  <span className="relative flex h-2 w-2">
                    <span className="status-ping absolute inline-flex h-full w-full rounded-full bg-blue-400" />
                    <span className="relative inline-flex h-2 w-2 rounded-full bg-blue-500" />
                  </span>
                  {version}
                </a>
                <a
                  href={LICENSE_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--surface)]/85 px-3 py-1 text-xs font-medium text-slate-600 backdrop-blur-sm transition hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
                >
                  {t.hero.licenseBadge}
                </a>
              </div>

              <h1
                id="hero-heading"
                className="hero-enter mt-6 text-4xl font-extrabold tracking-tight text-slate-900 sm:text-5xl lg:text-6xl dark:text-white"
                style={{ ["--delay" as string]: "120ms" }}
              >
                <span className="block">{t.hero.titleLine1}</span>
                <span className="mt-1 block bg-gradient-to-r from-blue-600 via-cyan-500 to-indigo-500 bg-clip-text text-transparent dark:from-blue-400 dark:via-cyan-300 dark:to-indigo-400">
                  {t.hero.titleLine2}
                </span>
              </h1>

              <p
                className="hero-enter mx-auto mt-5 max-w-2xl text-base leading-relaxed text-slate-600 sm:text-lg dark:text-slate-400"
                style={{ ["--delay" as string]: "220ms" }}
              >
                {t.hero.subtitle}
              </p>

              <div
                className="hero-enter mt-8 flex flex-wrap items-center justify-center gap-3"
                style={{ ["--delay" as string]: "320ms" }}
              >
                <a
                  href={getPrimaryDownloadUrl(detectedOs)}
                  className="cta-glow inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 px-5 py-3 text-sm font-semibold text-white"
                >
                  <Download className="h-4 w-4" />
                  <span>{t.hero.downloadFor[detectedOs]}</span>
                </a>
                <a
                  href="#download"
                  className="inline-flex items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)]/90 px-5 py-3 text-sm font-semibold text-slate-800 backdrop-blur-sm transition hover:bg-[var(--surface-muted)] dark:text-slate-100"
                >
                  <span>{t.hero.allDownloads}</span>
                </a>
                <a
                  href={REPO_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)]/90 px-4 py-3 text-sm font-semibold text-slate-800 backdrop-blur-sm transition hover:bg-[var(--surface-muted)] dark:text-slate-100"
                >
                  <Github className="h-4 w-4" />
                  <span>{t.hero.starOnGithub}</span>
                </a>
              </div>
            </div>

            {/* 4 Pillars */}
            <div
              className="hero-enter mx-auto mt-10 grid max-w-4xl grid-cols-2 gap-3 sm:grid-cols-4"
              style={{ ["--delay" as string]: "400ms" }}
            >
              {t.hero.pillars.map((pillar, idx) => {
                const Icon = PILLAR_ICONS[idx];
                return (
                  <SpotlightCard
                    key={idx}
                    className="flex flex-col items-center rounded-xl border border-[var(--border)] bg-[var(--surface)]/80 px-3 py-3 text-center backdrop-blur-sm transition"
                  >
                    <Icon className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                    <span className="mt-1.5 text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {pillar.title}
                    </span>
                    <span className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                      {pillar.subtitle}
                    </span>
                  </SpotlightCard>
                );
              })}
            </div>

            {/* Dunelight-inspired live tabular-nums telemetry ribbon */}
            <div
              className="hero-enter"
              style={{ ["--delay" as string]: "470ms" }}
            >
              <LiveTelemetryRibbon items={t.hero.telemetry} />
            </div>

            {/* Ambrel 3D Perspective Stage + Strata floating glass chips */}
            <div
              className="hero-enter mt-14"
              style={{ ["--delay" as string]: "540ms" }}
            >
              <PerspectiveStage chips={t.hero.stageChips}>
                <ShowcaseFrame
                  darkSrc={SHOWCASE_ASSETS.heroWorkspace.dark}
                  lightSrc={SHOWCASE_ASSETS.heroWorkspace.light}
                  alt={t.hero.heroAlt}
                  width={1200}
                  height={680}
                  priority
                />
              </PerspectiveStage>
            </div>
          </div>
        </section>

        {/* Replace 6 Fragmented Tools */}
        <section
          aria-labelledby="comparison-heading"
          className="mx-auto max-w-6xl px-4 py-20 sm:px-6 lg:px-8"
        >
          <Reveal>
            <SectionHeader
              id="comparison-heading"
              eyebrow={t.comparison.eyebrow}
              title={t.comparison.title}
              subtitle={t.comparison.subtitle}
            />
          </Reveal>

          <Reveal delay={100}>
            <div className="mt-10 overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)] shadow-sm">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[640px] border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-[var(--border)] bg-[var(--surface-muted)]">
                      <th className="px-5 py-3.5 font-semibold text-slate-900 dark:text-slate-100">
                        {t.comparison.colWorkflow}
                      </th>
                      <th className="px-5 py-3.5 font-semibold text-slate-600 dark:text-slate-400">
                        {t.comparison.colTraditional}
                      </th>
                      <th className="px-5 py-3.5 font-semibold text-blue-700 dark:text-blue-400">
                        {t.comparison.colSshBox}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border)]">
                    {t.comparison.rows.map((row) => (
                      <tr
                        key={row.workflow}
                        className="transition hover:bg-[var(--surface-muted)]/50"
                      >
                        <td className="px-5 py-4 font-semibold text-slate-900 dark:text-slate-100">
                          {row.workflow}
                        </td>
                        <td className="px-5 py-4 text-slate-500 dark:text-slate-400">
                          {row.traditional}
                        </td>
                        <td className="px-5 py-4 font-medium text-slate-800 dark:text-slate-200">
                          <span className="inline-flex items-start gap-2">
                            <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" />
                            <span>{row.sshBox}</span>
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </Reveal>
        </section>

        {/* 01 · Features Bento Grid */}
        <section
          id="features"
          aria-labelledby="features-heading"
          className="border-t border-[var(--border)] bg-[var(--surface-muted)]/35 py-20"
        >
          <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
            <Reveal>
              <SectionHeader
                id="features-heading"
                eyebrow={t.features.eyebrow}
                title={t.features.title}
                subtitle={t.features.subtitle}
              />
            </Reveal>

            <div className="mt-12 grid gap-5 md:grid-cols-2 lg:grid-cols-3">
              {t.features.cards.map((card, idx) => {
                const Icon = FEATURE_ICONS[idx];
                return (
                  <Reveal key={idx} delay={idx * 60}>
                    <SpotlightCard className="h-full rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 shadow-sm transition">
                      <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-blue-500/10 text-blue-600 dark:text-blue-400">
                        <Icon className="h-5 w-5" />
                      </div>
                      <h3 className="mt-4 text-base font-semibold text-slate-900 dark:text-slate-100">
                        {card.title}
                      </h3>
                      <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                        {card.description}
                      </p>
                    </SpotlightCard>
                  </Reveal>
                );
              })}
            </div>
          </div>
        </section>

        {/* 02 · Topology Studio */}
        <section
          id="topology"
          aria-labelledby="topology-heading"
          className="border-t border-[var(--border)] py-20"
        >
          <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
            <Reveal>
              <SectionHeader
                id="topology-heading"
                eyebrow={t.topology.eyebrow}
                title={t.topology.title}
                subtitle={t.topology.subtitle}
              />
            </Reveal>

            <Reveal delay={90} className="mt-10">
              <ShowcaseFrame
                darkSrc={SHOWCASE_ASSETS.featureTopology.dark}
                lightSrc={SHOWCASE_ASSETS.featureTopology.light}
                alt={t.topology.imgAlt}
                width={1200}
                height={520}
              />
            </Reveal>

            <div className="mt-8 grid gap-5 md:grid-cols-3">
              {t.topology.points.map((point, idx) => {
                const Icon = TOPOLOGY_ICONS[idx];
                return (
                  <Reveal key={idx} delay={idx * 70}>
                    <SpotlightCard className="h-full rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 transition">
                      <div className="flex items-center gap-2.5">
                        <Icon className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
                        <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                          {point.title}
                        </h3>
                      </div>
                      <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                        {point.description}
                      </p>
                    </SpotlightCard>
                  </Reveal>
                );
              })}
            </div>
          </div>
        </section>

        {/* 03 · Built-in AI Assistant */}
        <section
          id="ai"
          aria-labelledby="ai-heading"
          className="border-t border-[var(--border)] bg-[var(--surface-muted)]/35 py-20"
        >
          <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
            <Reveal>
              <SectionHeader
                id="ai-heading"
                eyebrow={t.ai.eyebrow}
                title={t.ai.title}
                subtitle={t.ai.subtitle}
              />
            </Reveal>

            <Reveal delay={90} className="mt-10">
              <ShowcaseFrame
                darkSrc={SHOWCASE_ASSETS.featureAi.dark}
                lightSrc={SHOWCASE_ASSETS.featureAi.light}
                alt={t.ai.imgAlt}
                width={1200}
                height={480}
              />
            </Reveal>

            <div className="mt-8 grid gap-5 md:grid-cols-3">
              {t.ai.points.map((point, idx) => {
                const Icon = AI_ICONS[idx];
                return (
                  <Reveal key={idx} delay={idx * 70}>
                    <SpotlightCard className="h-full rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 transition">
                      <div className="flex items-center gap-2.5">
                        <Icon className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                        <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                          {point.title}
                        </h3>
                      </div>
                      <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                        {point.description}
                      </p>
                    </SpotlightCard>
                  </Reveal>
                );
              })}
            </div>
          </div>
        </section>

        {/* 04 · Live Monitoring, Docker, Config & SFTP */}
        <section
          id="ops"
          aria-labelledby="ops-heading"
          className="border-t border-[var(--border)] py-20"
        >
          <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
            <Reveal>
              <SectionHeader
                id="ops-heading"
                eyebrow={t.ops.eyebrow}
                title={t.ops.title}
                subtitle={t.ops.subtitle}
              />
            </Reveal>

            <Reveal delay={90} className="mt-10">
              <ShowcaseFrame
                darkSrc={SHOWCASE_ASSETS.featureOpsSftp.dark}
                lightSrc={SHOWCASE_ASSETS.featureOpsSftp.light}
                alt={t.ops.imgAlt}
                width={1200}
                height={460}
              />
            </Reveal>

            <div className="mt-8 grid gap-5 md:grid-cols-2">
              {t.ops.cards.map((card, idx) => {
                const Icon = OPS_ICONS[idx];
                return (
                  <Reveal key={idx} delay={idx * 65}>
                    <SpotlightCard className="h-full rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 transition">
                      <div className="flex items-center gap-2.5">
                        <div className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                          <Icon className="h-4 w-4" />
                        </div>
                        <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                          {card.title}
                        </h3>
                      </div>
                      <p className="mt-2.5 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                        {card.description}
                      </p>
                    </SpotlightCard>
                  </Reveal>
                );
              })}
            </div>

            {/* Tool Installer & Security Highlights */}
            <div className="mt-6 grid gap-5 lg:grid-cols-2">
              <Reveal delay={60}>
                <SpotlightCard className="h-full rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 transition">
                  <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
                    <Wrench className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                    <span>{t.ops.installerLabel}</span>
                  </div>
                  <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
                    {t.ops.installerNote}
                  </p>
                  <div className="mt-4 flex flex-wrap gap-2">
                    {TOOL_INSTALLER_PACKAGES.map((pkg) => (
                      <span
                        key={pkg}
                        className="rounded-lg border border-[var(--border)] bg-[var(--surface-muted)] px-2.5 py-1 font-mono text-xs font-medium text-slate-700 dark:text-slate-300"
                      >
                        {pkg}
                      </span>
                    ))}
                  </div>
                </SpotlightCard>
              </Reveal>

              <Reveal delay={120}>
                <SpotlightCard className="h-full rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 transition">
                  <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
                    <KeyRound className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
                    <span>{t.ops.securityLabel}</span>
                  </div>
                  <ul className="mt-3 space-y-2 text-sm text-slate-600 dark:text-slate-400">
                    {t.ops.securityItems.map((item) => (
                      <li key={item} className="flex items-start gap-2">
                        <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </SpotlightCard>
              </Reveal>
            </div>
          </div>
        </section>

        {/* CLI & MCP */}
        <section
          id="cli"
          aria-labelledby="cli-heading"
          className="border-t border-[var(--border)] bg-[var(--surface-muted)]/35 py-20"
        >
          <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
            <div className="grid items-start gap-10 lg:grid-cols-12">
              <Reveal className="lg:col-span-5">
                <SectionHeader
                  id="cli-heading"
                  eyebrow={t.cli.eyebrow}
                  title={t.cli.title}
                  subtitle={t.cli.subtitle}
                  align="left"
                />

                <div className="mt-7 space-y-4">
                  {t.cli.points.map((point, idx) => {
                    const Icon = CLI_ICONS[idx];
                    return (
                      <div key={point.title} className="flex items-start gap-3">
                        <div className="mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-blue-500/10 text-blue-600 dark:text-blue-400">
                          <Icon className="h-4 w-4" />
                        </div>
                        <div>
                          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                            {point.title}
                          </h3>
                          <p className="mt-1 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                            {point.description}
                          </p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </Reveal>

              <Reveal delay={110} className="lg:col-span-7">
                <div className="overflow-hidden rounded-2xl border border-slate-800 bg-[#0b0e14] text-slate-100 shadow-2xl">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 bg-[#080a0f] px-4 py-2.5">
                    <div className="inline-flex rounded-lg border border-slate-800 bg-slate-900 p-0.5 text-xs font-medium">
                      <button
                        type="button"
                        onClick={() => setCodeTab("cli")}
                        className={`cursor-pointer rounded-md px-3 py-1 transition ${
                          codeTab === "cli"
                            ? "bg-blue-600 text-white"
                            : "text-slate-400 hover:text-slate-100"
                        }`}
                      >
                        {t.cli.tabCli}
                      </button>
                      <button
                        type="button"
                        onClick={() => setCodeTab("mcp")}
                        className={`cursor-pointer rounded-md px-3 py-1 transition ${
                          codeTab === "mcp"
                            ? "bg-blue-600 text-white"
                            : "text-slate-400 hover:text-slate-100"
                        }`}
                      >
                        {t.cli.tabMcp}
                      </button>
                    </div>

                    <CopyButton
                      value={activeCode}
                      label={t.cli.copy}
                      copiedLabel={t.cli.copied}
                      className="!border-slate-700 !bg-slate-900 !text-slate-200 hover:!bg-slate-800"
                    />
                  </div>

                  <pre className="overflow-x-auto p-5 font-mono text-xs leading-7 text-slate-200 sm:text-sm">
                    <code>{activeCode}</code>
                  </pre>

                  <div className="border-t border-slate-800 bg-[#080a0f] px-5 py-3 text-xs text-slate-400">
                    {t.cli.installHint}
                  </div>
                </div>
              </Reveal>
            </div>
          </div>
        </section>

        {/* Themes */}
        <section
          id="themes"
          aria-labelledby="themes-heading"
          className="border-t border-[var(--border)] py-20"
        >
          <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
            <Reveal>
              <SectionHeader
                id="themes-heading"
                eyebrow={t.themes.eyebrow}
                title={t.themes.title}
                subtitle={t.themes.subtitle}
              />
            </Reveal>

            <Reveal delay={90} className="mt-10">
              <ShowcaseFrame
                darkSrc={SHOWCASE_ASSETS.themesGallery.dark}
                lightSrc={SHOWCASE_ASSETS.themesGallery.light}
                alt={t.themes.imgAlt}
                width={1200}
                height={370}
              />
            </Reveal>

            <Reveal delay={140}>
              <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
                {t.themes.badges.map((badge) => (
                  <span
                    key={badge}
                    className="rounded-full border border-[var(--border)] bg-[var(--surface)] px-3.5 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300"
                  >
                    {badge}
                  </span>
                ))}
              </div>
            </Reveal>
          </div>
        </section>

        {/* Download */}
        <section
          id="download"
          aria-labelledby="download-heading"
          className="border-t border-[var(--border)] bg-[var(--surface-muted)]/35 py-20"
        >
          <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
            <Reveal>
              <SectionHeader
                id="download-heading"
                eyebrow={t.download.eyebrow}
                title={t.download.title}
                subtitle={t.download.subtitle}
              />
            </Reveal>

            <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {t.download.options.map((opt, idx) => {
                const isRecommended =
                  opt.id ===
                  (detectedOs === "windows"
                    ? "windows"
                    : detectedOs === "linux"
                      ? "linuxAppImage"
                      : "macos");

                return (
                  <Reveal key={opt.id} delay={idx * 65}>
                    <a
                      href={opt.url}
                      className={`spotlight-card group flex h-full flex-col justify-between rounded-2xl border p-5 transition ${
                        isRecommended
                          ? "border-blue-500/60 bg-[var(--surface)] shadow-lg shadow-blue-600/10"
                          : "border-[var(--border)] bg-[var(--surface)]"
                      }`}
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-xs font-semibold text-slate-500 dark:text-slate-400">
                            {opt.ext}
                          </span>
                          {isRecommended && (
                            <span className="rounded-full bg-blue-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-blue-700 dark:text-blue-300">
                              {t.download.recommended}
                            </span>
                          )}
                        </div>
                        <h3 className="mt-3 text-lg font-bold text-slate-900 dark:text-slate-100">
                          {opt.title}
                        </h3>
                        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                          {opt.subtitle}
                        </p>
                      </div>

                      <div className="mt-5 inline-flex items-center gap-1.5 text-sm font-semibold text-blue-600 transition group-hover:translate-x-0.5 dark:text-blue-400">
                        <Download className="h-4 w-4" />
                        <span>{t.download.downloadBtn}</span>
                      </div>
                    </a>
                  </Reveal>
                );
              })}
            </div>

            <div className="mt-5 text-center">
              <a
                href={RELEASES_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 transition hover:text-blue-600 dark:text-slate-400 dark:hover:text-blue-400"
              >
                <span>
                  {t.download.viewAllReleases} ({version})
                </span>
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            </div>

            {/* Install tips */}
            <Reveal delay={100}>
              <div className="mx-auto mt-10 max-w-4xl rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {t.download.tipsTitle}
                </h3>

                <div className="mt-4 grid gap-4 md:grid-cols-2">
                  <div>
                    <p className="text-xs font-medium text-slate-600 dark:text-slate-400">
                      {t.download.macosGatekeeperLabel}
                    </p>
                    <div className="mt-1.5 flex items-center justify-between gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] px-3 py-2">
                      <code className="overflow-x-auto text-xs text-slate-800 dark:text-slate-200">
                        xattr -cr &quot;/Applications/SSH Box.app&quot;
                      </code>
                      <CopyButton
                        value='xattr -cr "/Applications/SSH Box.app"'
                        label={t.cli.copy}
                        copiedLabel={t.cli.copied}
                      />
                    </div>
                  </div>

                  <div>
                    <p className="text-xs font-medium text-slate-600 dark:text-slate-400">
                      {t.download.linuxAppImageLabel}
                    </p>
                    <div className="mt-1.5 flex items-center justify-between gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] px-3 py-2">
                      <code className="overflow-x-auto text-xs text-slate-800 dark:text-slate-200">
                        chmod +x ssh-box.AppImage &amp;&amp; ./ssh-box.AppImage
                      </code>
                      <CopyButton
                        value="chmod +x ssh-box.AppImage && ./ssh-box.AppImage"
                        label={t.cli.copy}
                        copiedLabel={t.cli.copied}
                      />
                    </div>
                  </div>
                </div>

                <div className="mt-4 space-y-1.5 border-t border-[var(--border)] pt-4 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                  <p>{t.download.macosKeychainNote}</p>
                  <p>{t.download.autoUpdateNote}</p>
                </div>
              </div>
            </Reveal>
          </div>
        </section>

        {/* Shortcuts */}
        <section
          id="shortcuts"
          aria-labelledby="shortcuts-heading"
          className="border-t border-[var(--border)] py-20"
        >
          <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8">
            <Reveal>
              <SectionHeader
                id="shortcuts-heading"
                eyebrow={t.shortcuts.eyebrow}
                title={t.shortcuts.title}
                subtitle={t.shortcuts.subtitle}
              />
            </Reveal>

            <div className="mt-8 flex justify-center">
              <div className="inline-flex rounded-xl border border-[var(--border)] bg-[var(--surface)] p-1 text-sm font-semibold">
                <button
                  type="button"
                  onClick={() => setShortcutOs("mac")}
                  className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-4 py-1.5 transition ${
                    shortcutOs === "mac"
                      ? "bg-blue-600 text-white"
                      : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
                  }`}
                >
                  <Keyboard className="h-4 w-4" />
                  <span>{t.shortcuts.tabMac}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShortcutOs("win")}
                  className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-4 py-1.5 transition ${
                    shortcutOs === "win"
                      ? "bg-blue-600 text-white"
                      : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
                  }`}
                >
                  <Monitor className="h-4 w-4" />
                  <span>{t.shortcuts.tabWin}</span>
                </button>
              </div>
            </div>

            <Reveal delay={80}>
              <div className="mt-6 overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)]">
                <div className="flex items-center justify-between border-b border-[var(--border)] bg-[var(--surface-muted)] px-5 py-3 text-xs font-semibold tracking-wider text-slate-500 uppercase dark:text-slate-400">
                  <span>{t.shortcuts.colAction}</span>
                  <span>{t.shortcuts.colKeys}</span>
                </div>
                <ul className="divide-y divide-[var(--border)]">
                  {SHORTCUTS.map((sc) => (
                    <li
                      key={sc.id}
                      className="flex flex-wrap items-center justify-between gap-2 px-5 py-3.5 text-sm"
                    >
                      <span className="font-medium text-slate-800 dark:text-slate-200">
                        {t.shortcuts.labels[sc.id]}
                      </span>
                      <KeyCapGroup
                        keys={shortcutOs === "mac" ? sc.mac : sc.win}
                      />
                    </li>
                  ))}
                </ul>
              </div>
            </Reveal>
          </div>
        </section>

        {/* FAQ (synced 1:1 with FAQPage JSON-LD) */}
        <section
          id="faq"
          aria-labelledby="faq-heading"
          className="border-t border-[var(--border)] bg-[var(--surface-muted)]/35 py-20"
        >
          <div className="mx-auto max-w-3xl px-4 sm:px-6 lg:px-8">
            <Reveal>
              <SectionHeader
                id="faq-heading"
                eyebrow={t.faq.eyebrow}
                title={t.faq.title}
                subtitle={t.faq.subtitle}
              />
            </Reveal>

            <div className="mt-10 space-y-3">
              {t.faq.items.map((item, idx) => {
                const isOpen = openFaq === idx;
                return (
                  <Reveal key={idx} delay={idx * 45}>
                    <div className="overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)] transition hover:border-blue-500/40">
                      <button
                        type="button"
                        aria-expanded={isOpen}
                        onClick={() => setOpenFaq(isOpen ? null : idx)}
                        className="flex w-full cursor-pointer items-center justify-between gap-4 px-5 py-4 text-left"
                      >
                        <span className="text-sm font-semibold text-slate-900 sm:text-base dark:text-slate-100">
                          {item.q}
                        </span>
                        <ChevronDown
                          className={`h-4 w-4 shrink-0 text-slate-500 transition-transform duration-300 dark:text-slate-400 ${
                            isOpen ? "rotate-180" : ""
                          }`}
                        />
                      </button>
                      <div className="faq-content" data-open={isOpen}>
                        <div className="faq-inner">
                          <p className="border-t border-[var(--border)] px-5 py-4 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                            {item.a}
                          </p>
                        </div>
                      </div>
                    </div>
                  </Reveal>
                );
              })}
            </div>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="border-t border-[var(--border)] bg-[var(--surface)]/60">
        <div className="mx-auto flex max-w-6xl flex-col gap-6 px-4 py-10 sm:px-6 md:flex-row md:items-center md:justify-between lg:px-8">
          <div>
            <div className="flex items-center gap-2.5">
              <img
                src={iconSvg}
                alt="SSH Box logo"
                width={28}
                height={28}
                className="h-7 w-7 rounded-md"
              />
              <span className="font-mono text-sm font-bold text-slate-900 dark:text-slate-100">
                ssh box
              </span>
              <span className="font-mono text-xs text-slate-500 dark:text-slate-400">
                {version}
              </span>
            </div>
            <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
              {t.footer.tagline}
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {t.footer.copyright} ·{" "}
              <a
                href={LICENSE_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="underline decoration-slate-400/50 underline-offset-2 hover:text-slate-900 dark:hover:text-slate-100"
              >
                {t.footer.license}
              </a>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-5 text-sm text-slate-600 dark:text-slate-400">
            <a
              href={REPO_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="transition hover:text-slate-900 dark:hover:text-slate-100"
            >
              GitHub
            </a>
            <a
              href={RELEASES_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="transition hover:text-slate-900 dark:hover:text-slate-100"
            >
              {t.footer.releases}
            </a>
            <a
              href={CHANGELOG_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="transition hover:text-slate-900 dark:hover:text-slate-100"
            >
              {t.footer.changelog}
            </a>
            <a
              href={ISSUES_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="transition hover:text-slate-900 dark:hover:text-slate-100"
            >
              {t.footer.issues}
            </a>
            <a
              href="#top"
              className="inline-flex items-center gap-1 transition hover:text-slate-900 dark:hover:text-slate-100"
            >
              <ArrowUp className="h-3.5 w-3.5" />
              <span>{t.footer.backToTop}</span>
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
