import { z } from "zod";

/**
 * Validation shared by forms (instant feedback) and the server.
 * Error messages are translation keys under "validation.*".
 */
export const emailSchema = z.string().trim().toLowerCase().min(1, "required").max(254, "tooLong").pipe(z.email("email"));

export const passwordSchema = z
  .string()
  .min(8, "passwordMin")
  .max(72, "passwordMax")
  .refine((v) => /\p{L}/u.test(v) && /\d/.test(v), "passwordWeak");

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, "required").max(72, "passwordMax"),
});

export const signupSchema = z
  .object({
    fullName: z.string().trim().min(2, "nameMin").max(120, "nameMax"),
    email: emailSchema,
    password: passwordSchema,
    accountType: z.enum(["student", "teacher"]),
    levelCode: z.string().max(16).optional(),
    streamCode: z.string().max(16).optional(),
    terms: z.literal(true, "terms"),
  })
  .superRefine((value, ctx) => {
    if (value.accountType === "student" && !value.levelCode) {
      ctx.addIssue({ code: "custom", path: ["levelCode"], message: "level" });
    }
  });

export const forgotSchema = z.object({ email: emailSchema });

export const resetSchema = z
  .object({ password: passwordSchema, confirm: z.string() })
  .refine((v) => v.password === v.confirm, { path: ["confirm"], message: "mismatch" });

export type FieldErrors = Record<string, string>;

/** Converts a ZodError into { field: translationKey } (first issue per field). */
export function fieldErrors(error: z.ZodError): FieldErrors {
  const out: FieldErrors = {};
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? "form");
    if (!out[key]) out[key] = issue.message;
  }
  return out;
}
