import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import { proxy } from "../proxy";

function visit(host: string, path = "/sign-in") {
  return proxy(new NextRequest(`http://${host}${path}`, { headers: { host } }));
}

function directives(csp: string | null): Record<string, string> {
  return Object.fromEntries((csp ?? "").split(";").map((d) => d.trim().split(/\s+/)).filter((p) => p[0]).map(([name, ...values]) => [name, values.join(" ")]));
}

describe("proxy Content-Security-Policy (security F11)", () => {
  it("sends a nonce-based policy on every Platform host, and hands the same one to Next so it puts the nonce on its scripts", () => {
    for (const host of ["auth.localhost:3300", "account.localhost:3300", "store.localhost:3300"]) {
      const response = visit(host);
      const csp = response.headers.get("content-security-policy");
      const d = directives(csp);
      expect(d["script-src"]).toMatch(/^'self' 'nonce-[A-Za-z0-9+/=]{16,}' 'strict-dynamic'$/);
      expect(d["default-src"]).toBe("'self'");
      expect(d["object-src"]).toBe("'none'");
      expect(d["base-uri"]).toBe("'self'");
      // Sign-out posts to /auth/signout, which redirects to the Account and on to auth.* to sign in; form-action covers every hop.
      expect(d["form-action"]).toBe("'self' http://auth.localhost:3300 http://account.localhost:3300 http://store.localhost:3300");
      expect(d["frame-ancestors"]).toBe("'none'");
      // NextResponse.next({ request: { headers } }) passes request headers on as x-middleware-request-*.
      expect(response.headers.get("x-middleware-request-content-security-policy")).toBe(csp);
    }
  });

  it("makes a new nonce for each request", () => {
    const nonce = (r: Response) => /'nonce-([^']+)'/.exec(r.headers.get("content-security-policy") ?? "")?.[1];
    expect(nonce(visit("auth.localhost:3300"))).not.toBe(nonce(visit("auth.localhost:3300")));
  });

  it("allows pictures from Platterly's own hosts (a product's logo on sign-in), the Platform hosts and Razorpay Checkout, nothing else from outside", () => {
    const d = directives(visit("account.localhost:3300", "/").headers.get("content-security-policy"));
    expect(d["img-src"]).toBe("'self' data: blob: http://*.localhost:* https://purecatamphetamine.github.io");
    expect(d["connect-src"]).toBe("'self' http://auth.localhost:3300 http://account.localhost:3300 http://store.localhost:3300 https://*.razorpay.com");
    expect(d["frame-src"]).toBe("https://api.razorpay.com https://checkout.razorpay.com");
    expect(d["script-src"]).not.toContain("unsafe-inline");
    expect(d["script-src"]).not.toContain("unsafe-eval");
  });

  it("still answers 404 on an unknown host", () => {
    expect(visit("localhost:3300").status).toBe(404);
  });
});
