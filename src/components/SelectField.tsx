import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown } from "lucide-react";

export interface SelectOption {
  value: string;
  label: string;
}

interface SelectFieldProps {
  value: string;
  options: SelectOption[];
  onChange: (value: string) => void;
  placeholder?: string;
  size?: "default" | "sm";
  menuPlacement?: "bottom" | "top";
  className?: string;
  prefixIcon?: React.ReactNode;
  prefixLabel?: string;
  title?: string;
  ariaLabel?: string;
  minMenuWidth?: number;
}

const MENU_MAX_HEIGHT = 224;
const MENU_GAP = 6;
const VIEWPORT_MARGIN = 8;

export const SelectField: React.FC<SelectFieldProps> = ({
  value,
  options,
  onChange,
  placeholder = "Select...",
  size = "default",
  menuPlacement = "bottom",
  className = "",
  prefixIcon,
  prefixLabel,
  title,
  ariaLabel,
  minMenuWidth,
}) => {
  const [open, setOpen] = useState(false);
  const [menuStyle, setMenuStyle] = useState<React.CSSProperties | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);

  const updatePosition = useCallback(() => {
    const el = containerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const estH = Math.min(MENU_MAX_HEIGHT, options.length * 36 + 10);
    const spaceBelow = window.innerHeight - rect.bottom;
    const spaceAbove = rect.top;

    const openUpward =
      (menuPlacement === "top" &&
        (spaceAbove >= estH + MENU_GAP || spaceAbove >= spaceBelow)) ||
      (menuPlacement === "bottom" &&
        spaceBelow < estH + MENU_GAP &&
        spaceAbove > spaceBelow);

    const width = Math.min(
      window.innerWidth - VIEWPORT_MARGIN * 2,
      Math.max(rect.width, minMenuWidth ?? 0),
    );
    const left = Math.min(
      Math.max(VIEWPORT_MARGIN, rect.left),
      Math.max(VIEWPORT_MARGIN, window.innerWidth - width - VIEWPORT_MARGIN),
    );

    const availableVertical = Math.max(
      96,
      (openUpward ? spaceAbove : spaceBelow) - MENU_GAP - VIEWPORT_MARGIN,
    );
    const maxHeight = Math.min(MENU_MAX_HEIGHT, availableVertical);

    setMenuStyle({
      position: "fixed",
      zIndex: 9999,
      left,
      width,
      maxHeight,
      transformOrigin: openUpward ? "bottom left" : "top left",
      ...(openUpward
        ? { bottom: window.innerHeight - rect.top + MENU_GAP }
        : { top: rect.bottom + MENU_GAP }),
    });
  }, [menuPlacement, minMenuWidth, options.length]);

  useLayoutEffect(() => {
    if (!open) {
      setMenuStyle(null);
      return;
    }
    updatePosition();
    const onScrollOrResize = () => updatePosition();
    window.addEventListener("resize", onScrollOrResize);
    window.addEventListener("scroll", onScrollOrResize, true);
    return () => {
      window.removeEventListener("resize", onScrollOrResize);
      window.removeEventListener("scroll", onScrollOrResize, true);
    };
  }, [open, updatePosition]);

  useEffect(() => {
    if (!open) return;

    const onMouseDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        containerRef.current?.contains(target) ||
        menuRef.current?.contains(target)
      ) {
        return;
      }
      setOpen(false);
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        setOpen(false);
      }
    };

    window.addEventListener("mousedown", onMouseDown);
    window.addEventListener("keydown", onKeyDown, true);
    return () => {
      window.removeEventListener("mousedown", onMouseDown);
      window.removeEventListener("keydown", onKeyDown, true);
    };
  }, [open]);

  const selectedOption = options.find((o) => o.value === value);

  const buttonClasses =
    size === "sm"
      ? "h-7 px-2.5 rounded-lg text-xs bg-input border border-border hover:border-muted-foreground/45"
      : "ui-input flex items-center justify-between text-left";

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      <button
        type="button"
        title={title}
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((p) => !p)}
        className={`w-full flex items-center justify-between gap-1.5 cursor-pointer transition-all disabled:opacity-50 disabled:cursor-not-allowed ${buttonClasses} ${
          open ? "border-primary ring-3 ring-primary/18" : ""
        }`}
      >
        <span className="flex items-center gap-1.5 min-w-0 truncate">
          {prefixIcon && (
            <span className="shrink-0 flex items-center">{prefixIcon}</span>
          )}
          {prefixLabel && (
            <span className="text-muted-foreground shrink-0">
              {prefixLabel}:
            </span>
          )}
          <span
            className={`truncate ${
              selectedOption ? "text-foreground" : "text-muted-foreground"
            }`}
          >
            {selectedOption ? selectedOption.label : placeholder}
          </span>
        </span>
        <ChevronDown
          className={`w-3.5 h-3.5 text-muted-foreground shrink-0 transition-transform duration-150 ${
            open ? "rotate-180 text-primary" : ""
          }`}
        />
      </button>

      {open &&
        menuStyle &&
        createPortal(
          <div
            ref={menuRef}
            role="listbox"
            style={menuStyle}
            onMouseDown={(e) => e.stopPropagation()}
            className="ui-popover-panel overflow-y-auto rounded-xl bg-popover border border-border shadow-2xl p-1 space-y-0.5"
          >
            {options.map((opt) => {
              const isSelected = opt.value === value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  onClick={(e) => {
                    e.stopPropagation();
                    onChange(opt.value);
                    setOpen(false);
                  }}
                  className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-[13px] text-left transition-colors cursor-pointer ${
                    isSelected
                      ? "bg-primary/15 text-primary font-medium"
                      : "text-foreground hover:bg-accent"
                  }`}
                >
                  <span className="truncate">{opt.label}</span>
                  {isSelected && (
                    <Check className="w-3.5 h-3.5 text-primary shrink-0" />
                  )}
                </button>
              );
            })}
          </div>,
          document.body,
        )}
    </div>
  );
};
