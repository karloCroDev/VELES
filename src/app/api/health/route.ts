import { NextResponse } from "next/server";
import { VELES_PROJECT_NAME } from "@/lib";

export async function GET() {
  return NextResponse.json({
    status: "ok",
    service: VELES_PROJECT_NAME,
  });
}
