import { ArrowLeft, ArrowRight } from "lucide-react";
import { getLocale } from "next-intl/server";
import { Button } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { localeDirection } from "@/i18n/routing";

/** "← label" link at the top of editor pages, pointing the right way in RTL. */
export async function BackLink({ href, children }: { href: string; children: React.ReactNode }) {
  const locale = await getLocale();
  const Back = localeDirection(locale) === "rtl" ? ArrowRight : ArrowLeft;
  return (
    <Button asChild variant="ghost" size="sm" className="mb-3 -ms-2">
      <Link href={href}>
        <Back aria-hidden />
        {children}
      </Link>
    </Button>
  );
}
