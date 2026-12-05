"use client";

import { useSyncExternalStore } from "react";
import { useTranslations } from "next-intl";

const subscribe = () => () => {};

/** The year is read in the browser so cached pages never show a stale value. */
export function CurrentYear() {
  const t = useTranslations("footer");
  const year = useSyncExternalStore(
    subscribe,
    () => new Date().getFullYear(),
    () => null,
  );
  return <span>{year ? t("rights", { year }) : "© ACADEMY DZ"}</span>;
}
