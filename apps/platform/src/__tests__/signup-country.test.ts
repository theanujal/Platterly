import { expect, it } from "vitest";
import { countryFromPhone } from "@/components/auth/signup-country";

it("the sign-up country starts from the phone number's country, and is India when it is not one of the five (W7)", () => {
  expect(countryFromPhone("+447700900123")).toBe("GB");
  expect(countryFromPhone("+447911123456")).toBe("GB");
  expect(countryFromPhone("+12125550123")).toBe("US");
  expect(countryFromPhone("+14165550123")).toBe("CA");
  expect(countryFromPhone("+61412345678")).toBe("AU");
  expect(countryFromPhone("+919876543210")).toBe("IN");
  expect(countryFromPhone("+33612345678")).toBe("IN");
  expect(countryFromPhone("")).toBe("IN");
  expect(countryFromPhone("+4")).toBe("IN");
});
