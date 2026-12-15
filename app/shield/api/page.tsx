import type { Metadata } from "next";
import { ApiTryIt } from "@/components/shield-api-try";
import { SiteShell } from "@/components/site-shell";
import { pageAccount } from "@/lib/http/page-auth";
import { pageMetadata } from "@/lib/seo";
import { CURL_EXAMPLE, DOCS_BASE_URL, ERROR_EXAMPLE, EXAMPLE_REQUEST, JS_EXAMPLE, PREFLIGHT_EXAMPLE } from "@/lib/shield/api/examples";
import { MAX_BODY_BYTES, MAX_CHAT_CHARS } from "@/lib/shield/api/schema";

export const dynamic = "force-dynamic";

export const metadata: Metadata = pageMetadata({
  path: "/shield/api",
  title: "ProcureAI Shield API: check a vendor from your own app",
  description: "A free, public API that checks a vendor's chat and account number for scam tactics and returns a verdict with reasons. Examples in curl and JavaScript, plus an OpenAPI 3.1 document.",
});

const FIELDS: Array<[string, string, string]> = [
  ["chatText", "string, up to " + MAX_CHAT_CHARS.toLocaleString("en-NG") + " characters", "The vendor's chat, pasted as text."],
  ["accountNumber", "string, 10 digits", "The account the vendor asked to be paid into. Spaces and dashes are ignored."],
  ["bankCode", "string, up to 10 letters or digits", "The bank's code, when you know it."],
  ["bankName", "string, up to 60 characters", "The bank as people say it, such as GTB or Opay, when you have no code."],
  ["vendorName", "string, up to 120 characters", "Who the vendor says they are. Shield compares it with the name the bank holds."],
];

function Code({ children, label }: { children: string; label: string }) {
  return (
    <div className="blog-body">
      <pre aria-label={label} tabIndex={0}>
        <code>{children}</code>
      </pre>
    </div>
  );
}

/** Documentation for the public Shield API. The examples are the same strings the tests check against the real schema. */
export default async function ShieldApiPage() {
  const signedIn = Boolean(await pageAccount());
  return (
    <SiteShell signedIn={signedIn}>
      <article className="account-narrow legal" style={{ maxWidth: 760 }}>
        <h1 className="account-title">Shield API</h1>
        <p className="note">Version 1. Free, no API key. Built for the TCC Hackathon 2026.</p>
        <p>
          Send Shield a vendor&apos;s chat, an account number, or both. It reads the chat for scam tactics, checks the account with the bank and the community
          registry, compares the price with the Fair Price Index, and returns a verdict with reasons. The verdict is decided by code from the signals. An AI model
          may help find signals in a messy chat, but each one must quote words that really appear in the chat, and the model never decides the verdict.
        </p>
        <p>
          A result of <code>no_red_flags</code> means nothing alarming was found. It is never a promise that a vendor is safe.
        </p>

        <section>
          <h2>Try it now</h2>
          <p>This sends a real request to the live API and shows exactly what it returns.</p>
          <ApiTryIt example={EXAMPLE_REQUEST} />
        </section>

        <section>
          <h2>Check a vendor</h2>
          <p>
            <code>POST {DOCS_BASE_URL}/api/v1/shield/check</code> with a JSON body. Send at least one of <code>chatText</code> or <code>accountNumber</code>. Unknown fields are
            rejected, so a typo is reported instead of ignored.
          </p>
          <div className="blog-body">
            <table className="blog-table">
              <thead>
                <tr>
                  <th>Field</th>
                  <th>Type</th>
                  <th>What it is</th>
                </tr>
              </thead>
              <tbody>
                {FIELDS.map(([name, type, what]) => (
                  <tr key={name}>
                    <td>
                      <code>{name}</code>
                    </td>
                    <td>{type}</td>
                    <td>{what}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p>The body can be at most {MAX_BODY_BYTES.toLocaleString("en-NG")} bytes and must be sent with <code>Content-Type: application/json</code>.</p>
        </section>

        <section>
          <h2>Example with curl</h2>
          <Code label="curl example">{CURL_EXAMPLE}</Code>
        </section>

        <section>
          <h2>Example with JavaScript</h2>
          <p>This works in a browser and in Node 18 or newer.</p>
          <Code label="JavaScript example">{JS_EXAMPLE}</Code>
        </section>

        <section>
          <h2>The answer</h2>
          <p>
            A successful call returns <code>200</code> with <code>requestId</code>, <code>apiVersion</code> and <code>result</code>. In <code>result</code>:
          </p>
          <ul>
            <li>
              <code>level</code>: <code>high_risk</code>, <code>caution</code>, <code>no_red_flags</code> or <code>not_enough_info</code>.
            </li>
            <li>
              <code>riskScore</code>: 0 to 100, higher is riskier.
            </li>
            <li>
              <code>headline</code> and <code>advice</code>: plain English for the buyer.
            </li>
            <li>
              <code>signals</code>: each one has <code>id</code>, <code>level</code>, <code>title</code>, <code>detail</code>, <code>source</code> and, for chat signals, the
              <code> evidence</code> words.
            </li>
            <li>
              <code>account</code> and <code>price</code>: what the bank and the price index said, or <code>null</code>.
            </li>
            <li>
              <code>checked</code>: which helpers really ran. A helper that was down is <code>false</code> and is never counted against the vendor.
            </li>
            <li>
              <code>shareUrl</code>: a page showing the verdict. The chat itself is not stored or shown.
            </li>
          </ul>
        </section>

        <section>
          <h2>Errors</h2>
          <p>Every error has the same shape, and every response (success or error) carries an <code>X-Request-Id</code> header. Quote the id if you contact us.</p>
          <Code label="Error example">{ERROR_EXAMPLE}</Code>
          <div className="blog-body">
            <table className="blog-table">
              <thead>
                <tr>
                  <th>Status</th>
                  <th>Code</th>
                  <th>Meaning</th>
                </tr>
              </thead>
              <tbody>
                <tr><td>400</td><td><code>invalid_json</code></td><td>The body is not valid JSON.</td></tr>
                <tr><td>413</td><td><code>payload_too_large</code></td><td>The body is over {MAX_BODY_BYTES.toLocaleString("en-NG")} bytes.</td></tr>
                <tr><td>415</td><td><code>unsupported_media_type</code></td><td>Content-Type is not application/json.</td></tr>
                <tr><td>422</td><td><code>invalid_request</code></td><td>A field is missing or invalid. <code>error.issues</code> lists each one.</td></tr>
                <tr><td>429</td><td><code>rate_limited</code></td><td>Too many checks. Wait <code>Retry-After</code> seconds.</td></tr>
                <tr><td>500</td><td><code>internal_error</code></td><td>A bug on our side. We are alerted.</td></tr>
                <tr><td>503</td><td><code>service_unavailable</code></td><td>The check cannot run right now. Try again in a minute.</td></tr>
              </tbody>
            </table>
          </div>
        </section>

        <section>
          <h2>Rate limits</h2>
          <p>
            Each network address may make 20 checks every 10 minutes and 100 a day, because a check can use AI and a bank lookup. Responses carry <code>RateLimit-Limit</code>,{" "}
            <code>RateLimit-Remaining</code> and <code>RateLimit-Reset</code> (seconds). A limited call returns <code>429</code> with <code>Retry-After</code>.
          </p>
          <p>
            There are no API keys today, and none are needed. When keys are added, a caller would send <code>Authorization: Bearer &lt;key&gt;</code>. The server would look the key
            up, count requests against the key instead of the address, and give each key its own limit. Calls without a key would keep the address limits above, so nothing
            you build today would break.
          </p>
        </section>

        <section>
          <h2>Calling from a website (CORS)</h2>
          <p>
            The API sends no cookies, so it allows calls from any website: <code>Access-Control-Allow-Origin: *</code>. Browsers first send an <code>OPTIONS</code> preflight,
            which is answered with <code>204</code> and the allowed methods and headers.
          </p>
          <Code label="Preflight example">{PREFLIGHT_EXAMPLE}</Code>
        </section>

        <section>
          <h2>OpenAPI</h2>
          <p>
            The machine-readable description (OpenAPI 3.1) is at <a href="/api/v1/openapi.json">/api/v1/openapi.json</a>. Import it into Postman, Insomnia or a code generator.
          </p>
        </section>
      </article>
    </SiteShell>
  );
}
