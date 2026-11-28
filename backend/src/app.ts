import cors from "cors";
import express from "express";
import { VELES_PROJECT_NAME } from "@veles/shared";

export function createApp() {
  const app = express();

  app.use(cors({ origin: process.env.FRONTEND_ORIGIN ?? "http://localhost:3000", credentials: true }));
  app.use(express.json());

  app.get("/health", (_req, res) => {
    res.json({ status: "ok", service: VELES_PROJECT_NAME });
  });

  return app;
}
