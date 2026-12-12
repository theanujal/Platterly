/**
 * Chunk 17.3 — what a person is allowed to read when something goes wrong.
 *
 * Our own errors (a validation message, "That is more than the balance...") are written for people and are shown
 * as they are. Anything internal (a database error that names a table and a file path, a crash, a network failure)
 * is logged on the server and replaced by a plain sentence, so no internals leak to the browser.
 */
export type MessageParams = Record<string, string | number>;
/** Turns a message key into the person's language (next-intl's `t`); English stays the fallback when it can't. */
export type Translate = (key: string, params?: MessageParams) => string;

/** An error written for people that can also name its catalog key, so `userMessage` can word it in the person's language. */
export class KeyedError extends Error {
  /** Languages plan, Part B: an optional catalog key (and its values) for this message; `message` stays the English text. */
  readonly key?: string;
  readonly params?: MessageParams;

  constructor(message?: string, options: { key?: string; params?: MessageParams } = {}) {
    super(message);
    this.key = options.key;
    this.params = options.params;
  }
}

export class ValidationError extends KeyedError {
  constructor(message: string, options: { key?: string; params?: MessageParams } = {}) {
    super(message, options);
    this.name = "ValidationError";
  }
}

const INTERNAL_MARKERS = [/PrismaClient/i, /Invalid `prisma\./, /\bprisma\.\w+\.\w+\(/, /node_modules/, /\/src\//, /\\src\\/, /ECONNREFUSED|ETIMEDOUT|ENOTFOUND/, /\bat \S+ \(.*:\d+:\d+\)/, /\.(ts|tsx|js|mjs):\d+/];

export function isInternalError(error: unknown): boolean {
  if (!(error instanceof Error)) return true;
  if (error.name.startsWith("PrismaClient")) return true;
  return INTERNAL_MARKERS.some((marker) => marker.test(error.message));
}

/** The message to show a person for a failed action. */
export function userMessage(error: unknown, fallback = "Something went wrong. Please try again.", translate?: Translate): string {
  if (isInternalError(error)) {
    console.error("[action error]", error);
    return fallback;
  }
  if (translate && error instanceof KeyedError && error.key) {
    try {
      const translated = translate(error.key, error.params);
      if (translated && translated !== error.key) return translated;
    } catch {
      // no translation for this key: the English message below
    }
  }
  const message = (error as Error).message?.trim();
  return message ? message : fallback;
}
