import { NextRequest, NextResponse } from "next/server";

import {
  isCambridgeHomeworkReminderWindow,
  sendCambridgeHomeworkReminders,
} from "../../../../lib/cambridgeHomeworkReminderServer";

function authorized(request: NextRequest) {
  const secret = String(process.env.CRON_SECRET || "").trim();
  if (!secret) return false;
  return request.headers.get("authorization") === `Bearer ${secret}`;
}

export async function GET(request: NextRequest) {
  if (!authorized(request)) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  if (!isCambridgeHomeworkReminderWindow()) {
    return NextResponse.json(
      { success: true, sent: 0, skipped: "outside_madrid_friday_window" },
      { headers: { "Cache-Control": "no-store" } }
    );
  }

  try {
    const result = await sendCambridgeHomeworkReminders();
    return NextResponse.json({ success: true, ...result }, { headers: { "Cache-Control": "no-store" } });
  } catch (error: any) {
    console.error("Cambridge homework reminder job failed:", {
      message: error?.message || null,
      code: error?.code || null,
      details: error?.details || null,
      hint: error?.hint || null,
    });
    return NextResponse.json({ error: "Unable to send Cambridge homework reminders." }, { status: 500 });
  }
}
