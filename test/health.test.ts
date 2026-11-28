import { describe, expect, it } from "vitest";
import { GET } from "@/app/api/health/route";
import { prisma } from "@/server/db";

describe("Next.js API & Prisma setup", () => {
  it("responds to GET /api/health", async () => {
    const response = await GET();
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body).toEqual({ status: "ok", service: "VELES" });
  });

  it("instantiates PrismaClient singleton", () => {
    expect(prisma).toBeDefined();
    expect(typeof prisma.$connect).toBe("function");
  });
});
