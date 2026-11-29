import { NextRequest, NextResponse } from "next/server";

import { formatClockRange } from "../../../../lib/timeDisplay";
import {
  authenticatePortalActor,
  tokenFromRequest,
} from "../../../../lib/pushNotificationsServer";
import { supabaseAdmin } from "../../../../lib/supabaseAdmin";

function jsonError(error: string, status: number) {
  return NextResponse.json(
    { error },
    { status, headers: { "Cache-Control": "no-store" } }
  );
}

export async function GET(request: NextRequest) {
  const actor = await authenticatePortalActor(tokenFromRequest(request));
  if (!actor || actor.role !== "admin") {
    return jsonError("Admin access required.", 403);
  }

  try {
    const now = Date.now();
    const threeHoursFromNow = new Date(now + 3 * 60 * 60 * 1000).toISOString();
    const { data: documents, error: documentError } = await supabaseAdmin
      .from("follow_up_documents")
      .select(
        "id, class_id, teacher_id, student_type, student_id, young_learner_id, parent_meeting_scheduled_at, parent_meeting_summary"
      )
      .eq("parent_meeting_accepted", true)
      .not("parent_meeting_scheduled_at", "is", null)
      .gt("parent_meeting_scheduled_at", new Date(now).toISOString())
      .lte("parent_meeting_scheduled_at", threeHoursFromNow)
      .order("parent_meeting_scheduled_at", { ascending: true });

    if (documentError) throw documentError;
    if (!documents?.length) {
      return NextResponse.json(
        { meetings: [] },
        { headers: { "Cache-Control": "no-store" } }
      );
    }

    const profileIds = Array.from(
      new Set(
        documents
          .flatMap((document) => [
            document.student_type === "young_learner" ? null : document.student_id,
            document.teacher_id,
          ])
          .filter(Boolean)
      )
    );
    const youngLearnerIds = documents
      .filter(
        (document) =>
          document.student_type === "young_learner" || document.young_learner_id
      )
      .map((document) => document.young_learner_id)
      .filter(Boolean);
    const classIds = documents.map((document) => document.class_id).filter(Boolean);

    const [profilesResult, learnersResult, classesResult] = await Promise.all([
      profileIds.length
        ? supabaseAdmin
            .from("profiles")
            .select("id, first_name, last_name")
            .in("id", profileIds)
        : Promise.resolve({ data: [], error: null }),
      youngLearnerIds.length
        ? supabaseAdmin
            .from("young_learners")
            .select("id, first_name, last_name")
            .in("id", youngLearnerIds)
        : Promise.resolve({ data: [], error: null }),
      classIds.length
        ? supabaseAdmin
            .from("classes")
            .select("id, class_name, level_id, days, start_time, end_time")
            .in("id", classIds)
        : Promise.resolve({ data: [], error: null }),
    ]);

    if (profilesResult.error) throw profilesResult.error;
    if (learnersResult.error) throw learnersResult.error;
    if (classesResult.error) throw classesResult.error;

    const levelIds = Array.from(
      new Set(
        (classesResult.data || []).map((classRow) => classRow.level_id).filter(Boolean)
      )
    );
    const { data: levels, error: levelsError } = levelIds.length
      ? await supabaseAdmin.from("levels").select("id, name").in("id", levelIds)
      : { data: [], error: null };
    if (levelsError) throw levelsError;

    const profileById = new Map(
      (profilesResult.data || []).map((profile) => [String(profile.id), profile])
    );
    const learnerById = new Map(
      (learnersResult.data || []).map((learner) => [String(learner.id), learner])
    );
    const classById = new Map(
      (classesResult.data || []).map((classRow) => [String(classRow.id), classRow])
    );
    const levelById = new Map(
      (levels || []).map((level) => [String(level.id), level])
    );

    const meetings = documents.map((document) => {
      const isYoungLearner =
        document.student_type === "young_learner" || Boolean(document.young_learner_id);
      const student = isYoungLearner
        ? learnerById.get(String(document.young_learner_id))
        : profileById.get(String(document.student_id));
      const teacher = profileById.get(String(document.teacher_id));
      const classRow = classById.get(String(document.class_id));
      const level = levelById.get(String(classRow?.level_id));
      const studentId = isYoungLearner
        ? document.young_learner_id
        : document.student_id;
      const studentType = isYoungLearner ? "young_learner" : "cambridge";

      return {
        id: document.id,
        student_name:
          `${student?.first_name || ""} ${student?.last_name || ""}`.trim() ||
          "Student",
        teacher_name:
          `${teacher?.first_name || ""} ${teacher?.last_name || ""}`.trim() ||
          "Teacher",
        class_label: [
          level?.name || classRow?.class_name || "Class",
          classRow?.days,
          classRow?.start_time && classRow?.end_time
            ? formatClockRange(classRow.start_time, classRow.end_time, "–")
            : null,
        ]
          .filter(Boolean)
          .join(" · "),
        meeting_at: document.parent_meeting_scheduled_at,
        summary: document.parent_meeting_summary || "",
        url: `/admin/follow-ups?follow_up_id=${encodeURIComponent(String(document.id))}&student_id=${encodeURIComponent(String(studentId))}&student_type=${encodeURIComponent(studentType)}`,
      };
    });

    return NextResponse.json(
      { meetings },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    console.error("Admin parent meeting notices failed:", error);
    return jsonError("Unable to load parent meeting reminders.", 500);
  }
}
