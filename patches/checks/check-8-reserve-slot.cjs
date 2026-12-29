// Item 8: slots.reserveSlot span/past checks, on the real reserveSlot.handler.ts (imports stubbed, real dayjs+utc).
// REPO=<chain clone with the diff applied> node check-8-reserve-slot.cjs [before]
const load = require("./load.cjs");
const before = process.argv[2] === "before";
const stubs = {
  "@calcom/dayjs": `import dayjs from "dayjs"; import utc from "dayjs/plugin/utc"; dayjs.extend(utc); export default dayjs;`,
  "@calcom/features/selectedSlots/repositories/PrismaSelectedSlotRepository":
    "export class PrismaSelectedSlotRepository { async findReservedByOthers() { return null; } }",
  "@calcom/lib/constants": "export const WEBAPP_URL = 'http://localhost'; export const MINUTES_TO_BOOK = '5';",
  cookie: "export const serialize = () => '';",
  "@calcom/prisma/enums": "export const BookingStatus = { ACCEPTED: 'ACCEPTED' };",
  "@trpc/server": "export class TRPCError extends Error { constructor(o) { super(o.message); } }",
};
const prisma = {
  eventType: { findUnique: async () => ({ users: [{ id: 1 }], seatsPerTimeSlot: null, length: 30, metadata: { multipleDuration: [30, 60] } }) },
  selectedSlots: { upsert: async (a) => { (globalThis.__reserved ||= []).push(a.create); } },
};
(async () => {
  const { reserveSlotHandler } = await load("packages/trpc/server/routers/viewer/slots/reserveSlot.handler.ts", stubs, before);
  const inMin = (m) => new Date(Date.now() + m * 60000).toISOString();
  const call = async (s, e) => {
    try { await reserveSlotHandler({ ctx: { prisma, req: { cookies: {} }, res: { setHeader() {} } },
      input: { eventTypeId: 1, slotUtcStartDate: s, slotUtcEndDate: e } }); return "reserved"; }
    catch (err) { return `refused: ${err.message}`; } };
  const res = {
    "30 min tomorrow": await call(inMin(1440), inMin(1470)),
    "60 min option": await call(inMin(1440), inMin(1500)),
    "ten years": await call("2026-01-01T00:00:00Z", "2036-01-01T00:00:00Z"),
    "past slot": await call(inMin(-60), inMin(-30)),
    "end before start": await call(inMin(1470), inMin(1440)),
    "61 min": await call(inMin(1440), inMin(1501)),
    "garbage": await call("x", "y"),
  };
  console.log(before ? "BEFORE" : "AFTER", res);
  if (!before) {
    const ok = ["30 min tomorrow", "60 min option"];
    const bad = Object.entries(res).filter(([k, v]) => ok.includes(k) ? v !== "reserved" : !v.startsWith("refused"));
    if (bad.length) { console.error("FAIL", bad); process.exit(1); }
    console.log("PASS");
  }
})();
