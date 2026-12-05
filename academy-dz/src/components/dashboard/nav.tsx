"use client";

import { useState } from "react";
import { Menu, X } from "lucide-react";
import { Dialog } from "radix-ui";
import { Link, usePathname } from "@/i18n/navigation";
import { cn } from "@/lib/utils";

export interface DashNavItem {
  href: string;
  label: string;
  shortLabel?: string;
  icon: React.ReactNode;
  /** Match only the exact path (for overview pages that have sub-pages). */
  exact?: boolean;
}
export interface DashNavGroup {
  title: string;
  items: DashNavItem[];
}

function isActive(pathname: string, item: DashNavItem) {
  return item.exact ? pathname === item.href : pathname === item.href || pathname.startsWith(`${item.href}/`);
}

export function SidebarNav({ groups, label, onNavigate }: { groups: DashNavGroup[]; label: string; onNavigate?: () => void }) {
  const pathname = usePathname();
  return (
    <nav aria-label={label} className="flex flex-col gap-6">
      {groups.map((group) => (
        <div key={group.title}>
          <p className="mb-1.5 px-3 text-xs font-semibold tracking-wide text-muted-foreground">{group.title}</p>
          <ul className="flex flex-col gap-0.5">
            {group.items.map((item) => {
              const active = isActive(pathname, item);
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    onClick={onNavigate}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "flex items-center gap-3 rounded-xl px-3 py-2.5 text-[15px] font-medium transition-colors [&_svg]:size-5 [&_svg]:shrink-0",
                      active
                        ? "bg-ink-50 text-ink-800 dark:bg-ink-900/70 dark:text-ink-100"
                        : "text-muted-foreground hover:bg-surface hover:text-foreground",
                    )}
                  >
                    {item.icon}
                    {item.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}

export function BottomNav({ items, label }: { items: DashNavItem[]; label: string }) {
  const pathname = usePathname();
  return (
    <nav
      aria-label={label}
      className="fixed inset-x-0 bottom-0 z-40 border-t bg-card/95 pb-[env(safe-area-inset-bottom)] backdrop-blur print:hidden lg:hidden"
    >
      <ul className="mx-auto flex max-w-lg">
        {items.map((item) => {
          const active = isActive(pathname, item);
          return (
            <li key={item.href} className="min-w-0 flex-1">
              <Link
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex h-16 flex-col items-center justify-center gap-1 px-1 text-[11px] font-semibold [&_svg]:size-[1.35rem]",
                  active ? "text-primary" : "text-muted-foreground",
                )}
              >
                {item.icon}
                <span className="max-w-full truncate">{item.shortLabel ?? item.label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/** Phones and tablets: the full sidebar in a sheet, so every page stays reachable. */
export function MobileSidebar({
  groups,
  label,
  openLabel,
  closeLabel,
  header,
}: {
  groups: DashNavGroup[];
  label: string;
  openLabel: string;
  closeLabel: string;
  header: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger className="-ms-2 grid size-11 place-items-center rounded-xl hover:bg-surface lg:hidden" aria-label={openLabel}>
        <Menu aria-hidden className="size-6" />
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-ink-950/40 backdrop-blur-[2px] lg:hidden" />
        <Dialog.Content className="fixed inset-y-0 start-0 z-50 flex w-[min(20rem,86vw)] flex-col gap-5 overflow-y-auto bg-card px-3 py-4 shadow-2xl outline-none lg:hidden">
          <div className="flex items-center justify-between ps-3">
            <Dialog.Title asChild>
              <span>{header}</span>
            </Dialog.Title>
            <Dialog.Close className="grid size-11 place-items-center rounded-xl hover:bg-surface" aria-label={closeLabel}>
              <X aria-hidden className="size-6" />
            </Dialog.Close>
          </div>
          <Dialog.Description className="sr-only">{label}</Dialog.Description>
          <SidebarNav groups={groups} label={label} onNavigate={() => setOpen(false)} />
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
