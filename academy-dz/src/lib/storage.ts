import { publicEnv } from "@/lib/env";

/** Public URL of a course cover (the course-covers bucket is public). */
export function coverUrl(path: string | null | undefined): string | null {
  if (!path) return null;
  const encoded = path.split("/").map(encodeURIComponent).join("/");
  return `${publicEnv().NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/course-covers/${encoded}`;
}
