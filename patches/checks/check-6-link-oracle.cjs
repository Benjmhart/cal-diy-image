// Item 6: /api/link padding oracle, on the real apps/web/app/api/link/route.ts and packages/lib/crypto.ts. The app-dir
// responder is stubbed to what the audit read in defaultResponderForAppDir + getServerErrorFromUnknown: error message
// echoed ("bad decrypt"), generic text for a SyntaxError, 400 for a ZodError. Runs the CBC padding-oracle byte recovery.
// REPO=<chain clone with the diff applied> node check-6-link-oracle.cjs [before]
const load = require("./load.cjs");
const crypto = require("crypto"), path = require("path");
const before = process.argv[2] === "before";
const KEY = crypto.randomBytes(16).toString("hex");
process.env.CALENDSO_ENCRYPTION_KEY = KEY;
const stubs = {
  "@calcom/lib/constants": "export const WEBAPP_URL = 'http://localhost';",
  "@calcom/lib/crypto": `export * from ${JSON.stringify(path.join(process.env.REPO, "packages/lib/crypto.ts"))};`,
  "@calcom/lib/tracing/factory": "export const distributedTracing = { createTrace: () => ({}) };",
  "@calcom/prisma": "export default { booking: { findUniqueOrThrow: async () => { throw new Error('No Booking found'); } } };",
  "@calcom/trpc/server/routers/viewer/bookings/confirm.handler": "export const confirmHandler = async () => {};",
  "@trpc/server": "export class TRPCError extends Error {}",
  "app/api/defaultResponderForAppDir": `export const defaultResponderForAppDir = (h) => async (req) => {
    try { return await h(req); } catch (e) {
      if (e && e.name === "ZodError") return { status: 400, body: "zod" };
      return { status: 500, body: e instanceof SyntaxError ? "Unexpected error, please reach out for our customer support." : e.message };
    } };`,
  "next/server": `export const NextResponse = { json: (b, i) => ({ status: (i && i.status) || 200, body: JSON.stringify(b) }),
    redirect: (u) => ({ status: 307, body: String(u) }) };`,
};
(async () => {
  const { GET } = await load("apps/web/app/api/link/route.ts", stubs, before);
  const { symmetricEncrypt } = await load("packages/lib/crypto.ts", {}, before);
  let queries = 0;
  const observe = async (token) => { queries++;
    const r = await GET({ nextUrl: { searchParams: new URLSearchParams({ action: "accept", token }) } });
    return `${r.status} ${r.body}`; };
  // two bad tokens: one with bad padding, one that decrypts (good padding) to non-JSON
  const badPad = crypto.randomBytes(16).toString("hex") + ":" + crypto.randomBytes(16).toString("hex");
  const goodPadNotJson = symmetricEncrypt("not json", KEY);
  const goodPadBadSchema = symmetricEncrypt('{"x":1}', KEY);
  const res = { badPad: await observe(badPad), goodPadNotJson: await observe(goodPadNotJson), goodPadBadSchema: await observe(goodPadBadSchema),
    validToken: await observe(symmetricEncrypt(JSON.stringify({ bookingUid: "b1", userId: 1 }), KEY)) };
  // padding-oracle recovery of the last intermediate byte of one block (256 guesses), as in A-unauth-surface's repro
  const block = crypto.randomBytes(16), iv = Buffer.alloc(16), badAnswer = res.badPad;
  let hits = 0;
  for (let g = 0; g < 256; g++) { iv[15] = g; if ((await observe(iv.toString("hex") + ":" + block.toString("hex"))) !== badAnswer) hits++; }
  res.guessesThatLookDifferent = hits;
  console.log(before ? "BEFORE" : "AFTER", res);
  if (!before) {
    const a = (c, m) => { if (!c) { console.error("FAIL", m); process.exit(1); } };
    a(res.badPad === res.goodPadNotJson && res.badPad === res.goodPadBadSchema, "one answer for every bad token");
    a(res.validToken === "500 No Booking found", "a valid token still reaches the booking lookup");
    a(hits === 0, "no guess distinguishable: no oracle");
    console.log("PASS");
  }
})();
