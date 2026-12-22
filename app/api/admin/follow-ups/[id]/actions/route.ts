import { NextRequest, NextResponse } from "next/server";

import {
  authenticatePortalActor,
  tokenFromRequest,
} from "../../../../../../lib/pushNotificationsServer";
import { supabaseAdmin } from "../../../../../../lib/supabaseAdmin";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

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
  if (!actor || actor.role !== "admin") {
    return jsonError("Admin access required.", 403);
  }

  const { id } = await routeContext.params;
  if (!UUID_PATTERN.test(id)) {
    return jsonError("A valid follow-up document is required.", 422);
  }

  const body = await request.json().catch(() => null);
  const kind = body?.kind === "event" || body?.kind === "past_parent_meeting"
    ? body.kind
    : "action";
  const details = typeof body?.details === "string" ? body.details.trim() : "";
  const eventTitle = typeof body?.event_title === "string" ? body.event_title.trim() : "";
  const eventType = typeof body?.event_type === "string" ? body.event_type.trim() : "";
  const eventAt = typeof body?.event_at === "string" ? body.event_at.trim() : "";
  const actionPlan = typeof body?.action_plan === "string" ? body.action_plan.trim() : "";
  const parentNames = typeof body?.meeting_parent_names === "string"
    ? body.meeting_parent_names.trim()
    : "";
  const meetingTeacherId = typeof body?.meeting_teacher_id === "string"
    ? body.meeting_teacher_id.trim()
    : "";

  if (kind === "event" && (!eventTitle || !eventType || !eventAt || !details)) {
    return jsonError("Event title, type, date and details are required.", 422);
  }

  if (kind === "past_parent_meeting" && (!eventAt || !parentNames || !details)) {
    return jsonError("Meeting date, attending parent(s) and summary are required.", 422);
  }

  if (!details || details.length > 10000 || actionPlan.length > 10000 || eventTitle.length > 200 || eventType.length > 100 || parentNames.length > 1000) {
    return jsonError(
      "Action taken is required and must be 10,000 characters or fewer.",
      422
    );
  }

  const parsedEventAt = eventAt ? new Date(eventAt) : null;
  if (eventAt && (!parsedEventAt || Number.isNaN(parsedEventAt.getTime()))) {
    return jsonError("Choose a valid date and time.", 422);
  }

  if (meetingTeacherId && !UUID_PATTERN.test(meetingTeacherId)) {
    return jsonError("Choose a valid teacher.", 422);
  }

  try {
    const { data: document, error: documentError } = await supabaseAdmin
      .from("follow_up_documents")
      .select("id, teacher_id")
      .eq("id", id)
      .maybeSingle();

    if (documentError) throw documentError;
    if (!document) return jsonError("Follow-up document not found.", 404);

    const now = new Date().toISOString();
    const eventDate = parsedEventAt
      ? parsedEventAt.toISOString().slice(0, 10)
      : new Date().toISOString().slice(0, 10);
    const selectedTeacherId =
      kind === "past_parent_meeting" && meetingTeacherId
        ? meetingTeacherId
        : actor.profileId;
    const structuredEntry = {
      follow_up_document_id: id,
      teacher_id: selectedTeacherId,
      author_role: "admin",
      entry_date: eventDate,
      details,
      action_plan: actionPlan || null,
      comment: kind === "past_parent_meeting" ? parentNames : null,
      entry_type: kind === "action" ? "note" : kind,
      event_title:
        kind === "event"
          ? eventTitle
          : kind === "past_parent_meeting"
            ? "Parent meeting"
            : null,
      event_type:
        kind === "event"
          ? eventType
          : kind === "past_parent_meeting"
            ? "parent_meeting"
            : null,
      event_at: kind === "action" ? null : parsedEventAt?.toISOString() || null,
      meeting_parent_names: kind === "past_parent_meeting" ? parentNames : null,
      meeting_teacher_id:
        kind === "past_parent_meeting" ? meetingTeacherId || null : null,
    };

    let entry: any;
    let entryError: any;
    ({ data: entry, error: entryError } = await supabaseAdmin
      .from("follow_up_entries")
      .insert(structuredEntry)
      .select("*")
      .single());

    // The metadata columns are added by the accompanying migration. Keep a
    // backwards-compatible fallback so the feature remains usable during a
    // rolling deployment while PostgREST refreshes its schema cache.
    if (entryError?.code === "42703" || entryError?.code === "PGRST204") {
      const legacyDetails =
        kind === "event"
          ? `[Event: ${eventType}] ${eventTitle}\n${details}`
          : details;
      ({ data: entry, error: entryError } = await supabaseAdmin
        .from("follow_up_entries")
        .insert({
          follow_up_document_id: id,
          teacher_id: selectedTeacherId,
          author_role: "admin",
          entry_date: eventDate,
          details: legacyDetails,
          action_plan: actionPlan || null,
          comment: kind === "past_parent_meeting" ? `Parents: ${parentNames}` : null,
        })
        .select("*")
        .single());
    }

    if (entryError) throw entryError;

    const { error: documentUpdateError } = await supabaseAdmin
      .from("follow_up_documents")
      .update({
        ...(kind === "past_parent_meeting"
          ? {}
          : { last_admin_action_at: now, teacher_action_seen_at: null }),
        updated_at: now,
      })
      .eq("id", id);

    if (documentUpdateError) throw documentUpdateError;

    return NextResponse.json(
      { success: true, entry, teacher_id: document.teacher_id },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    console.error("Admin follow-up action save failed:", error);
    return jsonError("Unable to save the Admin action.", 500);
  }
}
