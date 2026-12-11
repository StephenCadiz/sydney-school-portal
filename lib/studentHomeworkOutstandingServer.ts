import "server-only";

import {
  normalizeHomeworkSkill,
} from "./homework";
import {
  loadStudentHomework,
  resolveStudentHomeworkContext,
} from "./studentHomeworkServer";

export type StudentHomeworkOutstandingCounts = {
  reading: number;
  listening: number;
  writing: number;
};

function emptyCounts(): StudentHomeworkOutstandingCounts {
  return { reading: 0, listening: 0, writing: 0 };
}

function addCalendarDays(dateValue: string, days: number) {
  const [year, month, day] = dateValue.slice(0, 10).split("-").map(Number);
  if (![year, month, day].every(Number.isFinite)) return "";

  const date = new Date(Date.UTC(year, month - 1, day));
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function hasGradedResult(result: unknown) {
  if (!result || typeof result !== "object") return false;

  const percentage = (result as { percentage?: unknown }).percentage;
  if (percentage === null || percentage === undefined) {
    return false;
  }

  if (String(percentage).trim() === "") return false;
  return Number.isFinite(Number(percentage));
}

/**
 * Counts overdue Cambridge homework that has not received a grade yet.
 * Writing assignments are given seven calendar days beyond their due date.
 */
export async function getStudentHomeworkOutstandingCounts(
  studentId: string
): Promise<StudentHomeworkOutstandingCounts> {
  const resolved = await resolveStudentHomeworkContext(studentId);
  if (resolved.error || !resolved.context) {
    throw new Error(resolved.error || "Unable to load the student's class.");
  }

  const homeworkPayload = await loadStudentHomework(resolved.context, false);
  const counts = emptyCounts();
  const today = String(homeworkPayload.today || "").slice(0, 10);

  for (const item of homeworkPayload.homework) {
    if (item.source === "course_plan") continue;

    const skill = normalizeHomeworkSkill(
      item.source === "assignment" ? item.part.type : item.skill
    );
    if (!(skill in counts)) continue;

    const dueDate = String(item.due_date || "").slice(0, 10);
    if (!dueDate) continue;

    const cutoffDate = skill === "writing" ? addCalendarDays(dueDate, 7) : dueDate;
    if (!cutoffDate || cutoffDate >= today) continue;

    if (!hasGradedResult(item.result)) {
      counts[skill as keyof StudentHomeworkOutstandingCounts] += 1;
    }
  }

  return counts;
}
