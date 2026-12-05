"use client";

import { useTransition } from "react";
import { LogOut, UserRound } from "lucide-react";
import { useTranslations } from "next-intl";
import { DropdownMenu } from "radix-ui";
import { signOutAction } from "@/features/auth/actions";
import { Link } from "@/i18n/navigation";

function initials(name: string, email: string) {
  const source = name.trim() || email;
  return source
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0])
    .join("")
    .toUpperCase();
}

export function UserMenu({ name, email, roleLabel }: { name: string; email: string; roleLabel: string }) {
  const t = useTranslations();
  const [pending, startTransition] = useTransition();
  const letters = initials(name, email);
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger
        className="flex items-center gap-2 rounded-xl p-1 hover:bg-surface"
        // The spoken name contains the visible initials (WCAG 2.5.3, label in name).
        aria-label={`${t("dashboard.account")} ${letters}`}
      >
        <span className="grid size-9 place-items-center rounded-full bg-primary text-sm font-bold text-primary-foreground">
          {letters}
        </span>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content align="end" sideOffset={8} className="z-50 w-64 rounded-xl border bg-card p-1 shadow-lg shadow-ink-950/10">
          <div className="px-3 py-2.5">
            <p className="truncate font-semibold">{name || email}</p>
            <p className="truncate text-xs text-muted-foreground" dir="ltr">
              {email}
            </p>
            <p className="mt-1 text-xs font-medium text-primary">{roleLabel}</p>
          </div>
          <DropdownMenu.Separator className="my-1 h-px bg-border" />
          <DropdownMenu.Item asChild className="flex cursor-pointer items-center gap-2 rounded-lg px-3 py-2 text-sm outline-none data-[highlighted]:bg-surface">
            <Link href="/dashboard/profile">
              <UserRound aria-hidden className="size-4" />
              {t("dashboard.nav.profile")}
            </Link>
          </DropdownMenu.Item>
          <DropdownMenu.Item
            disabled={pending}
            onSelect={() => startTransition(() => signOutAction())}
            className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-3 py-2 text-sm text-danger outline-none data-[disabled]:opacity-60 data-[highlighted]:bg-danger-soft"
          >
            <LogOut aria-hidden className="size-4" />
            {t("common.signOut")}
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
