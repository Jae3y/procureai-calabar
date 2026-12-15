import type { ShieldResult } from "./types";

/**
 * Shield over USSD, for buyers and traders without a smartphone or data. Africa's Talking sends the whole session's
 * input so far as "1*0123456789*3"; this module turns it into the next screen. Pure, so every path is tested.
 * Screens start with "CON " (wait for input) or "END " (close). Kept under 160 characters where it matters.
 */

export const USSD_BANKS: ReadonlyArray<{ key: string; label: string; hint: string }> = [
  { key: "1", label: "GTB", hint: "GTB" },
  { key: "2", label: "Access", hint: "Access" },
  { key: "3", label: "First Bank", hint: "First Bank" },
  { key: "4", label: "UBA", hint: "UBA" },
  { key: "5", label: "Zenith", hint: "Zenith" },
  { key: "6", label: "Opay", hint: "Opay" },
  { key: "7", label: "Moniepoint", hint: "Moniepoint" },
  { key: "8", label: "PalmPay", hint: "PalmPay" },
  { key: "9", label: "Kuda", hint: "Kuda" },
];

export type UssdStep =
  | { kind: "screen"; text: string }
  | { kind: "check"; accountNumber: string; bankName: string }
  | { kind: "report"; accountNumber: string };

const MAIN = "CON ProcureAI Shield\nCheck a vendor before you pay\n1. Check an account number\n2. Report a scam account\n3. How to avoid vendor scams";
const BANKS = `CON Which bank?\n${USSD_BANKS.map((b) => `${b.key}. ${b.label}`).join("\n")}`;
const TIPS =
  "END Before you pay a vendor:\n- Never share OTP or PIN\n- Pay only into the business's own account\n- Avoid full payment upfront\n- Check the account here first";

/** The digits of a typed account number, or "" when it holds anything but digits, spaces and hyphens. */
const nuban = (s: string | undefined) => (/^[\d\s-]*$/.test(s ?? "") ? (s ?? "").replace(/\D/g, "") : "");

export function ussdStep(text: string): UssdStep {
  const parts = text === "" ? [] : text.split("*").map((x) => x.trim());
  const [choice, acct, bank] = parts;
  if (parts.length === 0) return { kind: "screen", text: MAIN };
  if (choice === "3") return { kind: "screen", text: TIPS };
  if (choice === "1" || choice === "2") {
    if (parts.length === 1) return { kind: "screen", text: "CON Enter the 10-digit account number the vendor gave you:" };
    if (nuban(acct).length !== 10) return { kind: "screen", text: "END That isn't a 10-digit account number. Dial again to retry." };
    if (choice === "2") return { kind: "report", accountNumber: nuban(acct) };
    if (parts.length === 2) return { kind: "screen", text: BANKS };
    const b = USSD_BANKS.find((x) => x.key === bank);
    if (!b) return { kind: "screen", text: "END Choose a bank from the list. Dial again to retry." };
    return { kind: "check", accountNumber: nuban(acct), bankName: b.hint };
  }
  return { kind: "screen", text: "END Choose 1, 2 or 3. Dial again to retry." };
}

const SHORT = { high_risk: "HIGH RISK. Don't pay.", caution: "CAUTION. Warning signs.", no_red_flags: "No red flags found.", not_enough_info: "Couldn't check this account now." } as const;

/** The verdict as one short USSD screen. */
export function ussdVerdict(r: ShieldResult): string {
  // The bank could not be asked, but the scam registry was: say what is known instead of only what is not.
  if (r.level === "not_enough_info" && r.checked.registry) {
    return "END No scam reports on this account yet.\nThe bank name couldn't be checked now, so ask the vendor for it.\nAvoid full payment upfront.";
  }
  const lines: string[] = [SHORT[r.level]];
  if (r.account?.resolvedName) lines.push(`Name: ${r.account.resolvedName.toUpperCase().slice(0, 40)}`);
  const worst = r.signals.find((s) => s.level === "danger" || s.level === "warning");
  if (worst) lines.push(worst.title.slice(0, 70));
  else if (r.level === "no_red_flags") lines.push("Still avoid full payment upfront.");
  return `END ${lines.join("\n")}`.slice(0, 182);
}
