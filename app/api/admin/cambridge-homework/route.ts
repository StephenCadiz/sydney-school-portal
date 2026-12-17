import { NextRequest, NextResponse } from "next/server";

import { loadCambridgeHomeworkReport } from "../../../../lib/cambridgeHomeworkReportServer";
import { examBankJsonError, requireExamBankAdmin } from "../../../../lib/cambridgeExamBankServer";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    const admin = await requireExamBankAdmin(request);
    if (admin.response) return admin.response;

    const report = await loadCambridgeHomeworkReport();
    return NextResponse.json(report, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    console.error("Cambridge Homework report failed:", error);
    return examBankJsonError("Unable to load the Cambridge Homework report.", 500);
  }
}
