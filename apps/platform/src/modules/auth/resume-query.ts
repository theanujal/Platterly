/**
 * The query to go back to authorize with, right after a successful sign-in. Authorize sends everyone who asks for `prompt=login`, `prompt=create` or
 * `max_age=0` to the sign-in page, however recently they signed in, so handing those back would loop forever (#155).
 */
export function resumeQuery(carry: string): string {
  const q = new URLSearchParams(carry);
  const prompts = (q.get("prompt") ?? "").split(" ").filter((p) => p && p !== "login" && p !== "create");
  if (prompts.length) q.set("prompt", prompts.join(" "));
  else q.delete("prompt");
  q.delete("max_age");
  return q.toString();
}
