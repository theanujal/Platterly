import { describe, it, expect, vi } from "vitest";
import { userMessage, ValidationError } from "@/lib/errors";

describe("userMessage", () => {
  it("shows our own readable messages", () => {
    expect(userMessage(new ValidationError("Enter a name."))).toBe("Enter a name.");
    expect(userMessage(new Error("That is more than the balance of ₹400."))).toBe("That is more than the balance of ₹400.");
  });

  it("hides database and code internals, and logs them instead", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const prismaLike = new Error("\nInvalid `prisma.expense.create()` invocation in\n/Users/x/app/src/modules/expenses/expense.ts:39:36\n\n  Unique constraint failed");
    expect(userMessage(prismaLike, "Could not save.")).toBe("Could not save.");
    const named = Object.assign(new Error("boom"), { name: "PrismaClientKnownRequestError" });
    expect(userMessage(named)).toBe("Something went wrong. Please try again.");
    expect(userMessage(new Error("connect ECONNREFUSED 127.0.0.1:5432"))).toBe("Something went wrong. Please try again.");
    expect(userMessage("a string thrown")).toBe("Something went wrong. Please try again.");
    expect(spy).toHaveBeenCalled();
    spy.mockRestore();
  });
});

describe("translated error messages", () => {
  const tooLong = () => new ValidationError("Too long", { key: "errors.tooLong", params: { max: 5 } });

  it("keeps the key and its values on the error", () => {
    expect(tooLong().key).toBe("errors.tooLong");
    expect(tooLong().params).toEqual({ max: 5 });
    expect(tooLong().message).toBe("Too long");
  });

  it("shows the message in the person's language when a translator is given", () => {
    expect(userMessage(tooLong(), undefined, (key, params) => `T:${key}:${params?.max}`)).toBe("T:errors.tooLong:5");
  });

  it("falls back to the English message when translating fails or finds nothing", () => {
    expect(userMessage(tooLong(), undefined, () => { throw new Error("no such key"); })).toBe("Too long");
    expect(userMessage(tooLong(), undefined, (key) => key)).toBe("Too long");
    expect(userMessage(new ValidationError("No key"), undefined, () => "translated")).toBe("No key");
  });

  it("still hides internals when a translator is given", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(userMessage(new Error("Invalid `prisma.user.update()` invocation"), "Plain.", () => "translated")).toBe("Plain.");
    spy.mockRestore();
  });

  it("passes the translator through toErrorResult", async () => {
    const { toErrorResult } = await import("@/lib/form-data");
    expect(toErrorResult(tooLong(), (key) => `T:${key}`)).toEqual({ ok: false, error: "T:errors.tooLong" });
    expect(toErrorResult(tooLong())).toEqual({ ok: false, error: "Too long" });
  });
});
