import "server-only";

import {
  adjustHomeworkDatesForClassDays,
  getGeneratedHomeworkTitle,
  getHomeworkSkillLabel,
  getMadridDateString,
  isSuppressedLegacyHomework,
  normalizeCambridgeLevel,
  normalizeHomeworkSkill,
} from "./homework";
import {
  assignmentMemberIds,
  collapseCompleteAssignmentRows,
} from "./cambridgeHomeworkGrouping";
import { getCurrentAcademicYearServer } from "./academicYearsServer";
import { supabaseAdmin } from "./supabaseAdmin";

export const CAMBRIDGE_HOMEWORK_CUTOVER_DATE = "2026-07-28";

const ELIGIBLE_LEVELS = new Set(["B1", "B2", "C1", "C2"]);
const ELIGIBLE_COURSES = new Set(["regular", "intensive", "express", "online"]);
const REPORT_SKILLS = new Set(["reading", "listening", "writing"]);

export type CambridgeHomeworkReportItem = {
  cutoff_date: string;
  homework: string;
  skill: "reading" | "listening" | "writing";
};

export type CambridgeHomeworkReportStudent = {
  student_id: string;
  student_name: string;
  items: CambridgeHomeworkReportItem[];
};

export type CambridgeHomeworkReportClass = {
  class_id: string;
  class_name: string;
  level: string;
  course_type: string;
  course_label: string;
  students: CambridgeHomeworkReportStudent[];
};

export type CambridgeHomeworkReportTeacher = {
  teacher_id: string;
  teacher_name: string;
  classes: CambridgeHomeworkReportClass[];
};

export type CambridgeHomeworkReport = {
  report_date: string;
  generated_at: string;
  teachers: CambridgeHomeworkReportTeacher[];
  totals: {
    teachers: number;
    classes: number;
    students: number;
    outstanding_items: number;
  };
};

function one(value: any) {
  return Array.isArray(value) ? value[0] : value;
}

function addCalendarDays(dateValue: string, days: number) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateValue || "").slice(0, 10));
  if (!match) return "";
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  if (Number.isNaN(date.valueOf())) return "";
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function hasGradedHomeworkResult(result: unknown) {
  if (!result || typeof result !== "object") return false;
  const percentage = (result as { percentage?: unknown }).percentage;
  if (percentage === null || percentage === undefined || String(percentage).trim() === "") {
    return false;
  }
  return Number.isFinite(Number(percentage));
}

/**
 * The report displays the homework's own cut-off date. Writing gets a hidden
 * seven-day marking window after that date; it must not change the date shown
 * for the task or be applied to another task.
 */
export function getHomeworkCutoffDate(_skill: string, dueDate: string | null | undefined) {
  const due = String(dueDate || "").slice(0, 10);
  return due;
}

export function getHomeworkMarkingDeadline(skill: string, dueDate: string | null | undefined) {
  const cutoff = getHomeworkCutoffDate(skill, dueDate);
  return normalizeHomeworkSkill(skill) === "writing"
    ? addCalendarDays(cutoff, 7)
    : cutoff;
}

export function isHomeworkOutstanding(
  skill: string,
  dueDate: string | null | undefined,
  today: string,
  result: unknown
) {
  const markingDeadline = getHomeworkMarkingDeadline(skill, dueDate);
  return Boolean(markingDeadline && markingDeadline < today && !hasGradedHomeworkResult(result));
}

function displayName(profile: any, fallback = "Unknown") {
  const name = [profile?.first_name, profile?.last_name]
    .map((value) => String(value || "").trim())
    .filter(Boolean)
    .join(" ");
  return name || String(profile?.email || fallback).trim() || fallback;
}

function sortByName(first: { name?: string; teacher_name?: string }, second: { name?: string; teacher_name?: string }) {
  return String(first.name || first.teacher_name || "").localeCompare(
    String(second.name || second.teacher_name || ""),
    "en",
    { sensitivity: "base" }
  );
}

function courseLabel(courseType: string) {
  return courseType.charAt(0).toUpperCase() + courseType.slice(1);
}

function isCurrentCambridgeClass(row: any, today: string, currentAcademicYearId: string | null) {
  if (row?.active === false || row?.is_cambridge !== true) return false;
  const level = normalizeCambridgeLevel(row?.level?.name);
  const courseType = String(row?.course_type || "").trim().toLowerCase();
  if (!ELIGIBLE_LEVELS.has(level) || !ELIGIBLE_COURSES.has(courseType)) return false;

  if (courseType === "intensive" || courseType === "express") {
    const start = String(row?.start_date || "").slice(0, 10);
    const end = String(row?.end_date || "").slice(0, 10);
    return !start || !end || (start <= today && end >= today);
  }

  return Boolean(currentAcademicYearId && String(row?.academic_year_id || "") === currentAcademicYearId);
}

function numericResultMap(results: any[]) {
  const map = new Map<string, any>();
  [...results]
    .filter((result) => hasGradedHomeworkResult(result))
    .sort((a, b) => {
      const timeA = Date.parse(String(a?.updated_at || a?.created_at || a?.published_at || ""));
      const timeB = Date.parse(String(b?.updated_at || b?.created_at || b?.published_at || ""));
      return (Number.isFinite(timeB) ? timeB : 0) - (Number.isFinite(timeA) ? timeA : 0) || String(b?.id || "").localeCompare(String(a?.id || ""));
    })
    .forEach((result) => {
      const week = Number(result?.week_number);
      const titleWeek = /week\s+(\d+)/i.exec(String(result?.title || ""));
      const weekNumber = Number.isFinite(week) && week > 0 ? week : titleWeek ? Number(titleWeek[1]) : null;
      const skill = normalizeHomeworkSkill(result?.skill);
      if (weekNumber && skill && !map.has(`${weekNumber}:${skill}`)) {
        map.set(`${weekNumber}:${skill}`, result);
      }
    });
  return map;
}

function getLegacyResultKey(row: any) {
  const week = Number(row?.week_number);
  const skill = normalizeHomeworkSkill(row?.homework_skill);
  return Number.isFinite(week) && week > 0 && skill ? `${week}:${skill}` : "";
}

function getAssignmentLabel(row: any, level: string, expectedSubpartsByParent: Map<string, Set<string>>) {
  const part = one(row?.part);
  const exam = one(part?.exam);
  const skill = normalizeHomeworkSkill(part?.part_type);
  if (!REPORT_SKILLS.has(skill)) return null;
  const parentId = String(part?.id || "");
  const subpart = one(row?.subpart);
  const allParts = Boolean(row?.__allParts) || (!subpart && Boolean(expectedSubpartsByParent.get(parentId)?.size));
  const partLabel = getHomeworkSkillLabel(level, skill) || skill;
  const detail = subpart?.label ? ` · ${String(subpart.label)}` : allParts ? " · All parts" : "";
  const examNumber = Number(exam?.exam_number);
  const examLabel = Number.isFinite(examNumber) && examNumber > 0 ? `Exam ${examNumber}` : "Cambridge exam";
  return { skill: skill as CambridgeHomeworkReportItem["skill"], label: `${examLabel} · ${partLabel}${detail}` };
}

async function loadAssignmentRows(today: string) {
  const { data, error } = await supabaseAdmin
    .from("cambridge_exam_assignments")
    .select(`
      id,
      release_date,
      due_date,
      course_type,
      course_plan_class_id,
      subpart:cambridge_exam_subparts!cambridge_exam_assignments_exam_subpart_id_fkey (
        id,
        part_number,
        label
      ),
      part:cambridge_exam_parts!cambridge_exam_assignments_exam_part_id_fkey!inner (
        id,
        part_type,
        exam:cambridge_exam_sets!cambridge_exam_parts_exam_set_id_fkey!inner (
          id,
          level_id,
          exam_number,
          title,
          active,
          archived_at
        )
      )
    `)
    .eq("active", true)
    .is("archived_at", null)
    .eq("part.exam.active", true)
    .is("part.exam.archived_at", null)
    .or(`release_date.is.null,release_date.lte.${today}`)
    .order("release_date", { ascending: false, nullsFirst: true })
    .order("due_date", { ascending: true, nullsFirst: false })
    .order("id", { ascending: true })
    .limit(2000);
  if (error) throw error;
  return data || [];
}

export async function loadCambridgeHomeworkReport(): Promise<CambridgeHomeworkReport> {
  const today = getMadridDateString();
  const [currentAcademicYear, classesResult, assignments, legacyResult] = await Promise.all([
    getCurrentAcademicYearServer(),
    supabaseAdmin
      .from("classes")
      .select("id, class_name, level_id, teacher_id, course_type, days, start_date, end_date, academic_year_id, active, is_cambridge")
      .eq("is_cambridge", true)
      .limit(1000),
    loadAssignmentRows(today),
    supabaseAdmin
      .from("cambridge_homework")
      .select("*")
      .eq("active", true)
      .lt("release_date", CAMBRIDGE_HOMEWORK_CUTOVER_DATE)
      .limit(2000),
  ]);
  if (classesResult.error) throw classesResult.error;
  if (legacyResult.error) throw legacyResult.error;

  const levelIds = Array.from(new Set((classesResult.data || []).map((row: any) => String(row.level_id || "")).filter(Boolean)));
  const { data: levelRows, error: levelError } = levelIds.length
    ? await supabaseAdmin.from("levels").select("id, name").in("id", levelIds)
    : { data: [], error: null };
  if (levelError) throw levelError;
  const levelById = new Map((levelRows || []).map((row: any) => [String(row.id), row]));

  const currentClasses = (classesResult.data || [])
    .map((row: any) => ({ ...row, level: levelById.get(String(row.level_id)), levelName: normalizeCambridgeLevel(levelById.get(String(row.level_id))?.name) }))
    .filter((row: any) => isCurrentCambridgeClass(row, today, currentAcademicYear?.id ? String(currentAcademicYear.id) : null))
    .sort((a: any, b: any) => String(a.class_name || "").localeCompare(String(b.class_name || "")));

  const teacherIds = Array.from(new Set(currentClasses.map((row: any) => String(row.teacher_id || "")).filter(Boolean)));
  const classIds = currentClasses.map((row: any) => String(row.id));
  const [{ data: teachers, error: teacherError }, { data: enrolments, error: enrolmentError }] = await Promise.all([
    teacherIds.length ? supabaseAdmin.from("profiles").select("id, first_name, last_name, email").in("id", teacherIds) : Promise.resolve({ data: [], error: null }),
    classIds.length ? supabaseAdmin.from("current_class_enrolments").select("class_id, student_id, active").in("class_id", classIds).eq("active", true) : Promise.resolve({ data: [], error: null }),
  ]);
  if (teacherError) throw teacherError;
  if (enrolmentError) throw enrolmentError;

  const studentIds = Array.from(new Set((enrolments || []).map((row: any) => String(row.student_id || "")).filter(Boolean)));
  const [{ data: students, error: studentError }, { data: resultRows, error: resultsError }] = await Promise.all([
    studentIds.length ? supabaseAdmin.from("profiles").select("id, first_name, last_name, email").in("id", studentIds) : Promise.resolve({ data: [], error: null }),
    classIds.length ? supabaseAdmin.from("results").select("id, student_id, class_id, result_type, skill, percentage, title, cambridge_exam_assignment_id, published_at, exam_date").eq("result_type", "homework").in("class_id", classIds).limit(10000) : Promise.resolve({ data: [], error: null }),
  ]);
  if (studentError) throw studentError;
  if (resultsError) throw resultsError;

  const teacherById = new Map((teachers || []).map((profile: any) => [String(profile.id), profile]));
  const studentById = new Map((students || []).map((profile: any) => [String(profile.id), profile]));
  const resultsByAssignment = new Set<string>();
  const legacyResultsByStudentClass = new Map<string, any[]>();
  for (const result of resultRows || []) {
    const studentId = String(result.student_id || "");
    const classId = String(result.class_id || "");
    if (!studentId || !classId) continue;
    if (result.cambridge_exam_assignment_id && hasGradedHomeworkResult(result)) {
      resultsByAssignment.add(`${studentId}:${classId}:${String(result.cambridge_exam_assignment_id)}`);
    } else if (!result.cambridge_exam_assignment_id) {
      const key = `${studentId}:${classId}`;
      legacyResultsByStudentClass.set(key, [...(legacyResultsByStudentClass.get(key) || []), result]);
    }
  }

  const partIds = Array.from(new Set(assignments.map((row: any) => String(one(row.part)?.id || "")).filter(Boolean)));
  const { data: subparts, error: subpartsError } = partIds.length
    ? await supabaseAdmin.from("cambridge_exam_subparts").select("id, exam_part_id").in("exam_part_id", partIds)
    : { data: [], error: null };
  if (subpartsError && !["42P01", "PGRST205"].includes(String(subpartsError.code || ""))) throw subpartsError;
  const expectedSubpartsByParent = new Map<string, Set<string>>();
  for (const row of subparts || []) {
    const key = String(row.exam_part_id);
    expectedSubpartsByParent.set(key, new Set([...(expectedSubpartsByParent.get(key) || []), String(row.id)]));
  }

  const studentClassMap = new Map<string, string[]>();
  for (const enrolment of enrolments || []) {
    const classId = String(enrolment.class_id || "");
    const studentId = String(enrolment.student_id || "");
    if (!classId || !studentId) continue;
    studentClassMap.set(classId, [...(studentClassMap.get(classId) || []), studentId]);
  }

  const legacyRows = legacyResult.data || [];
  const classReports = currentClasses.map((classroom: any): CambridgeHomeworkReportClass => {
    const classId = String(classroom.id);
    const level = String(classroom.levelName);
    const courseType = String(classroom.course_type || "").trim().toLowerCase();
    const assignmentRows = collapseCompleteAssignmentRows(
      assignments.filter((row: any) => {
        const part = one(row.part);
        const exam = one(part?.exam);
        return String(row.course_type || "").trim().toLowerCase() === courseType &&
          Number(exam?.level_id) === Number(classroom.level_id) &&
          (!row.course_plan_class_id || String(row.course_plan_class_id) === classId);
      }),
      expectedSubpartsByParent
    );
    const assignmentOverlapKeys = new Set(
      assignmentRows.map((row: any) => {
        const part = one(row.part);
        const exam = one(part?.exam);
        const skill = normalizeHomeworkSkill(part?.part_type);
        const examNumber = Number(exam?.exam_number);
        return examNumber && skill && row.release_date ? `${examNumber}:${skill}:${row.release_date}` : "";
      }).filter(Boolean)
    );
    const adjustedLegacy = adjustHomeworkDatesForClassDays(legacyRows, classroom.days)
      .filter((row: any) => String(row.level || "").toUpperCase() === level && String(row.course_type || "").toLowerCase() === courseType)
      .filter((row: any) => !isSuppressedLegacyHomework(row))
      .filter((row: any) => row.release_date && String(row.release_date) <= today)
      .filter((row: any) => {
        const storedExamNumber = Number(row.exam_number);
        const weekNumber = Number(row.week_number);
        const examNumber = Number.isInteger(storedExamNumber) && storedExamNumber > 0
          ? storedExamNumber
          : Number.isInteger(weekNumber) && weekNumber > 0
          ? Math.floor((weekNumber - 1) / 3) + 1
          : null;
        const skill = normalizeHomeworkSkill(row.homework_skill);
        return !assignmentOverlapKeys.has(examNumber && skill && row.release_date ? `${examNumber}:${skill}:${row.release_date}` : "");
      });

    const studentsForClass = Array.from(new Set(studentClassMap.get(classId) || [])).map((studentId) => {
      const legacyMap = numericResultMap(legacyResultsByStudentClass.get(`${studentId}:${classId}`) || []);
      const items: CambridgeHomeworkReportItem[] = [];
      for (const row of assignmentRows) {
        const label = getAssignmentLabel(row, level, expectedSubpartsByParent);
        if (!label || !isHomeworkOutstanding(label.skill, row.due_date, today, assignmentMemberIds(row).some((assignmentId) => resultsByAssignment.has(`${studentId}:${classId}:${assignmentId}`)) ? { percentage: 1 } : null)) continue;
        const cutoff = getHomeworkCutoffDate(label.skill, row.due_date);
        items.push({ cutoff_date: cutoff, homework: label.label, skill: label.skill });
      }
      for (const row of adjustedLegacy) {
        const skill = normalizeHomeworkSkill(row.homework_skill);
        if (!REPORT_SKILLS.has(skill)) continue;
        const result = legacyMap.get(getLegacyResultKey(row));
        if (!isHomeworkOutstanding(skill, row.due_date, today, result)) continue;
        const cutoff = getHomeworkCutoffDate(skill, row.due_date);
        items.push({
          cutoff_date: cutoff,
          homework: String(row.title || "").trim() || getGeneratedHomeworkTitle(level, row.week_number) || getHomeworkSkillLabel(level, skill),
          skill: skill as CambridgeHomeworkReportItem["skill"],
        });
      }
      items.sort((a, b) => a.cutoff_date.localeCompare(b.cutoff_date) || a.skill.localeCompare(b.skill) || a.homework.localeCompare(b.homework));
      return {
        student_id: studentId,
        student_name: displayName(studentById.get(studentId), studentId),
        items,
      };
    }).filter((student) => student.items.length > 0);
    studentsForClass.sort((a, b) => a.student_name.localeCompare(b.student_name, "en", { sensitivity: "base" }));
    return {
      class_id: classId,
      class_name: String(classroom.class_name || "Cambridge class"),
      level,
      course_type: courseType,
      course_label: courseLabel(courseType),
      students: studentsForClass,
    };
  });

  const teacherGroups = new Map<string, CambridgeHomeworkReportTeacher>();
  for (const classroom of classReports) {
    const source = currentClasses.find((candidate: any) => String(candidate.id) === classroom.class_id);
    const teacherId = String(source?.teacher_id || "");
    const existing = teacherGroups.get(teacherId) || {
      teacher_id: teacherId,
      teacher_name: teacherId ? displayName(teacherById.get(teacherId), teacherId) : "Unassigned teacher",
      classes: [],
    };
    existing.classes.push(classroom);
    teacherGroups.set(teacherId, existing);
  }
  const teachersReport = Array.from(teacherGroups.values()).sort(sortByName);
  teachersReport.forEach((teacher) => teacher.classes.sort((a, b) => a.level.localeCompare(b.level) || a.class_name.localeCompare(b.class_name)));
  const totals = {
    teachers: teachersReport.length,
    classes: classReports.length,
    students: classReports.reduce((sum, classroom) => sum + classroom.students.length, 0),
    outstanding_items: classReports.reduce((sum, classroom) => sum + classroom.students.reduce((nested, student) => nested + student.items.length, 0), 0),
  };
  return { report_date: today, generated_at: new Date().toISOString(), teachers: teachersReport, totals };
}
