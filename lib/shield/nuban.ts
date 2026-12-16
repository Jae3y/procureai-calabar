/**
 * The check digit every Nigerian bank account number carries (the Central Bank's NUBAN standard): the tenth digit is
 * worked out from the bank's code and the first nine. A number whose tenth digit doesn't fit was mistyped, made up, or
 * belongs to another bank. It needs no lookup, so Shield uses it when the bank itself can't be asked.
 *
 * Only banks whose accounts are known to follow the rule are listed, with the codes of banks they absorbed, because those
 * customers kept their numbers. Fintechs (OPay, PalmPay, Moniepoint, Kuda) number accounts differently, so they get no answer.
 */
const CODES: Record<string, readonly string[]> = {
  "011": ["011"], // First Bank
  "033": ["033"], // UBA
  "044": ["044", "063"], // Access, and the old Diamond Bank
  "057": ["057"], // Zenith
  "058": ["058"], // GTBank
  "070": ["070"], // Fidelity
};

const WEIGHTS = [3, 7, 3, 3, 7, 3, 3, 7, 3, 3, 7, 3] as const;

function checkDigit(bankCode: string, firstNine: string): number {
  const sum = [...(bankCode + firstNine)].reduce((total, digit, i) => total + Number(digit) * WEIGHTS[i]!, 0);
  return (10 - (sum % 10)) % 10;
}

/** Whether the number can belong to that bank. Null when the bank isn't one this rule covers. */
export function fitsBank(accountNumber: string, bankCode: string): boolean | null {
  const codes = CODES[bankCode];
  if (!codes || !/^\d{10}$/.test(accountNumber)) return null;
  return codes.some((code) => checkDigit(code, accountNumber.slice(0, 9)) === Number(accountNumber[9]));
}
