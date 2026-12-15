/**
 * The payment provider's own test account. It belongs to nobody and its lookups have no daily cap, so the examples and the
 * USSD phone on the website can show a real bank answer without looking up a real person. It can't be reported.
 */
export const PRACTICE_ACCOUNT = { number: "0000000000", bankCode: "001", bankName: "Paystack test bank" } as const;
