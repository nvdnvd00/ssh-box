import React, { useEffect, useState } from "react";
import { ArrowRight, CheckCircle2, Sparkles, X } from "lucide-react";
import type { AppLanguage } from "../themes";
import { getI18n } from "../i18n";
import {
  normalizeVersion,
  type ChangelogRelease,
} from "../utils/changelog";

interface ChangelogModalProps {
  language: AppLanguage;
  mode: "upgrade" | "history";
  currentVersion: string;
  previousVersion?: string;
  releases: ChangelogRelease[];
  allReleases: ChangelogRelease[];
  onClose: () => void;
}

function renderInlineMarkdown(text: string): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  const tokenRegex = /(\*\*[^*]+\*\*|`[^`]+`)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let keyIdx = 0;

  while ((match = tokenRegex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    if (token.startsWith("**") && token.endsWith("**")) {
      nodes.push(
        <strong key={keyIdx++} className="font-semibold text-foreground">
          {token.slice(2, -2)}
        </strong>,
      );
    } else if (token.startsWith("`") && token.endsWith("`")) {
      nodes.push(
        <code
          key={keyIdx++}
          className="px-1.5 py-0.5 rounded-md bg-secondary border border-border/70 font-mono text-[11px] text-foreground"
        >
          {token.slice(1, -1)}
        </code>,
      );
    }
    lastIndex = match.index + token.length;
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }

  return nodes;
}

function sectionBadgeClass(heading: string): string {
  const lower = heading.trim().toLowerCase();
  if (lower.includes("add") || lower.includes("new") || lower.includes("feat") || lower.includes("thêm")) {
    return "bg-success/15 text-success border-success/30";
  }
  if (lower.includes("change") || lower.includes("improv") || lower.includes("update") || lower.includes("thay đổi")) {
    return "bg-primary/15 text-primary border-primary/30";
  }
  if (lower.includes("fix") || lower.includes("sửa")) {
    return "bg-warning/15 text-warning border-warning/30";
  }
  if (lower.includes("remov") || lower.includes("deprecat") || lower.includes("secur") || lower.includes("xóa") || lower.includes("bảo mật")) {
    return "bg-destructive/15 text-destructive border-destructive/30";
  }
  return "bg-secondary text-muted-foreground border-border/70";
}

export const ChangelogModal: React.FC<ChangelogModalProps> = ({
  language,
  mode,
  currentVersion,
  previousVersion,
  releases,
  allReleases,
  onClose,
}) => {
  const t = getI18n(language);
  const [showAll, setShowAll] = useState(mode === "history");
  const normalizedCurr = normalizeVersion(currentVersion);
  const normalizedPrev = previousVersion ? normalizeVersion(previousVersion) : "";

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  const visibleReleases = showAll ? allReleases : releases;
  const canToggleAll = mode === "upgrade" && allReleases.length > releases.length;

  return (
    <div
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="changelog-modal-title"
      className="ui-modal-backdrop fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="ui-modal-content w-full max-w-2xl max-h-[84vh] flex flex-col rounded-2xl bg-popover border border-border shadow-2xl overflow-hidden"
      >
        <div className="px-5 py-4 border-b border-border bg-header/60 shrink-0 flex items-start justify-between gap-3">
          <div className="min-w-0 space-y-1.5">
            <div className="flex items-center gap-2 flex-wrap">
              <div className="w-7 h-7 rounded-xl bg-primary/15 border border-primary/30 flex items-center justify-center shrink-0">
                <Sparkles className="w-4 h-4 text-primary" />
              </div>
              <h3
                id="changelog-modal-title"
                className="text-sm font-semibold text-foreground"
              >
                {mode === "upgrade"
                  ? t.changelogWhatsNewTitle
                  : t.changelogHistoryTitle}
              </h3>
              {mode === "upgrade" && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-success/15 text-success border border-success/30 text-[10px] font-semibold">
                  <CheckCircle2 className="w-3 h-3" />
                  {t.changelogAutoUpdatedBadge}
                </span>
              )}
            </div>

            {normalizedCurr && (
              <div className="flex items-center gap-1.5 text-[11px] font-mono text-muted-foreground pl-9">
                {mode === "upgrade" && normalizedPrev && (
                  <>
                    <span className="px-1.5 py-0.5 rounded-md bg-secondary border border-border/70">
                      v{normalizedPrev}
                    </span>
                    <ArrowRight className="w-3 h-3 text-muted-foreground/80" />
                  </>
                )}
                <span className="px-1.5 py-0.5 rounded-md bg-primary/15 text-primary border border-primary/30 font-semibold">
                  v{normalizedCurr}
                </span>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label={t.changelogClose}
            className="p-1.5 rounded-lg hover:bg-secondary text-muted-foreground hover:text-foreground cursor-pointer transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5">
          {visibleReleases.length === 0 ? (
            <div className="py-10 text-center text-xs text-muted-foreground">
              {t.changelogEmpty}
            </div>
          ) : (
            visibleReleases.map((release, relIdx) => {
              const isCurrent =
                Boolean(normalizedCurr) &&
                normalizeVersion(release.version) === normalizedCurr;
              return (
                <article
                  key={`${release.source}-${release.version}-${relIdx}`}
                  className="space-y-3"
                >
                  {relIdx > 0 && <div className="border-t border-border/60 pt-4" />}
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-bold font-mono text-foreground">
                        {/^\d/.test(release.title)
                          ? `v${release.title}`
                          : release.title}
                      </span>
                      {isCurrent && (
                        <span className="px-2 py-0.5 rounded-full bg-primary/15 text-primary border border-primary/30 text-[10px] font-semibold">
                          {t.changelogCurrentBadge}
                        </span>
                      )}
                      {release.source === "remote" && (
                        <span className="px-2 py-0.5 rounded-full bg-secondary text-muted-foreground border border-border/70 text-[10px] font-medium">
                          {t.changelogRemoteNotesHint}
                        </span>
                      )}
                    </div>
                    {release.date && (
                      <span className="text-[11px] font-mono text-muted-foreground">
                        {release.date}
                      </span>
                    )}
                  </div>

                  <div className="space-y-3">
                    {release.sections.map((section, secIdx) => (
                      <div key={secIdx} className="space-y-2">
                        {section.heading && (
                          <span
                            className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[10px] font-semibold uppercase tracking-wide ${sectionBadgeClass(section.heading)}`}
                          >
                            {section.heading}
                          </span>
                        )}
                        <ul className="space-y-1.5 pl-1">
                          {section.items.map((item, itemIdx) => (
                            <li
                              key={itemIdx}
                              className="text-xs leading-relaxed text-muted-foreground"
                            >
                              <div className="flex items-start gap-2">
                                <span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-primary/70 shrink-0" />
                                <div className="min-w-0 flex-1 space-y-1">
                                  <div>{renderInlineMarkdown(item.text)}</div>
                                  {item.children.length > 0 && (
                                    <ul className="space-y-1 pl-3 pt-0.5 border-l border-border/60">
                                      {item.children.map((child, childIdx) => (
                                        <li
                                          key={childIdx}
                                          className="text-[11.5px] leading-relaxed text-muted-foreground/90"
                                        >
                                          {renderInlineMarkdown(child)}
                                        </li>
                                      ))}
                                    </ul>
                                  )}
                                </div>
                              </div>
                            </li>
                          ))}
                        </ul>
                      </div>
                    ))}
                  </div>
                </article>
              );
            })
          )}
        </div>

        <div className="px-5 py-3 border-t border-border bg-header/50 shrink-0 flex items-center justify-between gap-3">
          <div>
            {canToggleAll && (
              <button
                type="button"
                onClick={() => setShowAll((prev) => !prev)}
                className="px-2.5 py-1.5 rounded-lg text-xs font-medium text-muted-foreground hover:text-foreground hover:bg-secondary transition-colors cursor-pointer"
              >
                {showAll ? t.changelogShowLatest : t.changelogShowAll}
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-xl bg-primary text-primary-foreground text-xs font-semibold hover:opacity-90 transition-opacity cursor-pointer"
          >
            {mode === "upgrade" ? t.changelogGotIt : t.changelogClose}
          </button>
        </div>
      </div>
    </div>
  );
};
