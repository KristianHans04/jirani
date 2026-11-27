export const DEFAULT_TIME_ZONE = "Africa/Nairobi";
const minuteMs = 60_000;

export function nextLocalCheckIn(
  time: string,
  from = new Date(),
  timeZone = DEFAULT_TIME_ZONE,
) {
  const requestedTime = /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time)
    ? time
    : "19:00";
  const formatter = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
  const nextMinute =
    Math.floor(from.getTime() / minuteMs) * minuteMs + minuteMs;
  // Traverse actual minutes so a skipped clock time advances to the next available day.
  for (let minutes = 0; minutes < 49 * 60; minutes++) {
    const candidate = new Date(nextMinute + minutes * minuteMs);
    if (formatter.format(candidate) === requestedTime) return candidate;
  }
  throw new RangeError("Could not locate the next check-in.");
}
