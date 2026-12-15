import { CheckRequest } from "./schema";

/** The deployment the documentation examples call. */
export const DOCS_BASE_URL = "https://procureai-calabar.vercel.app";

/** A request body used in the docs. A test checks that it passes the real schema, so the examples cannot drift. */
export const EXAMPLE_REQUEST = {
  chatText: "Hello, the generator is 450,000 naira. Please send the full amount first, then I will ship. Hurry, only one left.",
  vendorName: "Calabar Power Supplies",
} as const;

export const CURL_EXAMPLE = `curl -sS -X POST ${DOCS_BASE_URL}/api/v1/shield/check \\
  -H "Content-Type: application/json" \\
  -d '${JSON.stringify(EXAMPLE_REQUEST)}'`;

export const JS_EXAMPLE = `const res = await fetch("${DOCS_BASE_URL}/api/v1/shield/check", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(${JSON.stringify(EXAMPLE_REQUEST, null, 2).replace(/\n/g, "\n  ")}),
});

const data = await res.json();
if (!res.ok) {
  // data.error = { code, message, requestId, issues? }
  throw new Error(data.error.code + ": " + data.error.message + " (" + data.error.requestId + ")");
}
console.log(data.result.level, data.result.riskScore);
for (const s of data.result.signals) console.log(s.level, s.title);`;

export const PREFLIGHT_EXAMPLE = `curl -i -X OPTIONS ${DOCS_BASE_URL}/api/v1/shield/check \\
  -H "Origin: https://example.com" \\
  -H "Access-Control-Request-Method: POST" \\
  -H "Access-Control-Request-Headers: content-type"`;

export const ERROR_EXAMPLE = `{
  "error": {
    "code": "invalid_request",
    "message": "Some fields are missing or invalid.",
    "requestId": "req_5f2c0b7e9a4d41c8b6a1e3d0",
    "issues": [{ "path": "accountNumber", "message": "A Nigerian account number has exactly 10 digits." }]
  }
}`;

export function exampleIsValid(): boolean {
  return CheckRequest.safeParse(EXAMPLE_REQUEST).success;
}
