import { embedUrl } from "@/lib/video";

/** Responsive 16:9 player for a stored provider + reference. */
export function VideoEmbed({ provider, videoRef, title }: { provider: string; videoRef: string; title: string }) {
  const src = embedUrl(provider, videoRef);
  if (!src) return null;
  return (
    <div className="relative aspect-video overflow-hidden rounded-2xl border bg-ink-950">
      <iframe
        src={src}
        title={title}
        className="absolute inset-0 size-full"
        loading="lazy"
        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
        allowFullScreen
        referrerPolicy="strict-origin-when-cross-origin"
      />
    </div>
  );
}
