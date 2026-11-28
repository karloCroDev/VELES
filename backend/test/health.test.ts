import Database from "better-sqlite3";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";

describe("backend setup", () => {
  it("responds to GET /health", async () => {
    const app = createApp();
    const res = await request(app).get("/health");

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: "ok", service: "VELES" });
  });

  it("opens an in-memory SQLite database", () => {
    const db = new Database(":memory:");
    const row = db.prepare("SELECT 1 AS value").get() as { value: number };
    expect(row.value).toBe(1);
    db.close();
  });
});
