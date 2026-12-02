import { describe, expect, it } from "vitest";
import { clerkConfigurado } from "./clerk";

describe("clerkConfigurado", () => {
  it("is on with a publishable key", () => {
    expect(clerkConfigurado({ NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: "pk_test_x", NODE_ENV: "production" })).toBe(true);
  });
  it("is on in next dev (keyless)", () => {
    expect(clerkConfigurado({ NODE_ENV: "development" })).toBe(true);
  });
  it("is off without key outside dev (CI e2e)", () => {
    expect(clerkConfigurado({ NODE_ENV: "production" })).toBe(false);
    expect(clerkConfigurado({ NODE_ENV: "production", NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: "  " })).toBe(false);
  });
});
