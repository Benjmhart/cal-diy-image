// Item 4: what the real apps/web/pages/api/book/event.ts hands to createBooking (all imports stubbed).
// REPO=<chain clone with the diff applied> node check-4-event-body.cjs [before]
const load = require("./load.cjs");
const before = process.argv[2] === "before";
const stubs = {
  "@calcom/features/auth/lib/getServerSession": "export const getServerSession = async () => null;",
  "@calcom/features/bookings/di/RegularBookingService.container":
    "export const getRegularBookingService = () => ({ createBooking: async (a) => (globalThis.__seen = a.bookingData) });",
  "@calcom/features/bot-detection": "export class BotDetectionService { async checkBotDetection() {} }",
  "@calcom/features/eventtypes/repositories/eventTypeRepository": "export class EventTypeRepository {}",
  "@calcom/features/flags/features.repository": "export class FeaturesRepository {}",
  "@calcom/lib/checkRateLimitAndThrowError": "export const checkRateLimitAndThrowError = async () => {};",
  "@calcom/lib/getIP": "export default () => '1.2.3.4';",
  "@calcom/lib/server/checkCfTurnstileToken": "export const checkCfTurnstileToken = async () => {};",
  "@calcom/lib/server/defaultResponder": "export const defaultResponder = (h) => h;",
  "@calcom/lib/server/PiiHasher": "export const piiHasher = { hash: (s) => s };",
  "@calcom/lib/tracing": "export {};",
  "@calcom/prisma": "export const prisma = {};",
  "@calcom/prisma/enums": "export const CreationSource = { WEBAPP: 'WEBAPP' };",
};
(async () => {
  const handler = (await load("apps/web/pages/api/book/event.ts", stubs, before)).default;
  const body = { eventTypeId: 1, start: "2027-01-05T10:00:00Z", timeZone: "UTC", language: "en", rescheduledBy: "a@b.test",
    _isDryRun: true, responses: { name: "M", email: "m@evil.test" }, metadata: { videoCallUrl: "https://evil.test", ref: "x" },
    noEmail: true, appsStatus: [{ appName: "Google Calendar", type: "google_calendar", success: 0, failures: 1, errors: ["x"] }],
    luckyUsers: [1], allRecurringDates: [], isFirstRecurringSlot: false, numSlotsToCheckForAvailability: 0,
    currentRecurringIndex: 0, thirdPartyRecurringEventId: "t" };
  await handler({ body, headers: { host: "h" } });
  const seen = globalThis.__seen;
  console.log(before ? "BEFORE" : "AFTER", "keys passed:", Object.keys(seen).join(","), "metadata:", JSON.stringify(seen.metadata));
  if (!before) {
    const gone = ["noEmail", "appsStatus", "luckyUsers", "allRecurringDates", "isFirstRecurringSlot",
      "numSlotsToCheckForAvailability", "currentRecurringIndex", "thirdPartyRecurringEventId"].filter((k) => k in seen);
    const kept = ["eventTypeId", "start", "timeZone", "language", "rescheduledBy", "_isDryRun", "responses", "creationSource"].filter((k) => !(k in seen));
    if (gone.length || kept.length || seen.metadata.videoCallUrl || seen.metadata.ref !== "x") {
      console.error("FAIL", { gone, kept, metadata: seen.metadata }); process.exit(1);
    }
    console.log("PASS");
  }
})();
