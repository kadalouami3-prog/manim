"use client";

import { useTransition } from "react";
import { CheckCircle2, PlayCircle } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { completeLessonAction, enrollAction } from "@/features/learning/actions";
import { useRouter } from "@/i18n/navigation";

export function EnrollButton({ courseId, firstLessonHref }: { courseId: string; firstLessonHref: string | null }) {
  const t = useTranslations("course");
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <Button
      size="lg"
      className="w-full"
      disabled={pending}
      onClick={() =>
        startTransition(async () => {
          const result = await enrollAction(courseId);
          if (result.ok) {
            toast.success(t("enrolledToast"));
            if (firstLessonHref) router.push(firstLessonHref);
            else router.refresh();
          } else {
            toast.error(t("enrollError"));
          }
        })
      }
    >
      {pending ? <Spinner /> : <PlayCircle aria-hidden />}
      {t("enroll")}
    </Button>
  );
}

export function CompleteLessonButton({ courseId, lessonId, nextHref }: { courseId: string; lessonId: string; nextHref: string | null }) {
  const t = useTranslations("lesson");
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <Button
      size="lg"
      disabled={pending}
      onClick={() =>
        startTransition(async () => {
          const result = await completeLessonAction(courseId, lessonId);
          if (result.ok) {
            toast.success(t("completedToast"));
            if (nextHref) router.push(nextHref);
            else router.refresh();
          } else {
            toast.error(t("completeError"));
          }
        })
      }
    >
      {pending ? <Spinner /> : <CheckCircle2 aria-hidden />}
      {t("complete")}
    </Button>
  );
}
