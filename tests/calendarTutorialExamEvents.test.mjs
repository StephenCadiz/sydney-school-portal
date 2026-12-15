import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import test from "node:test";

const root = new URL("../", import.meta.url);
const read = (path) => readFileSync(new URL(path, root), "utf8");
const require = createRequire(import.meta.url);
const ts = require("typescript");
const groups = read("lib/calendarGroupsServer.ts");
const route = read("app/api/calendar/upcoming-groups/route.ts");
const teacherAgenda = read("app/components/teacher/TeacherCalendarAgenda.tsx");
const teacherCalendar = read("lib/teacherCalendar.ts");
const adminDashboard = read("app/admin/page.tsx");
const schoolCalendar = read("app/admin/school-calendar/page.tsx");
const styles = read("app/globals.css");

function loadCalendarGroupHelpers() {
  const code = ts.transpileModule(read("lib/calendarGroups.ts"), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  }).outputText;
  const module = { exports: {} };
  new Function("module", "exports", code)(module, module.exports);
  return module.exports;
}

test("Friday Tutorial groups choose the nearest Madrid-local Friday and include every session", () => {
  assert.match(groups, /selectUpcomingFridayTutorialGroup/);
  assert.match(groups, /session\.session_date.*< today/);
  assert.match(groups, /date === today/);
  assert.match(groups, /end <= nowMinutes/);
  assert.match(groups, /const items = sorted\.flatMap\(getFridayTutorialCalendarItems\)/);
  assert.match(groups, /items,/);
  assert.match(groups, /Kids 2–Junior 3 Tutorial/);
  assert.match(groups, /friday_tutorial_sessions/);
  assert.match(groups, /order\("session_date", \{ ascending: true \}\)/);
  assert.match(groups, /Europe\/Madrid/);
  assert.match(groups, /nowMinutes/);
});

test("Exam Week entries are grouped by period and levels are deduplicated", () => {
  const calendarGroups = read("lib/calendarGroups.ts");
  assert.match(calendarGroups, /selectUpcomingExamWeekGroup/);
  assert.match(calendarGroups, /end_date >= today/);
  assert.match(calendarGroups, /row\.start_date === first\.start_date/);
  assert.match(calendarGroups, /groupEndDate/);
  assert.match(calendarGroups, /uniqueLevels/);
  assert.match(calendarGroups, /title: "Exam Week"/);
  assert.match(groups, /syllabus_units/);
  assert.match(groups, /exam_week_start_date/);
  assert.match(groups, /exam_week_end_date/);
  assert.match(groups, /academic_years/);
  assert.match(groups, /unit_number/);
  assert.match(calendarGroups, /formatExamWeekLevelLabel/);
});

test("Exam Week includes every level sharing a start date even when end dates differ", () => {
  const { selectUpcomingExamWeekGroup } = loadCalendarGroupHelpers();
  const group = selectUpcomingExamWeekGroup([
    {
      id: "junior-3-unit-1",
      level_name: "Junior 3",
      start_date: "2026-10-19",
      end_date: "2026-10-22",
      unit_number: 1,
    },
    {
      id: "junior-4-unit-1",
      level_name: "Junior 4",
      start_date: "2026-10-19",
      end_date: "2026-10-23",
      unit_number: 1,
    },
    {
      id: "b1-unit-2",
      level_name: "B1",
      start_date: "2026-10-26",
      end_date: "2026-10-30",
      unit_number: 2,
    },
  ], "2026-10-15");

  assert.equal(group?.event_date, "2026-10-19");
  assert.equal(group?.end_date, "2026-10-23");
  assert.deepEqual(group?.items.map((item) => item.label), [
    "Junior 3 — Unit 1",
    "Junior 4 — Unit 1",
  ]);
});

test("Exam Week labels use configured units and never infer missing units", () => {
  const calendarGroups = read("lib/calendarGroups.ts");
  assert.match(calendarGroups, /formatExamWeekLevelLabel/);
  assert.match(calendarGroups, /Unit not specified/);
  assert.match(calendarGroups, /Number\.isInteger\(numericUnit\)/);
  assert.match(groups, /unit\.sort_order/);
  assert.match(groups, /level_name:/);
  assert.match(calendarGroups, /label: formatExamWeekLevelLabel/);
});

test("Exam Week formatting preserves one unit per level and marks missing configuration", () => {
  const { formatExamWeekLevelLabel } = loadCalendarGroupHelpers();
  assert.equal(formatExamWeekLevelLabel("Junior 1", 1), "Junior 1 — Unit 1");
  assert.equal(formatExamWeekLevelLabel("B1", 3), "B1 — Unit 3");
  assert.equal(formatExamWeekLevelLabel("C1", null), "C1 — Unit not specified");
  assert.equal(formatExamWeekLevelLabel("C2", ""), "C2 — Unit not specified");
});

test("Friday @ 6 events use the existing duty schedule and roll over after 19:00 Madrid time", () => {
  assert.match(groups, /friday_at_6_duties/);
  assert.match(groups, /selectUpcomingFridayAt6Group/);
  assert.match(groups, /Friday @ 6/);
  assert.match(groups, /18:00/);
  assert.match(groups, /19:00/);
  assert.match(groups, /getFridayAt6ResponsibilityLevelLabels/);
  assert.match(groups, /fridayAtSixHasEnded/);
  assert.match(groups, /b1_teacher_id/);
  assert.match(groups, /friday_exam_practice_sessions/);
  assert.match(groups, /title: "Cambridge Workshop"/);
  assert.match(groups, /Workshop`\.trim\(\)/);
  assert.match(groups, /namedActivities\.length > 0/);
  assert.match(groups, /assignEffectiveFridayTutorialDutyDates/);
});

test("B1 duty calendar items use 17:00–18:00 while general duty remains 18:00–19:00", () => {
  assert.match(groups, /getFridayTutorialTimeWindow/);
  assert.match(groups, /start_time: b1Window\.start_time/);
  assert.match(groups, /end_time: b1Window\.end_time/);
  assert.match(groups, /start_time: duty\.b1_teacher_id \? "17:00" : "18:00"/);
  assert.match(read("lib/fridayTutorials.ts"), /general: \{ start_time: "18:00", end_time: "19:00" \}/);
  assert.match(read("lib/fridayTutorials.ts"), /b1: \{ start_time: "17:00", end_time: "18:00" \}/);
});

test("School Calendar splits B1 rotation entries into B1 and General time windows", () => {
  assert.match(groups, /getFridayTutorialCalendarItems/);
  assert.match(groups, /label: "B1 Tutorial"/);
  assert.match(groups, /"General Tutorial — Junior 4–Teens 1"/);
  assert.match(groups, /appendGeneralDutyTeacher/);
  assert.match(groups, /id: `\$\{row\.id\}-b1`/);
  assert.match(groups, /id: `\$\{row\.id\}-general`/);
  assert.match(read("lib/fridayTutorialRotation.ts"), /start_time: isB1Session \? "17:00" : "18:00"/);
  assert.match(read("lib/fridayTutorialRotation.ts"), /end_time: isB1Session \? "18:00" : "19:00"/);
});

test("A named Cambridge activity takes precedence over generic Friday @ 6 duty text", () => {
  assert.match(groups, /if \(namedActivities\.length > 0\)/);
  assert.match(groups, /level_name/);
  assert.match(groups, /activity_type/);
  assert.match(groups, /label: `\$\{String\(activity\.level_name/);
  assert.doesNotMatch(groups, /duty\.note/);
  assert.match(teacherAgenda, /item\.items\.map/);
  assert.match(adminDashboard, /event\.items\.map/);
});

test("Friday Tutorials and Friday @ 6 remain separate groups even when dates match", () => {
  assert.match(groups, /kind: "friday_tutorial"/);
  assert.match(groups, /kind: "friday_at_6"/);
  assert.match(teacherAgenda, /\.\.\.calendarGroups/);
  assert.match(adminDashboard, /\.\.\.calendarGroups/);
  assert.match(schoolCalendar, /group\.kind === "exam_week" \? "Exam Week" : group\.kind === "friday_at_6" \? "Friday @ 6"/);
});

test("Calendar groups use an authenticated no-store server route for Admins and Teachers", () => {
  assert.match(route, /supabaseAdmin\.auth\.getUser/);
  assert.match(route, /profile\?\.role !== "admin" && profile\?\.role !== "teacher"/);
  assert.match(route, /loadUpcomingCalendarGroups/);
  assert.match(route, /Cache-Control.*no-store/);
  assert.match(teacherCalendar, /fetch\("\/api\/calendar\/upcoming-groups"/);
  assert.match(teacherCalendar, /cache: "no-store"/);
});

test("Teacher Dashboard, Admin Dashboard, and School Calendar render both grouped event categories", () => {
  assert.match(teacherAgenda, /getUpcomingCalendarGroups/);
  assert.match(teacherAgenda, /item\.items\.map/);
  assert.match(adminDashboard, /getUpcomingCalendarGroups/);
  assert.match(adminDashboard, /admin-dashboard-calendar-group-items/);
  assert.match(schoolCalendar, /\/api\/calendar\/upcoming-groups/);
  assert.match(schoolCalendar, /Friday Tutorials and Exam Week/);
});

test("Empty schedules remain empty and existing calendar events are preserved", () => {
  assert.match(groups, /return null/);
  assert.match(teacherAgenda, /const nextClosure = getNextTeacherSchoolClosure\(closures\)/);
  assert.match(teacherAgenda, /const dashboardCalendarEvents = filterTeacherDashboardCalendarEvents/);
  assert.match(teacherAgenda, /nextClosure \? \[nextClosure\] : \[\]/);
  assert.match(teacherAgenda, /\.\.\.calendarGroups/);
  assert.match(adminDashboard, /dashboardCalendarEvents, \.\.\.calendarGroups/);
  assert.match(teacherAgenda, /visibleEvents/);
});

test("Admin and Teacher dashboard calendars expose all events through contained scrolling", () => {
  assert.match(adminDashboard, /dashboardCalendarEvents, \.\.\.calendarGroups/);
  assert.match(teacherAgenda, /const visibleEvents = events/);
  assert.match(styles, /\.admin-dashboard-event-list[\s\S]*max-height: 420px[\s\S]*overflow-y: auto/);
  assert.match(styles, /\.teacher-dashboard-event-list[\s\S]*max-height: 430px[\s\S]*overflow-y: auto/);
  assert.match(styles, /overscroll-behavior: contain/);
  assert.match(styles, /scrollbar-gutter: stable/);
  assert.match(styles, /scrollbar-color:/);
  assert.match(styles, /\.teacher-dashboard-calendar \.teacher-dashboard-event-list[\s\S]*overflow-y: auto/);
  assert.doesNotMatch(styles, /scrollbar-width:\s*none/);
  assert.match(styles, /@media \(max-width: 640px\)[\s\S]*100svh/);
});
