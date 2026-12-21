// Room codes (ROADMAP 3.4): `ZIP-` plus 4 Crockford base32 characters. Same alphabet and format as Server/src/codes.ts.
const CODE_BODY = /^[0-9A-HJKMNP-TV-Z]{4}$/;

export const isCode = (v: string) => v.startsWith("ZIP-") && CODE_BODY.test(v.slice(4));

// Turns what a person types into `ZIP-XXXX` (any case, optional prefix, spaces and dashes ignored, O as 0, I and L as 1); anything that isn't a code is returned as is.
export const normalizeCode = (input: string) => {
  const body = input
    .toUpperCase()
    .replace(/[\s-]/g, "")
    .replace(/^ZIP(?=.{4}$)/, "")
    .replace(/O/g, "0")
    .replace(/[IL]/g, "1");
  return CODE_BODY.test(body) ? `ZIP-${body}` : input;
};
