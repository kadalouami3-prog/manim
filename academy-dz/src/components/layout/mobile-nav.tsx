"use client";

import { useState } from "react";
import { Menu, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { Dialog } from "radix-ui";
import { Logo } from "@/components/brand/logo";
import { Link } from "@/i18n/navigation";
import { HeaderAuth } from "./header-auth";
import { LanguageSwitcher } from "./language-switcher";

export interface NavItem {
  href: string;
  label: string;
}

export function MobileNav({ items }: { items: NavItem[] }) {
  const t = useTranslations();
  const [open, setOpen] = useState(false);
  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger
        className="grid size-11 place-items-center rounded-xl text-foreground hover:bg-surface lg:hidden"
        aria-label={t("nav.openMenu")}
      >
        <Menu aria-hidden className="size-6" />
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-ink-950/40 backdrop-blur-[2px]" />
        <Dialog.Content className="fixed inset-y-0 end-0 z-50 flex w-[min(22rem,88vw)] flex-col bg-card p-5 shadow-2xl outline-none">
          <div className="flex items-center justify-between">
            <Dialog.Title asChild>
              <span>
                <Logo />
              </span>
            </Dialog.Title>
            <Dialog.Close
              className="grid size-11 place-items-center rounded-xl hover:bg-surface"
              aria-label={t("nav.closeMenu")}
            >
              <X aria-hidden className="size-6" />
            </Dialog.Close>
          </div>
          <Dialog.Description className="sr-only">{t("nav.mainNavigation")}</Dialog.Description>
          <nav aria-label={t("nav.mainNavigation")} className="mt-6 flex flex-col">
            {items.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setOpen(false)}
                className="rounded-xl px-3 py-3 text-base font-medium hover:bg-surface"
              >
                {item.label}
              </Link>
            ))}
          </nav>
          <div className="mt-auto flex flex-col gap-3 border-t pt-5">
            <LanguageSwitcher className="self-start" />
            <HeaderAuth stacked />
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
