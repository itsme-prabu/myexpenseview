import { z } from "zod";

export const MAX_RECEIPT_BYTES = 1024 * 1024; // strictly smaller than 1 MB

export function validateReceiptFile(file: File): string | null {
  if (!file.type.startsWith("image/")) {
    return "Please select an image file (JPG, PNG, WebP, or GIF).";
  }
  if (file.size >= MAX_RECEIPT_BYTES) {
    const sizeMb = (file.size / (1024 * 1024)).toFixed(2);
    return `Receipt image must be smaller than 1 MB (selected file is ${sizeMb} MB).`;
  }
  return null;
}

export const transactionFormSchema = z
  .object({
    type: z.enum(["expense", "income", "savings"]),
    amount: z
      .string()
      .trim()
      .min(1, "Enter an amount")
      .refine((v) => !Number.isNaN(Number(v)) && Number(v) > 0, {
        message: "Amount must be greater than ₹0",
      }),
    categoryId: z.string(),
    subcategory: z.string().max(50).optional(),
    date: z.string().min(1, "Choose a date"),
    time: z.string().optional(),
    paymentMethod: z.enum([
      "Cash",
      "UPI",
      "Debit Card",
      "Credit Card",
      "Bank Transfer",
      "Other",
    ]),
    description: z
      .string()
      .trim()
      .max(120, "Description must be 120 characters or fewer"),
    isRecurring: z.boolean(),
    recurrenceFrequency: z.enum(["daily", "weekly", "monthly"]).optional(),
    isShared: z.boolean(),
  })
  .superRefine((data, ctx) => {
    if (data.type !== "savings" && !data.categoryId.trim()) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["categoryId"],
        message: "Select a category",
      });
    }
  });

export type TransactionFormValues = z.infer<typeof transactionFormSchema>;
