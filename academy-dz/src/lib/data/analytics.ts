import type { ColumnPoint } from "@/components/analytics/charts";
import { formatDate, formatNumber } from "@/lib/utils";

export const PERIODS = [7, 30, 90] as const;
export type Period = (typeof PERIODS)[number];

export function parsePeriod(value: unknown): Period {
  const n = Number(Array.isArray(value) ? value[0] : value);
  return (PERIODS as readonly number[]).includes(n) ? (n as Period) : 30;
}

export interface Named {
  name_ar: string;
  name_fr: string | null;
  name_en?: string | null;
}

export function localName(row: Named, locale: string): string {
  if (locale === "fr") return row.name_fr || row.name_ar;
  if (locale === "en") return row.name_en || row.name_fr || row.name_ar;
  return row.name_ar;
}

export interface PlatformPoint {
  start: string;
  signups: number;
  active: number;
  lessons: number;
  exams: number;
  revenue: number | null;
}

export interface PlatformAnalytics {
  days: Period;
  from: string;
  to: string;
  bucket: "day" | "week";
  money: boolean;
  series: PlatformPoint[];
  totals: {
    new_users: number;
    new_users_prev: number;
    active_learners: number;
    active_learners_prev: number;
    enrollments: number;
    enrollments_prev: number;
    lessons: number;
    lessons_prev: number;
    exams: number;
    exams_prev: number;
    avg_score: number | null;
    revenue: number | null;
    revenue_prev: number | null;
    payments: number | null;
  };
  snapshot: { users: number; students: number; teachers: number; published_courses: number; active_subscribers: number | null };
  levels: (Named & { id: string; students: number })[];
  wilayas: { code: number; name_ar: string; name_fr: string; students: number }[];
  top_courses: { id: string; title: string; enrollments: number; active: number; lessons_completed: number }[];
  payment_methods: { method: "bank_transfer" | "cib" | "edahabia"; count: number; total: number }[] | null;
  plans: (Named & { id: string; subscribers: number })[] | null;
}

export interface TeacherCourseStats {
  id: string;
  title: string;
  status: string;
  lessons: number;
  students: number;
  finished: number;
  avg_progress: number | null;
  new_enrollments: number;
  lessons_completed: number;
  exams_submitted: number;
  avg_score: number | null;
  to_grade: number;
}

export interface TeacherAnalytics {
  days: Period;
  from: string;
  to: string;
  bucket: "day" | "week";
  series: { start: string; enrollments: number; lessons: number }[];
  totals: {
    students: number;
    new_enrollments: number;
    new_enrollments_prev: number;
    lessons: number;
    lessons_prev: number;
    exams: number;
    exams_prev: number;
    avg_score: number | null;
    to_grade: number;
  };
  courses: TeacherCourseStats[];
}

export interface FunnelRow {
  lesson_id: string;
  title: string;
  section_title: string | null;
  lesson_position: number;
  started: number;
  completed: number;
  avg_watch_minutes: number | null;
}

/** Axis/tooltip label of a bucket: a day, or the week starting that day. */
export function bucketLabels(locale: string, start: string, bucket: "day" | "week", weekOf: (date: string) => string) {
  const at = `${start}T12:00:00Z`;
  const short = formatDate(locale, at, { dateStyle: undefined, day: "numeric", month: "short" });
  const long = formatDate(locale, at, { dateStyle: "long" });
  return bucket === "week" ? { short: weekOf(short), long: weekOf(long) } : { short, long };
}

/** Turns one metric of a series into chart columns. */
export function toColumns<T extends { start: string }>(
  series: T[],
  pick: (p: T) => number,
  opts: { locale: string; bucket: "day" | "week"; weekOf: (date: string) => string; unit?: (value: string) => string },
): ColumnPoint[] {
  return series.map((p) => {
    const value = Number(pick(p) ?? 0);
    const { short, long } = bucketLabels(opts.locale, p.start, opts.bucket, opts.weekOf);
    const display = opts.unit ? opts.unit(formatNumber(opts.locale, value)) : formatNumber(opts.locale, value);
    return { key: p.start, axisLabel: short, description: `${long}: ${display}`, value, display };
  });
}
