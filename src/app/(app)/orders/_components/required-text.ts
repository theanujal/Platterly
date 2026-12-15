/** `orderMissingFields`' and `quotationMissingField`'s English field names (src/modules/{orders,quotations}/required-fields.ts) and their keys under `orders.form.fields`. */
const REQUIRED_FIELD_KEY: Record<string, string> = { "Event Type": "eventType", "Event Date": "eventDate", "Venue / Building Name": "venue", "Venue Location": "venueLocation", Adults: "adults" };

type Translate = (key: string, values?: Record<string, string | number>) => string;

/** The catalog key and values of `orderMissingMessage(field)`, the field's name already in the person's language (for a server `ValidationError`). */
export function requiredFieldKey(field: string, t: Translate): { key: string; params?: Record<string, string> } {
  if (field === "Adults") return { key: "orders.errors.adultsRequired" };
  const key = REQUIRED_FIELD_KEY[field];
  return { key: "orders.errors.missingField", params: { field: key ? t(`orders.form.fields.${key}`) : field } };
}

/** `orderMissingMessage`, in the person's language: `t` is a translator over the whole catalog (server `getTranslations()` or client `useTranslations()`). */
export function requiredFieldMessage(field: string, t: Translate): string {
  const { key, params } = requiredFieldKey(field, t);
  return t(key, params);
}
