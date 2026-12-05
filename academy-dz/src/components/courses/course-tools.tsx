"use client";

import { useRef, useState, useTransition } from "react";
import { Archive, Eye, ImagePlus, RotateCcw, Send, Trash2, Upload } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { deleteCourseAction, setCourseStatusAction, setCoverAction, submitForReviewAction } from "@/features/courses/actions";
import { COVER_TYPES, MAX_COVER_BYTES } from "@/features/courses/schemas";
import { Link, useRouter } from "@/i18n/navigation";
import { createClient } from "@/lib/supabase/client";

export function CoverUploader({ courseId, url }: { courseId: string; url: string | null }) {
  const t = useTranslations("teacherCourses.editor");
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);

  async function upload(file: File) {
    if (!COVER_TYPES.includes(file.type) || file.size > MAX_COVER_BYTES) {
      toast.error(t("coverHint"));
      return;
    }
    setBusy(true);
    try {
      const ext = file.type === "image/png" ? "png" : file.type === "image/webp" ? "webp" : "jpg";
      const path = `${courseId}/cover-${crypto.randomUUID().slice(0, 8)}.${ext}`;
      const { error } = await createClient().storage.from("course-covers").upload(path, file, { contentType: file.type, upsert: false });
      if (error) throw error;
      const result = await setCoverAction(courseId, path);
      if (!result.ok) throw new Error(result.error);
      toast.success(t("coverSaved"));
      router.refresh();
    } catch {
      toast.error(t("coverError"));
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  }

  async function remove() {
    setBusy(true);
    const result = await setCoverAction(courseId, null);
    setBusy(false);
    if (result.ok) router.refresh();
    else toast.error(t("error"));
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="relative aspect-video overflow-hidden rounded-2xl border bg-notebook">
        {url ? (
          // eslint-disable-next-line @next/next/no-img-element -- public storage image, sized by CSS
          <img src={url} alt="" className="size-full object-cover" />
        ) : (
          <div className="grid size-full place-items-center text-muted-foreground">
            <ImagePlus aria-hidden className="size-10" />
          </div>
        )}
      </div>
      <p className="text-sm text-muted-foreground">{t("coverHint")}</p>
      <input
        ref={input}
        type="file"
        accept={COVER_TYPES.join(",")}
        className="sr-only"
        id="cover-file"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) void upload(file);
        }}
      />
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" disabled={busy} onClick={() => input.current?.click()}>
          {busy ? <Spinner /> : <Upload aria-hidden />}
          {url ? t("coverChange") : t("coverUpload")}
        </Button>
        {url ? (
          <Button variant="ghost" className="text-danger" disabled={busy} onClick={() => void remove()}>
            {t("coverRemove")}
          </Button>
        ) : null}
      </div>
    </div>
  );
}

export function CourseStatusPanel({
  courseId,
  status,
  requireReview,
  rejectionNote,
}: {
  courseId: string;
  status: "draft" | "pending_review" | "published" | "archived";
  requireReview: boolean;
  rejectionNote: string | null;
}) {
  const t = useTranslations("teacherCourses.editor");
  const router = useRouter();
  const [message, setMessage] = useState("");
  const [pending, startTransition] = useTransition();

  function run(fn: () => Promise<{ ok: boolean }>, success: string, failure = t("error")) {
    startTransition(async () => {
      const result = await fn();
      if (result.ok) {
        toast.success(success);
        router.refresh();
      } else {
        toast.error(failure);
      }
    });
  }

  function remove() {
    if (!window.confirm(t("deleteConfirm"))) return;
    startTransition(async () => {
      const result = await deleteCourseAction(courseId);
      if (result.ok) {
        toast.success(t("deleted"));
        router.replace("/dashboard/teacher/courses");
      } else {
        toast.error(t("error"));
      }
    });
  }

  const notice = {
    draft: requireReview ? t("draftNotice") : t("draftNoticeNoReview"),
    pending_review: t("pendingNotice"),
    published: t("publishedNotice"),
    archived: t("archivedNotice"),
  }[status];

  return (
    <div className="flex flex-col gap-3">
      {status === "draft" && rejectionNote ? (
        <Alert variant="warning">
          <span className="font-semibold">{t("rejectedNotice")}:</span> <span className="whitespace-pre-line">{rejectionNote}</span>
        </Alert>
      ) : null}
      <p className="text-sm text-muted-foreground">{notice}</p>
      {status === "draft" && requireReview ? (
        <>
          <label htmlFor="review-message" className="text-sm font-semibold">
            {t("submitMessage")}
          </label>
          <Textarea id="review-message" value={message} onChange={(e) => setMessage(e.target.value)} maxLength={2000} className="min-h-20" />
          <Button disabled={pending} onClick={() => run(() => submitForReviewAction(courseId, message), t("submitted"), t("submitError"))}>
            {pending ? <Spinner /> : <Send aria-hidden />}
            {t("submit")}
          </Button>
        </>
      ) : null}
      {(status === "draft" || status === "archived") && !requireReview ? (
        <Button disabled={pending} onClick={() => run(() => setCourseStatusAction(courseId, "published"), t("published"))}>
          {pending ? <Spinner /> : <Send aria-hidden />}
          {t("publishDirect")}
        </Button>
      ) : null}
      {status === "published" ? (
        <Button variant="outline" disabled={pending} onClick={() => run(() => setCourseStatusAction(courseId, "archived"), t("unpublished"))}>
          <Archive aria-hidden />
          {t("unpublish")}
        </Button>
      ) : null}
      {status === "archived" || status === "pending_review" ? (
        <Button variant="outline" disabled={pending} onClick={() => run(() => setCourseStatusAction(courseId, "draft"), t("restored"))}>
          <RotateCcw aria-hidden />
          {t("restore")}
        </Button>
      ) : null}
      <Button asChild variant="ghost">
        <Link href={`/courses/${courseId}`}>
          <Eye aria-hidden />
          {t("preview")}
        </Link>
      </Button>
      {status === "draft" ? (
        <Button variant="ghost" className="text-danger" disabled={pending} onClick={remove}>
          <Trash2 aria-hidden />
          {t("delete")}
        </Button>
      ) : null}
    </div>
  );
}
