import "server-only";

import { getMadridDateString } from "./homework";
import { getSchoolClosureForDate } from "./schoolClosuresServer";
import {
  loadCambridgeHomeworkReport,
  type CambridgeHomeworkReportTeacher,
} from "./cambridgeHomeworkReportServer";
import { sendPortalPush } from "./pushNotificationsServer";
import { supabaseAdmin } from "./supabaseAdmin";

export const CAMBRIDGE_HOMEWORK_REMINDER_SUBJECT = "Cambridge homework outstanding";

const MADRID_TIME_ZONE = "Europe/Madrid";
const SENDER_FIRST_NAME = "Stephen";
const SENDER_LAST_NAME = "Ferreira";

function madridParts(date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: MADRID_TIME_ZONE,
    weekday: "short",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(date);
  return Object.fromEntries(parts.map((part) => [part.type, part.value]));
}

/**
 * Vercel cron runs in UTC. The two Friday UTC runs in vercel.json cover both
 * Madrid daylight-saving offsets; this guard lets only the 19:00 Madrid run
 * send messages and tolerates a short cron delivery delay.
 */
export function isCambridgeHomeworkReminderWindow(date = new Date()) {
  const parts = madridParts(date);
  const hour = Number(parts.hour);
  const minute = Number(parts.minute);
  return parts.weekday === "Fri" && hour === 19 && Number.isFinite(minute) && minute < 30;
}

function formatDate(value: string) {
  const date = new Date(`${value}T12:00:00Z`);
  if (Number.isNaN(date.valueOf())) return value;
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: MADRID_TIME_ZONE,
    day: "2-digit",
    month: "long",
    year: "numeric",
  }).format(date);
}

export function formatCambridgeHomeworkReminderMessage(teacher: CambridgeHomeworkReportTeacher) {
  const lines = [
    `Dear ${teacher.teacher_name},`,
    "",
    "The following students have Cambridge homework outstanding. Please check the list and get back to Stephen so that we can find a solution. Thank you.",
    "",
  ];

  for (const classroom of teacher.classes) {
    if (!classroom.students.length) continue;
    lines.push(`${classroom.level} · ${classroom.course_label} — ${classroom.class_name}`);
    for (const student of classroom.students) {
      lines.push(`  ${student.student_name}`);
      for (const item of student.items) {
        lines.push(`    • ${formatDate(item.cutoff_date)} — ${item.homework}`);
      }
    }
    lines.push("");
  }

  return lines.join("\n").trim();
}

async function findStephenTeacher() {
  const { data, error } = await supabaseAdmin
    .from("profiles")
    .select("id, first_name, last_name, role, active")
    .eq("role", "teacher")
    .ilike("first_name", SENDER_FIRST_NAME)
    .ilike("last_name", SENDER_LAST_NAME)
    .limit(10);
  if (error) throw error;

  const sender = (data || []).find((profile) => profile.active !== false);
  if (!sender) {
    throw new Error("Stephen Ferreira Teacher profile was not found.");
  }
  return sender;
}

async function alreadySentToday(senderId: string, receiverIds: string[], reportDate: string) {
  if (!receiverIds.length) return new Set<string>();

  const start = new Date(`${reportDate}T00:00:00.000Z`).toISOString();
  const end = new Date(`${reportDate}T23:59:59.999Z`).toISOString();
  const { data, error } = await supabaseAdmin
    .from("messages")
    .select("receiver_id")
    .eq("sender_id", senderId)
    .in("receiver_id", receiverIds)
    .eq("subject", CAMBRIDGE_HOMEWORK_REMINDER_SUBJECT)
    .gte("created_at", start)
    .lte("created_at", end);
  if (error) throw error;
  return new Set((data || []).map((row) => String(row.receiver_id || "")).filter(Boolean));
}

export async function sendCambridgeHomeworkReminders(now = new Date()) {
  const reportDate = getMadridDateString(now);
  const closure = await getSchoolClosureForDate(reportDate);
  if (closure) {
    return { sent: 0, skipped: "school_closure", report_date: reportDate, closure: closure.name };
  }

  const [sender, report] = await Promise.all([
    findStephenTeacher(),
    loadCambridgeHomeworkReport(),
  ]);
  const teachers = report.teachers.filter((teacher) =>
    teacher.teacher_id && teacher.classes.some((classroom) => classroom.students.length > 0)
  );
  if (!teachers.length) {
    return { sent: 0, skipped: "no_outstanding_homework", report_date: reportDate };
  }

  const receiverIds = teachers.map((teacher) => teacher.teacher_id);
  const sentToday = await alreadySentToday(String(sender.id), receiverIds, reportDate);
  const rows = teachers
    .filter((teacher) => !sentToday.has(teacher.teacher_id))
    .map((teacher) => ({
      sender_id: String(sender.id),
      receiver_id: teacher.teacher_id,
      subject: CAMBRIDGE_HOMEWORK_REMINDER_SUBJECT,
      message: formatCambridgeHomeworkReminderMessage(teacher),
    }));

  if (!rows.length) {
    return { sent: 0, skipped: "already_sent", report_date: reportDate };
  }

  const { data: inserted, error } = await supabaseAdmin
    .from("messages")
    .insert(rows)
    .select("id, receiver_id");
  if (error) throw error;

  let pushSent = 0;
  for (const row of inserted || []) {
    try {
      const result = await sendPortalPush([String(row.receiver_id)], {
        eventKey: `message:${row.id}`,
        title: "New message from Stephen Ferreira",
        body: CAMBRIDGE_HOMEWORK_REMINDER_SUBJECT,
        url: "/teacher/messages",
        tag: `message:${row.id}`,
        deliveryPolicy: "direct_message",
      });
      pushSent += result.sent;
    } catch (error) {
      console.error("Cambridge homework reminder push failed:", error);
    }
  }

  return {
    sent: (inserted || []).length,
    push_sent: pushSent,
    report_date: reportDate,
    teacher_ids: (inserted || []).map((row) => row.receiver_id),
  };
}
