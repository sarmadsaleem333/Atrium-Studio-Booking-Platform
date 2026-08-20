/**
 * Smoke test — Phase 0 skeleton sanity check.
 * Verifies the test runner itself is configured correctly.
 * Real tests are added per-phase alongside the code they cover.
 */
import { describe, it, expect } from "vitest";

describe("Project Atrium — skeleton sanity", () => {
  it("test runner is configured correctly", () => {
    expect(true).toBe(true);
  });

  it("zod is importable", async () => {
    const { z } = await import("zod");
    const schema = z.object({ name: z.string() });
    const result = schema.safeParse({ name: "Atrium" });
    expect(result.success).toBe(true);
  });
});
