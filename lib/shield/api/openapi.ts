import { API_VERSION } from "./http";
import { MAX_BODY_BYTES, MAX_CHAT_CHARS } from "./schema";
import { EXAMPLE_REQUEST } from "./examples";

const ref = (name: string) => ({ $ref: `#/components/schemas/${name}` });

const errorResponse = (description: string) => ({ description, headers: commonHeaders(), content: { "application/json": { schema: ref("Error") } } });

function commonHeaders() {
  return {
    "X-Request-Id": { description: "Identifies this request. Quote it when you contact us.", schema: { type: "string" } },
    "Access-Control-Allow-Origin": { description: "Always `*`, so every website may call the API from a browser.", schema: { type: "string" } },
  };
}

const rateHeaders = {
  "RateLimit-Limit": { description: "Requests allowed in the current window.", schema: { type: "integer" } },
  "RateLimit-Remaining": { description: "Requests left in the current window.", schema: { type: "integer" } },
  "RateLimit-Reset": { description: "Seconds until the window resets.", schema: { type: "integer" } },
};

/** The OpenAPI 3.1 description of the public Shield API. `origin` is the address the document was fetched from. */
export function buildOpenApi(origin: string) {
  return {
    openapi: "3.1.0",
    info: {
      title: "ProcureAI Shield API",
      version: API_VERSION,
      summary: "Check a vendor before you pay them.",
      description:
        "Send a vendor's chat and, if you have it, the account number they asked you to pay. Shield finds the scam tactics in the chat, checks the account with the bank and the community registry, compares the price with the Fair Price Index, and returns a verdict with reasons. An AI model may help read a messy chat, but every claim it makes must quote words that are really in the chat, and the verdict is computed by code from the signals, never by the model. Free, no API key. Limits apply per network address.",
      license: { name: "Free to use", identifier: "LicenseRef-ProcureAI-Free" },
    },
    servers: [{ url: origin }],
    tags: [{ name: "Shield" }],
    paths: {
      "/api/v1/shield/check": {
        post: {
          tags: ["Shield"],
          operationId: "checkVendor",
          summary: "Check a vendor",
          description: `Body limit ${MAX_BODY_BYTES} bytes. Limits per network address: 20 checks per 10 minutes and 100 per day. Every response carries \`X-Request-Id\`.`,
          requestBody: {
            required: true,
            content: { "application/json": { schema: ref("CheckRequest"), example: EXAMPLE_REQUEST } },
          },
          responses: {
            "200": { description: "The check ran.", headers: { ...commonHeaders(), ...rateHeaders }, content: { "application/json": { schema: ref("CheckResponse") } } },
            "400": errorResponse("The body is not valid JSON (`invalid_json`)."),
            "413": errorResponse("The body is larger than the limit (`payload_too_large`)."),
            "415": errorResponse("Content-Type is not application/json (`unsupported_media_type`)."),
            "422": errorResponse("A field is missing or invalid (`invalid_request`). `error.issues` lists each one."),
            "429": {
              description: "Too many checks from this address (`rate_limited`). Wait for `Retry-After` seconds.",
              headers: { ...commonHeaders(), ...rateHeaders, "Retry-After": { description: "Seconds to wait.", schema: { type: "integer" } } },
              content: { "application/json": { schema: ref("Error") } },
            },
            "500": errorResponse("Something went wrong on our side (`internal_error`)."),
            "503": errorResponse("The check is not available right now (`service_unavailable`)."),
          },
        },
        options: {
          tags: ["Shield"],
          operationId: "checkVendorPreflight",
          summary: "CORS preflight",
          description: "Browsers send this before a cross-site POST. It answers with the allowed origins, methods and headers.",
          responses: { "204": { description: "Allowed.", headers: { ...commonHeaders(), "Access-Control-Allow-Methods": { schema: { type: "string" } }, "Access-Control-Allow-Headers": { schema: { type: "string" } } } } },
        },
      },
      "/api/v1/openapi.json": {
        get: {
          tags: ["Shield"],
          operationId: "getOpenApi",
          summary: "This document",
          responses: { "200": { description: "The OpenAPI 3.1 document.", content: { "application/json": { schema: { type: "object" } } } } },
        },
      },
    },
    components: {
      schemas: {
        CheckRequest: {
          type: "object",
          additionalProperties: false,
          description: "At least one of `chatText` or `accountNumber` is required. Unknown fields are rejected.",
          anyOf: [{ required: ["chatText"] }, { required: ["accountNumber"] }],
          properties: {
            chatText: { type: "string", maxLength: MAX_CHAT_CHARS, description: "The vendor's chat, pasted as text." },
            accountNumber: { type: "string", description: "The 10-digit account the vendor asked to be paid into. Spaces and dashes are ignored.", examples: ["0123456789"] },
            bankCode: { type: "string", pattern: "^[A-Za-z0-9-]{1,10}$", description: "The bank's code, when you know it." },
            bankName: { type: "string", minLength: 1, maxLength: 60, description: "The bank as people say it, for example `GTB` or `Opay`, when you have no code." },
            vendorName: { type: "string", minLength: 1, maxLength: 120, description: "The business or person the vendor says they are. Used to compare with the name the bank holds." },
          },
        },
        Signal: {
          type: "object",
          required: ["id", "level", "title", "detail", "source"],
          properties: {
            id: { type: "string", description: "A stable identifier, for example `full_payment_upfront`." },
            level: { type: "string", enum: ["danger", "warning", "good", "info"] },
            title: { type: "string", description: "One plain sentence a buyer can read." },
            detail: { type: "string" },
            evidence: { type: "string", description: "The words from the chat that triggered the signal, with a little of the text around them." },
            match: { type: "string", description: "Exactly the words that matched, as written in the chat. Use it to highlight them." },
            source: { type: "string", enum: ["chat", "ai", "bank", "registry", "prices", "number"] },
          },
        },
        CheckResult: {
          type: "object",
          required: ["level", "riskScore", "headline", "signals", "advice", "checkId", "account", "price", "checked", "shareUrl"],
          properties: {
            level: { type: "string", enum: ["high_risk", "caution", "no_red_flags", "not_enough_info"], description: "`no_red_flags` is never a guarantee that a vendor is safe." },
            riskScore: { type: "integer", minimum: 0, maximum: 100, description: "Higher is riskier. Computed from the signals by code." },
            headline: { type: "string" },
            signals: { type: "array", items: ref("Signal") },
            advice: { type: "array", items: { type: "string" }, description: "What to do next, most important first." },
            checkId: { type: ["string", "null"], description: "The saved check. Null if it could not be saved." },
            shareUrl: { type: ["string", "null"], format: "uri", description: "A page showing the verdict, safe to share. The chat is not stored or shown." },
            account: {
              type: ["object", "null"],
              properties: { accountNumber: { type: "string" }, bankName: { type: ["string", "null"] }, resolvedName: { type: ["string", "null"], description: "The name the bank holds for the account." } },
            },
            price: {
              type: ["object", "null"],
              properties: {
                item: { type: "string" },
                quotedNaira: { type: "number" },
                medianNaira: { type: "number" },
                unit: { type: "string" },
                market: { type: "string" },
                observedOn: { type: "string", description: "When the index price was recorded (a date)." },
              },
            },
            checked: {
              type: "object",
              description: "Which helpers actually ran. A helper that was down is `false` and is not counted against the vendor.",
              properties: {
                ai: { type: "boolean" },
                bank: { type: "boolean" },
                registry: { type: "boolean" },
                prices: { type: "boolean" },
                screenshot: { type: "boolean" },
                voiceNote: { type: "boolean" },
              },
            },
          },
        },
        CheckResponse: {
          type: "object",
          required: ["requestId", "apiVersion", "result"],
          properties: { requestId: { type: "string" }, apiVersion: { type: "string", const: API_VERSION }, result: ref("CheckResult") },
        },
        Error: {
          type: "object",
          required: ["error"],
          properties: {
            error: {
              type: "object",
              required: ["code", "message", "requestId"],
              properties: {
                code: { type: "string", description: "A stable, machine-readable code." },
                message: { type: "string" },
                requestId: { type: "string" },
                issues: { type: "array", items: { type: "object", required: ["path", "message"], properties: { path: { type: "string" }, message: { type: "string" } } } },
              },
            },
          },
        },
      },
    },
  };
}
