import { BarChart3, CalendarClock, ClipboardCheck, FileText, ListChecks, PlayCircle, Sigma, Users } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { SectionHeading } from "./section-heading";

export async function FeaturesSection() {
  const t = await getTranslations("landing.features");
  const groups = [
    {
      title: t("students"),
      items: [
        { icon: PlayCircle, title: t("s1t"), text: t("s1d") },
        { icon: Sigma, title: t("s2t"), text: t("s2d") },
        { icon: ClipboardCheck, title: t("s3t"), text: t("s3d") },
        { icon: BarChart3, title: t("s4t"), text: t("s4d") },
      ],
    },
    {
      title: t("teachers"),
      items: [
        { icon: FileText, title: t("t1t"), text: t("t1d") },
        { icon: ListChecks, title: t("t2t"), text: t("t2d") },
        { icon: Users, title: t("t3t"), text: t("t3d") },
        { icon: CalendarClock, title: t("t4t"), text: t("t4d") },
      ],
    },
  ];
  return (
    <section id="features" aria-labelledby="features-title" className="scroll-mt-20 py-16 sm:py-24">
      <div className="mx-auto max-w-[1240px] px-4 sm:px-6">
        <SectionHeading id="features-title" title={t("title")} />
        <div className="grid gap-10 lg:grid-cols-2 lg:gap-8">
          {groups.map((group, gi) => (
            <div key={group.title}>
              <h3 className="mb-4 flex items-center gap-3 text-lg font-bold">
                <span className={gi === 0 ? "h-6 w-1 rounded-full bg-primary" : "h-6 w-1 rounded-full bg-accent"} />
                {group.title}
              </h3>
              <ul className="grid gap-3 sm:grid-cols-2">
                {group.items.map((item) => (
                  <li key={item.title} className="rounded-2xl border bg-card p-5">
                    <item.icon aria-hidden className={gi === 0 ? "size-6 text-primary" : "size-6 text-accent"} />
                    <p className="mt-3 font-semibold">{item.title}</p>
                    <p className="mt-1 text-sm text-muted-foreground">{item.text}</p>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
