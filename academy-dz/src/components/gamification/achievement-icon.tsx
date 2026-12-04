import { Award, BookOpen, Flame, Footprints, Library, Pencil, Sparkles, Star, Target, Trophy } from "lucide-react";

/** Icons an administrator may name in achievements.icon (unknown names fall back to a medal). */
const ICONS = {
  award: Award,
  "book-open": BookOpen,
  flame: Flame,
  footprints: Footprints,
  library: Library,
  pencil: Pencil,
  sparkles: Sparkles,
  star: Star,
  target: Target,
  trophy: Trophy,
} as const;

export function AchievementIcon({ name, className }: { name: string; className?: string }) {
  const Icon = ICONS[name as keyof typeof ICONS] ?? Award;
  return <Icon aria-hidden className={className} />;
}
