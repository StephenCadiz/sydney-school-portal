import { NextRequest, NextResponse } from "next/server";

import {
  authenticatePortalActor,
  tokenFromRequest,
} from "../../../../../../lib/pushNotificationsServer";
import { supabaseAdmin } from "../../../../../../lib/supabaseAdmin";

function jsonError(error: string, status: number) {
  return NextResponse.json(
    { error },
    { status, headers: { "Cache-Control": "no-store" } }
  );
}

export async function POST(
  request: NextRequest,
  routeContext: { params: Promise<{ id: string }> }
) {
  const actor = await authenticatePortalActor(tokenFromRequest(request));
  if (!actor || actor.role !== "teacher") {
    return jsonError("Teacher access required.", 403);
  }

  const { id } = await routeContext.params;

  try {
    const now = new Date().toISOString();
    const { data, error } = await supabaseAdmin
      .from("follow_up_documents")
      .update({ parent_meeting_teacher_acknowledged_at: now })
      .eq("id", id)
      .eq("teacher_id", actor.profileId)
      .eq("parent_meeting_accepted", true)
      .select("id")
      .maybeSingle();

    if (error) throw error;
    if (!data) return jsonError("Parent meeting not found.", 404);

    return NextResponse.json(
      { success: true },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    console.error("Teacher parent meeting acknowledgement failed:", error);
    return jsonError("Unable to mark the parent meeting notification as read.", 500);
  }
}
