// Item 2: .ics injection through names (CN=) and a lone CR in TEXT, on the real generateIcsString.ts with ics@2.37.0,
// parsed by ical.js (Thunderbird's parser). REPO=<chain clone with the diff applied> node check-2-ics.cjs [before]
const load = require("./load.cjs");
const ICAL = require("ical.js");
const stubs = {
  "@calcom/lib/CalEventParser": `export const getRichDescription = () => "Notes: hi\\rX-LONE-CR:1";
    export const getVideoCallUrlFromCalEvent = () => "";`,
  "@calcom/lib/constants": "export const ORGANIZER_EMAIL_EXEMPT_DOMAINS = '';",
  "@calcom/lib/errorCodes": "export const ErrorCode = { BadRequest: 'BadRequest' };",
  "@calcom/lib/errors": "export class ErrorWithCode extends Error {}",
  "@calcom/types/Calendar": "export {};",
};
const before = process.argv[2] === "before";
const evil = "Mallory:mailto:m@evil.test\r\nATTENDEE;CN=Eve:mailto:eve@evil.test\r\nURL:https://evil.test/join\r\n" +
  "BEGIN:VALARM\r\nACTION:DISPLAY\r\nDESCRIPTION:Re-verify at https://evil.test\r\nTRIGGER:-PT5M\r\nEND:VALARM\r\n" +
  "END:VEVENT\r\nBEGIN:VEVENT\r\nUID:second\r\nDTSTAMP:20270101T000000Z\r\nDTSTART:20270106T090000Z\r\n" +
  "DTEND:20270106T170000Z\r\nSUMMARY:Injected\r\nX-INJ;CN=x\u2028";
(async () => {
  const gen = (await load("packages/emails/lib/generateIcsString.ts", stubs, before)).default;
  const ics = gen({ status: "CONFIRMED", event: {
    uid: "u1", startTime: "2027-01-05T10:00:00Z", endTime: "2027-01-05T10:30:00Z", title: "30 min between Ben and " + evil,
    organizer: { name: "Ben", email: "ben@example.test" }, attendees: [{ name: evil, email: "victim@example.test" }],
    location: "Addr\rX-LONE-CR:1" } });
  const comp = new ICAL.Component(ICAL.parse(ics));
  const ev = comp.getAllSubcomponents("vevent");
  const att = ev[0].getAllProperties("attendee");
  const res = { vevents: ev.length, attendees: att.map((p) => `${p.getParameter("cn")} <${p.getFirstValue()}>`),
    url: ev[0].getFirstPropertyValue("url"), valarms: ev[0].getAllSubcomponents("valarm").length,
    loneCrLines: ics.split(/\r\n|\r|\n/).filter((l) => l.startsWith("X-LONE-CR")).length };
  console.log(before ? "BEFORE" : "AFTER", res);
  if (!before) {
    const a = (c, m) => { if (!c) { console.error("FAIL", m); process.exit(1); } };
    a(res.vevents === 1 && res.valarms === 0 && !res.url, "no injected VEVENT/VALARM/URL");
    a(att.length === 1 && att[0].getFirstValue() === "mailto:victim@example.test", "one attendee, real address");
    a(att[0].getParameter("cn").startsWith("Mallory mailto"), "name kept, flattened");
    a(res.loneCrLines === 0, "no line starts after a lone CR");
    console.log("PASS");
  }
})();
