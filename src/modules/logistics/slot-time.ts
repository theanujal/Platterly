// Client-safe. The Logistics card's times are picked on the event's own date (#138); the saved value keeps the
// `datetime-local` form ("YYYY-MM-DDTHH:mm") the save already takes, so the server side is unchanged.

/** The event's day plus a picked time, as the save takes it; "" when no time is picked. */
export const joinSlotTime = (slotDate: string, time: string): string => (time ? `${slotDate}T${time}` : "");

/** "HH:mm" of a saved value, or "". */
export const timeOfValue = (value: string): string => value.slice(11, 16);

/** "YYYY-MM-DD" of a saved value, or "". */
export const dateOfValue = (value: string): string => value.slice(0, 10);
