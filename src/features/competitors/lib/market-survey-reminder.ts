/**
 * Weekly Market Survey reminder for PS. The week runs Monday to Sunday in Manila time.
 * From Friday 9:00 AM, a PS who has logged no observation since Monday gets one notice
 * for that week. Pure: no server imports.
 */

const MANILA_OFFSET_MS = 8 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

export const MARKET_SURVEY_REMINDER_TYPE = "market_survey.missing";
export const MARKET_SURVEY_REMINDER_ROLE = "ps";
export const MARKET_SURVEY_HREF = "/competitors";

/** Days since Monday (Monday 0 … Sunday 6) when the reminder starts, and the time. */
const REMINDER_DAY_INDEX = 4; // Friday
const REMINDER_MINUTES = 9 * 60;

function manilaParts(now: Date) {
  const shifted = new Date(now.getTime() + MANILA_OFFSET_MS);
  const dayIndex = (shifted.getUTCDay() + 6) % 7;
  const minutes = shifted.getUTCHours() * 60 + shifted.getUTCMinutes();
  return { shifted, dayIndex, minutes };
}

/** Monday 00:00 in Manila of the week `now` is in, as an instant. */
export function manilaWeekStart(now: Date): Date {
  const { shifted, dayIndex } = manilaParts(now);
  const mondayMidnightShifted = Date.UTC(
    shifted.getUTCFullYear(),
    shifted.getUTCMonth(),
    shifted.getUTCDate() - dayIndex,
  );
  return new Date(mondayMidnightShifted - MANILA_OFFSET_MS);
}

/** Manila date of the week's Monday, such as 2026-12-21. */
export function manilaWeekKey(now: Date): string {
  return new Date(manilaWeekStart(now).getTime() + MANILA_OFFSET_MS).toISOString().slice(0, 10);
}

/** True from Friday 9:00 AM to the end of Sunday, Manila time. */
export function marketSurveyReminderDue(now: Date): boolean {
  const { dayIndex, minutes } = manilaParts(now);
  if (dayIndex > REMINDER_DAY_INDEX) return true;
  return dayIndex === REMINDER_DAY_INDEX && minutes >= REMINDER_MINUTES;
}

/** When this week's notice stops showing: the next Monday 00:00 in Manila. */
export function manilaWeekEnd(now: Date): Date {
  return new Date(manilaWeekStart(now).getTime() + 7 * DAY_MS);
}

export function marketSurveyReminderText(weekKey: string) {
  return {
    title: "No Market Survey logged this week",
    body: `You have not logged a Market Survey observation this week (week of ${weekKey}). Please add one before Sunday ends.`,
  };
}
