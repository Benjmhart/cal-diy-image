// Copy to <src>/packages/features/bookings/lib/handleNewBooking/test/ and run it with vitest from <src> (TZ=UTC).
// A host without a writable calendar: reschedule, then cancel, through the real booking code. Every mail keeps the
// booking's UID with a rising SEQUENCE, the host's copy has one organizer throughout, and the title is not repeated.
import prismaMock from "@calcom/testing/lib/__mocks__/prisma";

import {
  BookingLocations,
  createBookingScenario,
  getBooker,
  getDate,
  getMockBookingAttendee,
  getOrganizer,
  getScenarioData,
  mockSuccessfulVideoMeetingCreation,
  TestData,
} from "@calcom/testing/lib/bookingScenario/bookingScenario";
import { getMockRequestDataForBooking } from "@calcom/testing/lib/bookingScenario/getMockRequestDataForBooking";
import { setupAndTeardown } from "@calcom/testing/lib/bookingScenario/setupAndTeardown";

import { describe, expect } from "vitest";

import { resetTestEmails } from "@calcom/lib/testEmails";
import { BookingStatus } from "@calcom/prisma/enums";
import { test } from "@calcom/testing/lib/fixtures/fixtures";

import { getNewBookingHandler } from "./getNewBookingHandler";

describe("invite mails without a writable calendar", () => {
  setupAndTeardown();

  test("reschedule and cancel", async ({ emails }) => {
    process.env.EMAIL_FROM = "cal@example.com";
    const booker = getBooker({ email: "booker@example.com", name: "Booker" });
    const organizer = getOrganizer({
      name: "Organizer",
      email: "organizer@example.com",
      id: 101,
      schedules: [TestData.schedules.IstWorkHours],
      credentials: [],
      selectedCalendars: [],
    });
    const { dateString } = getDate({ dateIncrement: 1 });
    const uid = "n5Wv3eHgconAED2j4gcVhP";
    const iCalUID = `${uid}@Cal.diy`;
    await createBookingScenario(
      getScenarioData({
        eventTypes: [{ id: 1, slotInterval: 15, length: 15, users: [{ id: 101 }] }],
        bookings: [
          {
            uid,
            iCalUID,
            eventTypeId: 1,
            userId: 101,
            status: BookingStatus.ACCEPTED,
            startTime: `${dateString}T05:00:00.000Z`,
            endTime: `${dateString}T05:15:00.000Z`,
            attendees: [
              getMockBookingAttendee({
                id: 1,
                name: booker.name,
                email: booker.email,
                locale: "en",
                timeZone: "Asia/Kolkata",
              }),
            ],
            references: [
              {
                type: "daily_video",
                uid: "MOCK_ID",
                meetingId: "MOCK_ID",
                meetingPassword: "MOCK_PASS",
                meetingUrl: "http://mock-dailyvideo.example.com",
                credentialId: null,
              },
            ],
          },
        ],
        organizer,
        apps: [TestData.apps["daily-video"]],
      })
    );
    mockSuccessfulVideoMeetingCreation({ metadataLookupKey: "dailyvideo" });

    const copies = () => {
      const out = Object.fromEntries(
        emails.get().map(({ to, icalEvent }) => {
          const ics = (icalEvent?.content ?? "").replace(/\r\n[ \t]/g, "");
          const line = (name: string) => ics.match(new RegExp(`^${name}[;:](.*)$`, "m"))?.[1]?.trim();
          return [
            to.includes(organizer.email) ? "host" : "guest",
            {
              uid: line("UID"),
              sequence: Number(line("SEQUENCE") ?? 0),
              method: line("METHOD"),
              organizer: line("ORGANIZER")?.split("mailto:")[1],
              attendees: [...ics.matchAll(/^ATTENDEE.*mailto:(.*)$/gim)].map((m) => m[1].trim()),
              title: line("SUMMARY"),
            },
          ];
        })
      );
      resetTestEmails();
      return out;
    };

    const created = await getNewBookingHandler()({
      bookingData: getMockRequestDataForBooking({
        data: {
          eventTypeId: 1,
          rescheduleUid: uid,
          start: `${dateString}T04:00:00.000Z`,
          end: `${dateString}T04:15:00.000Z`,
          responses: {
            email: booker.email,
            name: booker.name,
            location: { optionValue: "", value: BookingLocations.CalVideo },
          },
        },
      }),
    });
    const rescheduled = copies();

    const booking = await prismaMock.booking.findUnique({ where: { uid: created.uid } });
    const handleCancelBooking = (await import("@calcom/features/bookings/lib/handleCancelBooking")).default;
    await handleCancelBooking({
      bookingData: { id: booking?.id, uid: created.uid, cancelledBy: organizer.email, cancellationReason: "x" },
    });
    const cancelled = copies();
    console.log(JSON.stringify({ rescheduled, cancelled }, null, 1));

    const title = rescheduled.host.title;
    const host = { uid: iCalUID, organizer: "cal@example.com", attendees: [organizer.email, booker.email], title };
    const guest = { uid: iCalUID, organizer: organizer.email, attendees: [booker.email], title };
    expect(rescheduled).toEqual({
      host: { ...host, method: "REQUEST", sequence: 1 },
      guest: { ...guest, method: "REQUEST", sequence: 1 },
    });
    expect(cancelled).toEqual({
      host: { ...host, method: "CANCEL", sequence: 2 },
      guest: { ...guest, method: "CANCEL", sequence: 2 },
    });
  }, 30000);
});
