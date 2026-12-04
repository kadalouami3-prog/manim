import { BookOpen } from "lucide-react";
import { useTranslations } from "next-intl";
import { Badge } from "@/components/ui/badge";
import { Link } from "@/i18n/navigation";
import type { CatalogCourse } from "@/lib/data/courses";
import { coverUrl } from "@/lib/storage";

export function CourseCard({ course, levelName, subjectName }: { course: CatalogCourse; levelName: string; subjectName: string }) {
  const t = useTranslations("courses");
  const cover = coverUrl(course.cover_path);
  return (
    <Link href={`/courses/${course.id}`} className="group flex h-full flex-col overflow-hidden rounded-2xl border bg-card transition-colors hover:border-primary">
      <div className="relative aspect-video bg-notebook">
        {cover ? (
          // eslint-disable-next-line @next/next/no-img-element -- public storage image
          <img src={cover} alt="" className="size-full object-cover" loading="lazy" />
        ) : (
          <div className="grid size-full place-items-center text-ink-300">
            <BookOpen aria-hidden className="size-10" />
          </div>
        )}
      </div>
      <div className="flex flex-1 flex-col gap-2 p-4">
        <div className="flex flex-wrap gap-1.5">
          <Badge variant="outline">{levelName}</Badge>
          <Badge variant="outline">{subjectName}</Badge>
          {course.access_type === "free" ? <Badge variant="success">{t("access.free")}</Badge> : <Badge>{t("access.premium")}</Badge>}
        </div>
        <h3 className="font-display text-lg font-semibold leading-snug group-hover:text-primary">{course.title}</h3>
        {course.subtitle ? <p className="line-clamp-2 text-sm text-muted-foreground">{course.subtitle}</p> : null}
        <p className="mt-auto pt-2 text-xs text-muted-foreground">
          {course.teacherName ? `${t("by", { name: course.teacherName })} · ` : ""}
          {t("lessonsCount", { count: course.lessonCount })}
        </p>
      </div>
    </Link>
  );
}

export function CourseGridSkeleton() {
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" aria-busy>
      {Array.from({ length: 6 }, (_, i) => (
        <div key={i} className="h-72 animate-pulse rounded-2xl border bg-card" />
      ))}
    </div>
  );
}
