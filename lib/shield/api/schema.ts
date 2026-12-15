import { z } from "zod";

/** The largest request body the public API reads, in bytes. A chat of 8,000 characters fits with room to spare. */
export const MAX_BODY_BYTES = 16_384;
export const MAX_CHAT_CHARS = 8_000;

const accountNumber = z
  .string()
  .trim()
  .max(20, "Use the 10-digit account number.")
  .transform((s) => s.replace(/[\s-]/g, ""))
  .pipe(z.string().regex(/^\d{10}$/, "A Nigerian account number has exactly 10 digits."));

/**
 * The body of POST /api/v1/shield/check. Strict: an unknown field is an error, so a typo such as "chat_text" is
 * reported instead of being ignored. At least one of chatText or accountNumber is required.
 */
export const CheckRequest = z
  .strictObject({
    chatText: z.string().max(MAX_CHAT_CHARS, `The chat can be at most ${MAX_CHAT_CHARS} characters.`).optional(),
    accountNumber: accountNumber.optional(),
    bankCode: z
      .string()
      .trim()
      .regex(/^[A-Za-z0-9-]{1,10}$/, "A bank code is up to 10 letters or digits.")
      .optional(),
    bankName: z.string().trim().min(1).max(60).optional(),
    vendorName: z.string().trim().min(1).max(120).optional(),
  })
  .refine((b) => Boolean(b.chatText?.trim()) || Boolean(b.accountNumber), {
    message: "Send chatText (the vendor's chat) or accountNumber, or both.",
    path: ["chatText"],
  });

export type CheckRequestT = z.output<typeof CheckRequest>;
