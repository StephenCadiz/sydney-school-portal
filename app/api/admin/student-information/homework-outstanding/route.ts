import { NextRequest, NextResponse } from "next/server";

import {
  examBankJsonError,
  requireExamBankAdmin,
} from "../../../../../lib/cambridgeExamBankServer";
import { getStudentHomeworkOutstandingCounts } from "../../../../../lib/studentHomeworkOutstandingServer";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function GET(request: NextRequest) {
  const admin = await requireExamBankAdmin(request);
  if (admin.response) return admin.response;

  const studentId = String(
    request.nextUrl.searchParams.get("studentId") || ""
  ).trim();
  const studentType = String(
    request.nextUrl.searchParams.get("studentType") || ""
  ).trim();

  if (!UUID_PATTERN.test(studentId) || !["cambridge", "profile"].includes(studentType)) {
    return examBankJsonError("Student was not found.", 404);
  }

  try {
    const outstanding = await getStudentHomeworkOutstandingCounts(studentId);
    return NextResponse.json(
      { outstanding },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    console.error("Admin student homework outstanding load failed:", error);
    return examBankJsonError("Unable to load outstanding homework.", 500);
  }
}
