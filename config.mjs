// Every tunable number lives here. Edit and push; the next daily run picks it up.

export const LOCATIONS = {
  boulder: { label: "Boulder, CO", lat: 40.015, lon: -105.2705 },
  loveland: { label: "Loveland, CO", lat: 40.3978, lon: -105.075 },
};

export default {
  timezone: "America/Denver",
  LAUNCH_DATE: "2026-11-25",

  // Where you are. Change to "loveland" over break, "boulder" when back.
  location: "boulder",

  // Day type from Google Calendar hours booked between these local hours.
  dayWindow: { startHour: 8, endHour: 22 },
  dayTypes: { freeUnderHours: 2, busyFromHours: 5 }, // free < 2, normal 2-5, busy >= 5

  // Minutes of video per day.
  budget: { free: 75, normal: 30, busy: 20 },

  // Taper: nothing changes before TAPER_START. After it, every `everyDays` days the budget
  // drops by `stepMinutes`, never below `floor`.
  TAPER_START: "2027-01-03",
  taper: {
    free: { stepMinutes: 5, everyDays: 7, floor: 30 },
    normal: { stepMinutes: 5, everyDays: 14, floor: 20 },
    busy: { stepMinutes: 5, everyDays: 14, floor: 15 },
  },

  // Weather thresholds for nudge tags.
  weather: {
    goodMinF: 45, // daily high at or above this...
    goodMaxPrecipChance: 30, // ...and precipitation chance at or below this
    clearNightMaxCloud: 30, // avg cloud % from 8pm to midnight
  },

  youtube: {
    dailyUnitCap: 500, // hard stop; a normal day uses about 110 of the 10,000 quota
    minSeconds: 181, // Shorts run up to 3:00
  },

  feed: {
    picksPerDay: 12,
    maxPerChannel: 2, // per day
    newDays: 30, // "new uploads" window; anything older is back catalog
  },

  nudges: { noRepeatDays: 30 },
};
