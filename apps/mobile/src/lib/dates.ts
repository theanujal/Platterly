/** Today in the kitchen's zone (GET /me timeZone), as the web form's date field gives it (YYYY-MM-DD); en-CA prints that order. */
export const today = (timeZone: string = "Asia/Kolkata") => new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());

/** "21 Dec 2026", as the web prints a calendar day (an event or meal date, stored as UTC midnight, so it never moves a day). */
export const calendarDay = (format: { dateTime: (date: Date, options: { day: "numeric"; month: "short"; year: "numeric"; timeZone: string }) => string }, iso: string) =>
  format.dateTime(new Date(iso), { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
