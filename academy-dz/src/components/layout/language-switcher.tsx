"use client";

import { Suspense, useTransition } from "react";
import { Check, Languages } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { DropdownMenu } from "radix-ui";
import { usePathname, useRouter } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";
import { cn } from "@/lib/utils";

/**
 * The current path is only known at request time on pages with dynamic
 * segments, so the menu streams in; the placeholder keeps the same size.
 */
export function LanguageSwitcher({ className }: { className?: string }) {
  return (
    <Suspense fallback={<span className={cn("inline-block h-10 w-16", className)} aria-hidden />}>
      <LanguageMenu className={className} />
    </Suspense>
  );
}

function LanguageMenu({ className }: { className?: string }) {
  const locale = useLocale();
  const t = useTranslations();
  const router = useRouter();
  const pathname = usePathname();
  const [pending, startTransition] = useTransition();

  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger
        className={cn(
          "inline-flex h-10 items-center gap-1.5 rounded-xl px-2.5 text-sm font-medium text-muted-foreground hover:bg-surface hover:text-foreground disabled:opacity-60",
          className,
        )}
        // The spoken name contains the visible "AR"/"FR"/"EN" (WCAG 2.5.3, label in name).
        aria-label={`${t("common.language")} ${locale.toUpperCase()}`}
        disabled={pending}
      >
        <Languages aria-hidden className="size-[1.15rem]" />
        <span>{locale.toUpperCase()}</span>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="end"
          sideOffset={6}
          className="z-50 min-w-40 rounded-xl border bg-card p-1 shadow-lg shadow-ink-950/10"
        >
          {routing.locales.map((l) => (
            <DropdownMenu.Item
              key={l}
              lang={l}
              onSelect={() => startTransition(() => router.replace(pathname, { locale: l }))}
              className="flex cursor-pointer items-center justify-between gap-3 rounded-lg px-3 py-2 text-sm outline-none data-[highlighted]:bg-surface"
            >
              {t(`languages.${l}`)}
              {l === locale ? <Check aria-hidden className="size-4 text-primary" /> : null}
            </DropdownMenu.Item>
          ))}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
