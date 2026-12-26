import React from "react";
import { ArrowLeft } from "lucide-react";

interface NavReturnPillProps {
  label: string;
  tooltip?: string;
  onBack: () => void;
  className?: string;
}

export const NavReturnPill: React.FC<NavReturnPillProps> = ({
  label,
  tooltip,
  onBack,
  className = "",
}) => (
  <button
    type="button"
    onClick={onBack}
    title={tooltip || label}
    aria-label={tooltip || label}
    className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-secondary/80 hover:bg-accent text-foreground text-xs font-medium border border-border/70 transition-colors cursor-pointer shrink-0 active:scale-97 ${className}`}
  >
    <ArrowLeft className="w-3.5 h-3.5 shrink-0" />
    <span className="truncate max-w-[160px]">{label}</span>
  </button>
);
