import { z } from "zod";

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, "tooLong")
    .transform((v) => (v === "" ? null : v))
    .nullable();

export const profileSchema = z.object({
  fullName: z.string().trim().min(2, "nameMin").max(120, "nameMax"),
  phone: z
    .string()
    .trim()
    .transform((v) => v.replace(/[\s.-]/g, ""))
    .refine((v) => v === "" || /^\+?[0-9]{9,15}$/.test(v), "phone")
    .transform((v) => (v === "" ? null : v)),
  wilayaCode: z
    .string()
    .transform((v) => (v === "" ? null : Number(v)))
    .refine((v) => v === null || (Number.isInteger(v) && v >= 1 && v <= 99), "required"),
  preferredLocale: z.enum(["ar", "fr", "en"]),
});

export const studiesSchema = z.object({
  levelId: z.union([z.uuid(), z.literal("")]).transform((v) => v || null),
  streamId: z.union([z.uuid(), z.literal("")]).transform((v) => v || null),
  schoolName: optionalText(200),
  leaderboardVisibility: z.enum(["public", "anonymous", "hidden"]),
});
