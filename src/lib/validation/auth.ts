import { z } from "zod";

export const usernameSchema = z
  .string()
  .trim()
  .transform((v) => v.replace(/^@/, "").toLowerCase())
  .refine((v) => /^[a-z0-9_]{3,24}$/.test(v), {
    message:
      "Username must be 3–24 characters using lowercase letters, numbers, or underscores.",
  });

export const optionalPhoneNumberSchema = z
  .string()
  .trim()
  .transform((v) => v.replace(/\D/g, ""))
  .refine((v) => v === "" || /^[0-9]{4,15}$/.test(v), {
    message: "Enter 4–15 digits for the phone number, or leave blank.",
  });

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email("Enter a valid email address"),
  password: z.string().min(6, "Password must be at least 6 characters"),
});

export const signupSchema = z
  .object({
    displayName: z
      .string()
      .trim()
      .min(2, "Display name must be at least 2 characters")
      .max(60),
    username: usernameSchema,
    email: z.string().trim().toLowerCase().email("Enter a valid email address"),
    phoneCountryCode: z.string().trim(),
    phoneNumber: optionalPhoneNumberSchema,
    password: z.string().min(6, "Password must be at least 6 characters"),
    confirmPassword: z.string().min(6, "Confirm your password"),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: "Passwords do not match",
    path: ["confirmPassword"],
  });

export const forgotPasswordSchema = z.object({
  email: z.string().trim().toLowerCase().email("Enter a valid email address"),
  reason: z.string().trim().max(300),
});

export const completeResetPasswordSchema = z
  .object({
    email: z.string().trim().toLowerCase().email("Enter a valid email address"),
    requestCode: z
      .string()
      .trim()
      .min(4, "Enter your reset request code (e.g. RST-XXXXXX)"),
    recoveryToken: z
      .string()
      .trim()
      .min(8, "Enter the recovery token provided by the administrator"),
    password: z.string().min(6, "Password must be at least 6 characters"),
    confirmPassword: z.string().min(6, "Confirm your password"),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: "Passwords do not match",
    path: ["confirmPassword"],
  });

export const resetPasswordSchema = z
  .object({
    password: z.string().min(6, "Password must be at least 6 characters"),
    confirmPassword: z.string().min(6, "Confirm your password"),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: "Passwords do not match",
    path: ["confirmPassword"],
  });

export const changePasswordSchema = z
  .object({
    password: z.string().min(6, "New password must be at least 6 characters"),
    confirmPassword: z.string().min(6, "Confirm your new password"),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: "Passwords do not match",
    path: ["confirmPassword"],
  });

export const profileUpdateSchema = z.object({
  displayName: z
    .string()
    .trim()
    .min(2, "Display name must be at least 2 characters")
    .max(60),
  username: usernameSchema,
  currency: z.enum(["INR", "USD", "EUR", "GBP"]),
  phoneCountryCode: z.string().trim(),
  phoneNumber: optionalPhoneNumberSchema,
  phoneVisible: z.boolean(),
});

export const adminCreateUserSchema = z.object({
  displayName: z
    .string()
    .trim()
    .min(2, "Name must be at least 2 characters")
    .max(60),
  email: z.string().trim().toLowerCase().email("Enter a valid email address"),
  username: z
    .string()
    .trim()
    .transform((v) => (v ? v.replace(/^@/, "").toLowerCase() : ""))
    .refine((v) => v === "" || /^[a-z0-9_]{3,24}$/.test(v), {
      message:
        "Username must be 3–24 characters using lowercase letters, numbers, or underscores.",
    }),
  phoneCountryCode: z.string().trim(),
  phoneNumber: optionalPhoneNumberSchema,
  password: z.string().min(6, "Initial password must be at least 6 characters"),
  accountStatus: z.enum(["approved", "pending"]),
  mustChangePassword: z.boolean(),
});

export type LoginValues = z.infer<typeof loginSchema>;
export type SignupValues = z.infer<typeof signupSchema>;
export type ForgotPasswordValues = z.infer<typeof forgotPasswordSchema>;
export type CompleteResetPasswordValues = z.infer<
  typeof completeResetPasswordSchema
>;
export type ResetPasswordValues = z.infer<typeof resetPasswordSchema>;
export type ChangePasswordValues = z.infer<typeof changePasswordSchema>;
export type ProfileUpdateValues = z.infer<typeof profileUpdateSchema>;
export type AdminCreateUserValues = z.infer<typeof adminCreateUserSchema>;
