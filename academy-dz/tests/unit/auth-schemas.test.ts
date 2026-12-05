import { describe, expect, it } from "vitest";
import { fieldErrors, loginSchema, resetSchema, signupSchema } from "@/features/auth/schemas";
import { mapAuthError } from "@/features/auth/errors";

describe("auth validation", () => {
  const valid = {
    fullName: "أمينة بن علي",
    email: "  Amina@Example.COM ",
    password: "motdepasse1",
    accountType: "student" as const,
    levelCode: "3AS",
    streamCode: "SE",
    terms: true as const,
  };

  it("accepts a valid student sign-up and normalises the email", () => {
    const parsed = signupSchema.parse(valid);
    expect(parsed.email).toBe("amina@example.com");
  });

  it("requires a level for students but not for teachers", () => {
    const student = signupSchema.safeParse({ ...valid, levelCode: undefined });
    expect(student.success).toBe(false);
    expect(fieldErrors(student.error!)).toMatchObject({ levelCode: "level" });
    expect(signupSchema.safeParse({ ...valid, accountType: "teacher", levelCode: undefined }).success).toBe(true);
  });

  it("enforces password strength and terms", () => {
    const weak = signupSchema.safeParse({ ...valid, password: "12345678", terms: false });
    const errors = fieldErrors(weak.error!);
    expect(errors.password).toBe("passwordWeak");
    expect(errors.terms).toBe("terms");
    expect(fieldErrors(signupSchema.safeParse({ ...valid, password: "a1" }).error!).password).toBe("passwordMin");
  });

  it("accepts Arabic letters in passwords", () => {
    expect(signupSchema.safeParse({ ...valid, password: "كلمةسر2026" }).success).toBe(true);
  });

  it("rejects malformed emails and empty login fields", () => {
    const res = loginSchema.safeParse({ email: "not-an-email", password: "" });
    expect(fieldErrors(res.error!)).toEqual({ email: "email", password: "required" });
  });

  it("checks that both reset passwords match", () => {
    const res = resetSchema.safeParse({ password: "nouveau123", confirm: "nouveau124" });
    expect(fieldErrors(res.error!)).toEqual({ confirm: "mismatch" });
  });
});

describe("auth error mapping", () => {
  it.each([
    [{ code: "invalid_credentials" }, "invalid_credentials"],
    [{ code: "email_not_confirmed" }, "email_not_confirmed"],
    [{ code: "user_already_exists" }, "user_already_exists"],
    [{ code: "over_email_send_rate_limit" }, "rate_limited"],
    [{ status: 429 }, "rate_limited"],
    [{ code: "otp_expired" }, "link_invalid"],
    [{ message: "Invalid login credentials" }, "invalid_credentials"],
    [{ message: "something else" }, "unknown"],
    [null, "unknown"],
  ])("%j → %s", (input, expected) => {
    expect(mapAuthError(input)).toBe(expected);
  });
});
