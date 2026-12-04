import { z } from "zod";
import { optionalDateTime } from "@/features/assessments/schemas";

export const CHALLENGE_METRICS = ["lessons_completed", "exercises_attempted", "exams_submitted", "points_earned"] as const;

export const challengeSchema = z
  .object({
    title: z.string().trim().min(3).max(200),
    description: z.string().trim().max(2000),
    levelId: z.union([z.literal(""), z.uuid()]),
    metric: z.enum(CHALLENGE_METRICS),
    target: z.number().int().min(1).max(10000),
    rewardPoints: z.number().int().min(0).max(10000),
    startsAt: optionalDateTime,
    endsAt: optionalDateTime,
  })
  .superRefine((c, ctx) => {
    if (!c.startsAt) ctx.addIssue({ code: "custom", path: ["startsAt"], message: "required" });
    if (!c.endsAt) ctx.addIssue({ code: "custom", path: ["endsAt"], message: "required" });
    if (c.startsAt && c.endsAt && c.endsAt <= c.startsAt) ctx.addIssue({ code: "custom", path: ["endsAt"], message: "order" });
  });
export type ChallengeInput = z.input<typeof challengeSchema>;
