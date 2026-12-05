"use client";

import { RefreshCw } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { Button } from "@/components/ui/button";

/** Runs the server-side checks of the current page again. */
export function RefreshButton({ label }: { label: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <Button type="button" variant="outline" disabled={pending} onClick={() => startTransition(() => router.refresh())}>
      <RefreshCw aria-hidden className={pending ? "animate-spin motion-reduce:animate-none" : undefined} />
      {label}
    </Button>
  );
}
