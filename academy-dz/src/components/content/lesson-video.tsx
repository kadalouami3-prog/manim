"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { RotateCcw } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { saveVideoProgressAction } from "@/features/learning/actions";
import { useRouter } from "@/i18n/navigation";
import { formatClock, parsePlayerMessage, subscribeMessages, trackedEmbedUrl, WatchTracker } from "@/lib/video-tracking";

const FLUSH_EVERY_MS = 15_000;
const noop = () => () => {};

/**
 * Lesson player for a signed-in learner: starts where they stopped, reports
 * the position and the time actually watched every 15 seconds and when the
 * page is hidden. The lesson completes by itself once 90% is watched.
 */
export function LessonVideo({
  provider,
  videoRef,
  title,
  courseId,
  lessonId,
  start,
}: {
  provider: string;
  videoRef: string;
  title: string;
  courseId: string;
  lessonId: string;
  start: number;
}) {
  const t = useTranslations("video");
  const router = useRouter();
  // The YouTube API wants the page origin; it is only known in the browser.
  const origin = useSyncExternalStore(noop, () => window.location.origin, () => "");
  const [startAt, setStartAt] = useState(start);
  const src = origin ? trackedEmbedUrl(provider, videoRef, startAt, origin) : null;

  const iframeRef = useRef<HTMLIFrameElement>(null);
  const tracker = useRef(new WatchTracker());
  const sentPosition = useRef(start);
  const busy = useRef(false);

  useEffect(() => {
    if (!src) return;
    const target = new URL(src).origin;
    const state = { heard: false, timed: false, completed: false };
    const t0 = tracker.current;

    const post = () => {
      for (const msg of subscribeMessages(provider)) iframeRef.current?.contentWindow?.postMessage(msg, target);
    };
    const onMessage = (e: MessageEvent) => {
      if (e.source !== iframeRef.current?.contentWindow) return;
      const ev = parsePlayerMessage(provider, e.origin, e.data);
      if (!ev) return;
      if (ev.ready && provider !== "youtube") post();
      state.heard = true;
      if (ev.time !== undefined) {
        state.timed = true;
        t0.observe(ev.time);
      }
    };

    const flush = async () => {
      // Nothing played yet: keep the saved resume point.
      if (busy.current || state.completed || !state.timed) return;
      const watched = t0.take();
      const position = Math.floor(t0.position);
      if (watched === 0 && Math.abs(position - sentPosition.current) < 5) return;
      busy.current = true;
      try {
        const result = await saveVideoProgressAction(courseId, lessonId, position, watched);
        if (result.ok) {
          sentPosition.current = position;
          if (result.newlyCompleted) {
            state.completed = true;
            toast.success(t("completed"));
            router.refresh();
          }
        } else {
          t0.pending += watched; // try again with the next report
        }
      } catch {
        t0.pending += watched;
      } finally {
        busy.current = false;
      }
    };

    // YouTube only answers once it has heard "listening"; ask until it does.
    const hello = window.setInterval(() => {
      if (state.heard) window.clearInterval(hello);
      else post();
    }, 1000);
    const timer = window.setInterval(flush, FLUSH_EVERY_MS);
    const onHide = () => {
      if (document.visibilityState === "hidden") void flush();
    };
    window.addEventListener("message", onMessage);
    window.addEventListener("pagehide", onHide);
    document.addEventListener("visibilitychange", onHide);
    return () => {
      window.clearInterval(hello);
      window.clearInterval(timer);
      window.removeEventListener("message", onMessage);
      window.removeEventListener("pagehide", onHide);
      document.removeEventListener("visibilitychange", onHide);
      void flush();
    };
  }, [src, provider, courseId, lessonId, router, t]);

  return (
    <div className="flex flex-col gap-2">
      <div className="relative aspect-video overflow-hidden rounded-2xl border bg-ink-950">
        {src ? (
          <iframe
            ref={iframeRef}
            key={src}
            src={src}
            title={title}
            className="absolute inset-0 size-full"
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
            allowFullScreen
            referrerPolicy="strict-origin-when-cross-origin"
            onLoad={() => {
              for (const msg of subscribeMessages(provider)) iframeRef.current?.contentWindow?.postMessage(msg, new URL(src).origin);
            }}
          />
        ) : null}
      </div>
      {startAt > 0 ? (
        <p className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
          <span>{t("resumed", { time: formatClock(startAt) })}</span>
          <button
            type="button"
            className="inline-flex items-center gap-1 rounded-md font-medium text-primary underline-offset-4 hover:underline"
            onClick={() => setStartAt(0)}
          >
            <RotateCcw aria-hidden className="size-3.5" />
            {t("restart")}
          </button>
        </p>
      ) : null}
    </div>
  );
}
