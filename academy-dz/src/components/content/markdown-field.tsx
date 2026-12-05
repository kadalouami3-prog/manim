"use client";

import { useDeferredValue, useState } from "react";
import { useTranslations } from "next-intl";
import { RichText } from "@/components/content/rich-text";
import { Textarea } from "@/components/ui/input";
import { cn } from "@/lib/utils";

/**
 * Text area for Markdown + LaTeX with a live preview: side by side on large
 * screens, Write / Preview tabs on phones.
 */
export function MarkdownField({
  id,
  label,
  hint,
  value,
  onChange,
  maxLength,
  required,
  error,
  optionalLabel,
  minHeight = "min-h-40",
}: {
  id: string;
  label: string;
  hint?: string;
  value: string;
  onChange: (value: string) => void;
  maxLength: number;
  required?: boolean;
  error?: string | null;
  optionalLabel?: string;
  minHeight?: string;
}) {
  const t = useTranslations("assess.editor");
  const [tab, setTab] = useState<"write" | "preview">("write");
  const preview = useDeferredValue(value);
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <label htmlFor={id} className="flex items-baseline gap-2 text-sm font-semibold">
          {label}
          {optionalLabel ? <span className="text-xs font-normal text-muted-foreground">{optionalLabel}</span> : null}
        </label>
        <div role="tablist" aria-label={label} className="inline-flex rounded-xl border bg-surface p-0.5 text-sm lg:hidden">
          {(["write", "preview"] as const).map((key) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={tab === key}
              onClick={() => setTab(key)}
              className={cn("rounded-lg px-3 py-1.5 font-medium", tab === key ? "bg-card shadow-sm" : "text-muted-foreground")}
            >
              {t(key)}
            </button>
          ))}
        </div>
      </div>
      {hint ? (
        <p id={hintId} className="text-sm text-muted-foreground">
          {hint}
        </p>
      ) : null}
      <div className="grid gap-3 lg:grid-cols-2">
        <Textarea
          id={id}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          maxLength={maxLength}
          required={required}
          dir="auto"
          aria-invalid={error ? true : undefined}
          aria-describedby={[errorId, hintId].filter(Boolean).join(" ") || undefined}
          className={cn(minHeight, "text-[15px] leading-7", tab === "preview" && "max-lg:hidden")}
        />
        <div
          aria-label={`${t("preview")}: ${label}`}
          className={cn(minHeight, "overflow-auto rounded-xl border bg-card px-4 py-3", tab === "write" && "max-lg:hidden")}
        >
          {preview.trim() ? <RichText source={preview} /> : <p className="text-sm text-muted-foreground">{t("previewEmpty")}</p>}
        </div>
      </div>
      {error ? (
        <p id={errorId} className="text-sm text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}
