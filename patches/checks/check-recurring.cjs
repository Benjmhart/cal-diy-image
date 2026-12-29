// G: what the real /api/book/recurring-event route and RecurringBookingService hand to RegularBookingService.createBooking
// (all imports stubbed, harness ./load.cjs). REPO=<chain clone, diff applied uncommitted> node check-recurring.cjs [before]
const load = require("./load.cjs");
const before = process.argv[2] === "before";
const eventTypes = { 1: { recurringEvent: { freq: 2, count: 4, interval: 1 } }, 2: { recurringEvent: null } };
const routeStubs = {
  "@calcom/features/auth/lib/getServerSession": "export const getServerSession = async () => null;",
  "@calcom/features/bookings/di/RecurringBookingService.container":
    "export const getRecurringBookingService = () => ({ createBooking: async (a) => (globalThis.__seen = a.bookingData) });",
  "@calcom/lib/checkRateLimitAndThrowError": "export const checkRateLimitAndThrowError = async () => {};",
  "@calcom/lib/getIP": "export default () => '1.2.3.4';",
  "@calcom/lib/server/checkCfTurnstileToken": "export const checkCfTurnstileToken = async () => {};",
  "@calcom/lib/server/defaultResponder": "export const defaultResponder = (h) => h;",
  "@calcom/lib/server/PiiHasher": "export const piiHasher = { hash: (s) => s };",
  "@calcom/lib/http-error": "export class HttpError extends Error { constructor(o) { super(o.message); this.statusCode = o.statusCode; } }",
  "@calcom/prisma": `export const prisma = { eventType: { findUnique: async ({ where }) => (${JSON.stringify(eventTypes)})[where.id] ?? null } };`,
};
const svcStubs = { "@calcom/prisma/enums": "export const SchedulingType = { ROUND_ROBIN: 'ROUND_ROBIN', COLLECTIVE: 'COLLECTIVE' };" };
const slot = (i, extra) => ({ eventTypeId: 1, start: new Date(Date.UTC(2027, 0, 5 + 7 * i, 10)).toISOString(), timeZone: "UTC",
  language: "en", recurringEventId: "r", recurringCount: 9999, responses: { name: "M", email: "m@evil.test" },
  metadata: { videoCallUrl: "https://evil.test", ref: "x" }, noEmail: true, appsStatus: [{ appName: "x" }],
  isFirstRecurringSlot: true, numSlotsToCheckForAvailability: 0, ...extra });
// Mirrors RegularBookingService.ts:879-934 (ae027bb): which starts ensureAvailableUsers sees for one createBooking call.
const checked = (d) => [
  ...(d.allRecurringDates && d.isFirstRecurringSlot && d.numSlotsToCheckForAvailability
    ? d.allRecurringDates.slice(0, d.numSlotsToCheckForAvailability).map((x) => x.start) : []),
  ...(!d.allRecurringDates || d.isFirstRecurringSlot ? [d.start] : []),
];
(async () => {
  const route = (await load("apps/web/pages/api/book/recurring-event.ts", routeStubs, before)).default;
  const { handleNewRecurringBooking } = await load("packages/features/bookings/lib/service/RecurringBookingService.ts", svcStubs, before);
  const post = async (body) => { globalThis.__seen = undefined;
    try { await route({ body, headers: {} }); return globalThis.__seen; } catch (e) { return `refused ${e.statusCode} ${e.message}`; } };
  const many = Array.from({ length: 500 }, (_, i) => slot(i, { eventTypeId: 2 }));
  const r = {
    nonRecurring500: await post(many),
    over: await post(Array.from({ length: 5 }, (_, i) => slot(i))),
    mixed: await post([slot(0), slot(1, { eventTypeId: 2 })]),
    notArray: await post(slot(0)),
    ok: await post(Array.from({ length: 4 }, (_, i) => slot(i))),
  };
  const show = (v) => (typeof v === "string" ? v : !Array.isArray(v) ? "passed to the service (not an array)" : `${v.length} bookings, recurringCount ${v[0].recurringCount}, metadata ${JSON.stringify(v[0].metadata)}`);
  for (const [k, v] of Object.entries(r)) console.log(before ? "BEFORE" : "AFTER", k.padEnd(15), show(v));
  // Service: what each per-slot createBooking gets, and which slots get an availability check.
  const calls = [];
  const svcInput = (r.ok && typeof r.ok !== "string" ? r.ok : Array.from({ length: 4 }, (_, i) => slot(i)));
  await handleNewRecurringBooking.call({}, { input: { bookingData: svcInput }, creationSource: "WEBAPP",
    deps: { regularBookingService: { createBooking: async (a) => (calls.push(a.bookingData), {}) } } });
  const checkedStarts = calls.flatMap(checked);
  console.log(before ? "BEFORE" : "AFTER", "service".padEnd(15), `noEmail ${calls.map((c) => c.noEmail)}, appsStatus ${calls.map((c) => c.appsStatus)},`,
    `slots availability-checked ${new Set(checkedStarts).size}/${calls.length}`);
  if (!before) {
    const fail = [];
    for (const k of ["nonRecurring500", "over", "mixed", "notArray"]) if (!String(r[k]).startsWith("refused 400")) fail.push(k);
    if (typeof r.ok === "string" || r.ok.length !== 4 || r.ok.some((b) => b.recurringCount !== 4 || b.metadata.videoCallUrl || b.metadata.ref !== "x"))
      fail.push("ok");
    if (calls.map((c) => c.noEmail).join() !== "false,true,true,true" || calls.some((c) => c.appsStatus !== undefined)) fail.push("svc fields");
    if (new Set(checkedStarts).size !== 4) fail.push("availability");
    if (fail.length) { console.error("FAIL", fail); process.exit(1); }
    console.log("PASS");
  }
})();
