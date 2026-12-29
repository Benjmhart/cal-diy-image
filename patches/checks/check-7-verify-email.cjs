// Item 7: auth.sendVerifyEmailCode, on the real handler and schema (imports stubbed; the email regex in the zod-utils
// stub is copied from packages/prisma/zod-utils.ts:17-33). REPO=<chain clone with the diff applied> node check-7-verify-email.cjs [before]
const load = require("./load.cjs");
const before = process.argv[2] === "before";
const D = "packages/trpc/server/routers/viewer/auth/";
const stubs = {
  "@calcom/prisma/zod-utils": `import { z } from "zod"; export const emailSchema = z.string().max(254)
    .regex(/^(?!\\.)(?!.*\\.\\.)([A-Z0-9_+-.']*)[A-Z0-9_+'-]@([A-Z0-9][A-Z0-9-]*\\.)+[A-Z]{2,}$/i);`,
  "@calcom/features/auth/lib/getServerSession": "export const getServerSession = async ({ req }) => req.session;",
  "@calcom/features/auth/lib/verifyEmail": "export const sendEmailVerificationByCode = async (a) => { (globalThis.__sent ||= []).push(a.email); return true; };",
  "@calcom/features/eventtypes/di/EventTypeService.container": "export const getEventTypeService = () => ({ shouldHideBrandingForEventType: async () => false });",
  "@calcom/lib/checkRateLimitAndThrowError": "export const checkRateLimitAndThrowError = async () => {};",
  "@calcom/lib/getIP": "export default () => '1.2.3.4';",
  "@calcom/lib/server/PiiHasher": "export const piiHasher = { hash: (s) => s }; export const hashEmail = (s) => s;",
  "@calcom/prisma": `export const prisma = { eventType: { findUnique: async ({ where }) =>
    ({ 1: { requiresBookerEmailVerification: true }, 2: { requiresBookerEmailVerification: false } })[where.id] ?? null } };`,
  "../../publicViewer/checkIfUserEmailVerificationRequired.handler": "export const checkEmailVerificationRequired = async ({ email }) => email === 'ben@owner.test';",
  "@trpc/server": "export class TRPCError extends Error { constructor(o) { super(o.message); } }",
};
(async () => {
  const { sendVerifyEmailCodeHandler } = await load(D + "sendVerifyEmailCode.handler.ts", stubs, before);
  const { ZSendVerifyEmailCodeSchema } = await load(D + "sendVerifyEmailCode.schema.ts", stubs, before);
  const call = async (input, session) => {
    const p = ZSendVerifyEmailCodeSchema.safeParse({ language: "en", ...input });
    if (!p.success) return "rejected by schema";
    try { await sendVerifyEmailCodeHandler({ input: p.data, req: { session, headers: {} } }); return "sent"; }
    catch (e) { return `refused: ${e.message}`; }
  };
  const res = {
    "anon, no eventTypeId, victim": await call({ email: "victim@x.test", username: "Hi" }),
    "anon, event type without verification": await call({ email: "victim@x.test", eventTypeId: 2 }),
    "anon, event type with verification": await call({ email: "booker@x.test", eventTypeId: 1 }),
    "anon, email that must be verified": await call({ email: "ben@owner.test", eventTypeId: 2 }),
    "signed in, no eventTypeId (AddVerifiedEmail)": await call({ email: "alias@x.test" }, { user: { id: 1 } }),
    "anon, list in email": await call({ email: "v1@a.test>, v2@b.test, <v3@c.test", eventTypeId: 1 }),
  };
  console.log(before ? "BEFORE" : "AFTER", res);
  if (!before) {
    const want = { "anon, no eventTypeId, victim": "refused", "anon, event type without verification": "refused",
      "anon, event type with verification": "sent", "anon, email that must be verified": "sent",
      "signed in, no eventTypeId (AddVerifiedEmail)": "sent", "anon, list in email": "rejected by schema" };
    const bad = Object.entries(want).filter(([k, v]) => !res[k].startsWith(v));
    if (bad.length) { console.error("FAIL", bad); process.exit(1); }
    console.log("PASS");
  }
})();
