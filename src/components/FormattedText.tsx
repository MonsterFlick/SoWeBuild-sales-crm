"use client";

import React from "react";

/**
 * Lightweight, XSS-safe formatted text renderer for task descriptions.
 * Supports:
 *  - Clickable URLs (https://... or http://...)
 *  - **bold**
 *  - `inline code`
 *  - Bullet lines starting with "- " or "* "
 *  - Preserved line breaks
 */
function renderInline(text: string, keyPrefix: string): React.ReactNode[] {
  // Match URLs, **bold**, or `code`
  const pattern = /(https?:\/\/[^\s)>,]+|\*\*[^*]+\*\*|`[^`]+`)/g;
  const parts = text.split(pattern);

  return parts.map((part, idx) => {
    const key = `${keyPrefix}-${idx}`;
    if (!part) return null;

    if (/^https?:\/\//.test(part)) {
      // Strip trailing sentence punctuation like "." or ","
      const cleaned = part.replace(/[.,;!?]+$/, "");
      const trailing = part.slice(cleaned.length);
      return (
        <React.Fragment key={key}>
          <a
            href={cleaned}
            target="_blank"
            rel="noopener noreferrer"
            className="break-all font-medium text-violet-700 underline decoration-violet-300 underline-offset-2 hover:text-violet-900"
          >
            {cleaned}
          </a>
          {trailing}
        </React.Fragment>
      );
    }

    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
      return (
        <strong key={key} className="font-semibold text-ink">
          {part.slice(2, -2)}
        </strong>
      );
    }

    if (part.startsWith("`") && part.endsWith("`") && part.length > 2) {
      return (
        <code
          key={key}
          className="rounded bg-paper px-1 py-0.5 font-mono text-[11px] text-violet-800 border border-hairline-light"
        >
          {part.slice(1, -1)}
        </code>
      );
    }

    return <React.Fragment key={key}>{part}</React.Fragment>;
  });
}

export function FormattedText({
  text,
  clamp = false,
}: {
  text: string;
  clamp?: boolean;
}) {
  const lines = text.split(/\r?\n/);

  return (
    <div
      className={`space-y-1 text-xs leading-relaxed text-charcoal ${
        clamp ? "line-clamp-3" : ""
      }`}
    >
      {lines.map((line, i) => {
        const trimmed = line.trim();
        if (!trimmed) {
          return <div key={i} className="h-1" />;
        }
        const isBullet = /^[-*•]\s+/.test(trimmed);
        if (isBullet) {
          const content = trimmed.replace(/^[-*•]\s+/, "");
          return (
            <div key={i} className="flex items-start gap-1.5 pl-1">
              <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-violet-600" />
              <span className="min-w-0 flex-1">
                {renderInline(content, `b-${i}`)}
              </span>
            </div>
          );
        }
        return <p key={i}>{renderInline(line, `p-${i}`)}</p>;
      })}
    </div>
  );
}
