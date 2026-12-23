"use client";

import React, { useEffect, useRef, useState } from "react";
import { Check, ChevronDown } from "lucide-react";

export interface ThemedSelectOption {
  value: string;
  label: string;
  badge?: string;
}

interface ThemedSelectProps {
  value: string;
  onChange: (value: string) => void;
  options: ThemedSelectOption[];
  placeholder?: string;
  disabled?: boolean;
  ariaLabel?: string;
  className?: string;
  size?: "sm" | "md";
}

export function ThemedSelect({
  value,
  onChange,
  options,
  placeholder = "Select option",
  disabled = false,
  ariaLabel,
  className = "",
  size = "md",
}: ThemedSelectProps) {
  const [open, setOpen] = useState(false);
  const [highlightIdx, setHighlightIdx] = useState(-1);
  const containerRef = useRef<HTMLDivElement>(null);

  const selected = options.find((o) => o.value === value);

  useEffect(() => {
    if (!open) return;
    function handleOutside(e: MouseEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, [open]);

  function handleKeyDown(e: React.KeyboardEvent) {
    if (disabled) return;
    if (e.key === "Escape") {
      setOpen(false);
      return;
    }
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (!open) {
        setOpen(true);
        setHighlightIdx(Math.max(0, options.findIndex((o) => o.value === value)));
      } else {
        setHighlightIdx((i) => Math.min(options.length - 1, i + 1));
      }
      return;
    }
    if (e.key === "ArrowUp") {
      e.preventDefault();
      if (open) {
        setHighlightIdx((i) => Math.max(0, i - 1));
      }
      return;
    }
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      if (!open) {
        setOpen(true);
        setHighlightIdx(Math.max(0, options.findIndex((o) => o.value === value)));
      } else if (highlightIdx >= 0 && options[highlightIdx]) {
        onChange(options[highlightIdx].value);
        setOpen(false);
      }
    }
  }

  const pyClass = size === "sm" ? "py-1.5 px-3 text-xs" : "py-2 px-3.5 text-sm";

  return (
    <div ref={containerRef} className={`relative w-full ${className}`}>
      <button
        type="button"
        disabled={disabled}
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => !disabled && setOpen((v) => !v)}
        onKeyDown={handleKeyDown}
        className={`flex w-full items-center justify-between gap-2 rounded-xl border bg-surface text-left font-medium ${pyClass} ${
          open
            ? "border-violet-600 ring-3 ring-violet-600/15"
            : "border-hairline hover:border-violet-300"
        } ${disabled ? "cursor-not-allowed bg-paper text-muted" : "text-ink"}`}
      >
        <span className={`truncate ${selected ? "text-ink" : "text-muted"}`}>
          {selected ? selected.label : placeholder}
        </span>
        <span className="flex shrink-0 items-center gap-1.5">
          {selected?.badge && (
            <span className="rounded-full bg-lilac px-2 py-0.5 font-mono text-[10px] font-semibold text-violet-700">
              {selected.badge}
            </span>
          )}
          <ChevronDown
            className={`h-4 w-4 text-muted transition-transform duration-150 ${
              open ? "rotate-180 text-violet-700" : ""
            }`}
          />
        </span>
      </button>

      {open && (
        <ul
          role="listbox"
          className="swb-popover absolute left-0 right-0 z-50 mt-1.5 max-h-64 overflow-y-auto rounded-xl border border-hairline bg-surface p-1 shadow-[0_14px_36px_-6px_rgba(109,40,217,0.16)]"
        >
          {options.map((opt, idx) => {
            const isSelected = opt.value === value;
            const isHighlighted = idx === highlightIdx;
            return (
              <li
                key={opt.value}
                role="option"
                aria-selected={isSelected}
                onMouseEnter={() => setHighlightIdx(idx)}
                onClick={() => {
                  onChange(opt.value);
                  setOpen(false);
                }}
                className={`flex cursor-pointer items-center justify-between gap-2 rounded-lg px-3 py-2 text-sm ${
                  isSelected
                    ? "bg-lilac font-semibold text-violet-700"
                    : isHighlighted
                    ? "bg-paper text-ink"
                    : "text-charcoal hover:bg-paper hover:text-ink"
                }`}
              >
                <span className="truncate">{opt.label}</span>
                <span className="flex shrink-0 items-center gap-1.5">
                  {opt.badge && (
                    <span className="rounded-full bg-violet-50 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-violet-700 border border-violet-200">
                      {opt.badge}
                    </span>
                  )}
                  {isSelected && <Check className="h-3.5 w-3.5 text-violet-700" />}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
