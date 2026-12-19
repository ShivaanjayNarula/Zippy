import type { BrowserContext } from "@playwright/test";

/** Chrome ("Refused to ...") and Firefox ("Content-Security-Policy: ...") console wording for a blocked load. */
export const cspViolation = (text: string) => /Refused to|Content-Security-Policy/i.test(text);

/** Turns every document-level `securitypolicyviolation` into a page error, so tests that assert no page errors catch it. */
export async function installCspGuard(context: BrowserContext) {
  await context.addInitScript(() => {
    document.addEventListener("securitypolicyviolation", (e) => {
      setTimeout(() => {
        throw new Error(`CSP violation: ${e.violatedDirective} ${e.blockedURI}`);
      });
    });
  });
}
