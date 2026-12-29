// Item 1: guests cap + hidden guests field, on the real getBookingResponsesSchema.ts (imports stubbed).
// REPO=<chain clone with the diff applied, uncommitted> node check-1-guests.cjs [before]
const load = require("./load.cjs");
const P = "packages/features/bookings/lib/getBookingResponsesSchema.ts";
const zu = `import z from "zod";
export const emailSchemaRefinement = (v) => !!v && /^(?!\\.)(?!.*\\.\\.)([A-Z0-9_+-.']*)[A-Z0-9_+'-]@([A-Z0-9][A-Z0-9-]*\\.)+[A-Z]{2,}$/i.test(v);
export const bookingResponses = z.object({ email: z.string(), name: z.any(), guests: z.array(z.string()).optional(),
  notes: z.string().optional(), location: z.object({ optionValue: z.string(), value: z.string() }).optional() }).nullable();`;
const stubs = {
  "@calcom/features/form-builder/schema": "export const fieldTypesSchemaMap = {};",
  "@calcom/lib/dbReadResponseSchema": `import z from "zod"; export const dbReadResponseSchema = z.any();`,
  "@calcom/lib/logger": "export default { getSubLogger: () => ({ error() {} }) };",
  "@calcom/prisma/zod-utils": zu,
};
const before = process.argv[2] === "before";
const fields = (hidden) => [
  { name: "name", type: "text", required: true }, { name: "email", type: "email", required: true },
  { name: "guests", type: "multiemail", required: false, hidden },
];
const guests = (n) => Array.from({ length: n }, (_, i) => `v${i}@victim.test`);
(async () => {
  const getSchema = (await load(P, stubs, before)).default;
  const run = async (hidden, n) => {
    const r = await getSchema({ bookingFields: fields(hidden), view: "ALL_VIEWS" })
      .safeParseAsync({ name: "Mallory", email: "m@evil.test", guests: guests(n) });
    return r.success ? `ok, ${r.data.guests.length} guests` : `rejected: ${r.error.issues[0].message}`;
  };
  const res = { "visible, 3 guests": await run(false, 3), "visible, 10 guests": await run(false, 10),
    "visible, 500 guests": await run(false, 500), "hidden, 3 guests": await run(true, 3) };
  console.log(before ? "BEFORE" : "AFTER", res);
  if (!before) {
    const a = (c, msg) => { if (!c) { console.error("FAIL", msg); process.exit(1); } };
    a(res["visible, 3 guests"] === "ok, 3 guests", "3 guests still allowed");
    a(res["visible, 10 guests"] === "ok, 10 guests", "10 guests still allowed");
    a(res["visible, 500 guests"].startsWith("rejected"), "500 guests rejected");
    a(res["hidden, 3 guests"] === "ok, 0 guests", "hidden field drops guests");
    console.log("PASS");
  }
})();
