import { NextRequest, NextResponse } from "next/server";

import { loadCambridgeHomeworkReport } from "../../../../../lib/cambridgeHomeworkReportServer";
import { generateCambridgeHomeworkPdf } from "../../../../../lib/cambridgeHomeworkPdf";
import { examBankJsonError, requireExamBankAdmin } from "../../../../../lib/cambridgeExamBankServer";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    const admin = await requireExamBankAdmin(request);
    if (admin.response) return admin.response;

    const report = await loadCambridgeHomeworkReport();
    const pdf = await generateCambridgeHomeworkPdf(report);
    return new NextResponse(Buffer.from(pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="cambridge-homework-${report.report_date}.pdf"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    console.error("Cambridge Homework PDF failed:", error);
    return examBankJsonError("Unable to create the Cambridge Homework PDF.", 500);
  }
}
