import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const workflowRoute = readFileSync(
  new URL("../app/api/admin/friday-tutorials/workflow/route.ts", import.meta.url),
  "utf8"
);
const fridayTutorials = readFileSync(
  new URL("../lib/fridayTutorials.ts", import.meta.url),
  "utf8"
);
const adminPage = readFileSync(new URL("../app/admin/page.tsx", import.meta.url), "utf8");

test("Admin reminder runs Monday through Friday Madrid time and uses the next non-empty list", () => {
  assert.match(workflowRoute, /weekday === 0 \|\| weekday === 6/);
  assert.match(workflowRoute, /calculateUpcomingFridayTutorials/);
  assert.match(workflowRoute, /entry\.session_date >= today/);
  assert.match(workflowRoute, /friday_tutorial_session_students/);
  assert.match(workflowRoute, /friday_tutorial_students/);
  assert.match(workflowRoute, /approval_status.*approved/);
  assert.match(workflowRoute, /if \(list\.length === 0\) return \{ show: false/);
});

test("Reminder remains until every required weekly status is complete", () => {
  assert.match(workflowRoute, /whatsapp_sent_status === "yes"/);
  assert.match(workflowRoute, /parent_confirmed_status === "no"/);
  assert.match(workflowRoute, /parent_confirmed_status === "yes"/);
  assert.match(workflowRoute, /material_received_status === "yes"/);
  assert.match(workflowRoute, /student_attended_status === "yes"/);
  assert.match(workflowRoute, /student_attended_status === "no"/);
  assert.match(workflowRoute, /parent_confirmed_status === "no" \|\|/);
  assert.match(workflowRoute, /show: complete < list\.length/);
  assert.match(adminPage, /fridayTutorialReminder\?\.show/);
  assert.match(adminPage, /Open Friday Tutorials/);
  assert.match(adminPage, /Teacher material is required when parents confirm/);
});

test("Admin completion card opens the specific incomplete Friday Tutorial list", () => {
  assert.match(adminPage, /session_date=\$\{encodeURIComponent\(/);
  assert.match(adminPage, /tutorial_group=\$\{encodeURIComponent\(/);
  const fridayTutorialPage = readFileSync(
    new URL("../app/admin/friday-tutorials/page.tsx", import.meta.url),
    "utf8"
  );
  assert.match(fridayTutorialPage, /params\.get\("session_date"\)/);
  assert.match(fridayTutorialPage, /params\.get\("tutorial_group"\)/);
  assert.match(fridayTutorialPage, /if \(requestedExists\) return nextKey/);
  assert.match(fridayTutorialPage, /\[requestedSessionKey, settings, upcomingTutorials\]/);
});

test("Parent refusal does not require teacher material", () => {
  assert.match(
    workflowRoute,
    /row\.whatsapp_sent_status === "yes"[\s\S]*row\.parent_confirmed_status === "no"/
  );
  assert.match(
    workflowRoute,
    /row\.parent_confirmed_status === "yes"[\s\S]*row\.material_received_status === "yes"/
  );
});

test("Parent confirmation notifies only the recommending Young Learner teacher", () => {
  assert.match(workflowRoute, /student_type !== "young_learner"/);
  assert.match(workflowRoute, /tutorialStudent\.teacher_id/);
  assert.match(workflowRoute, /updates\.parent_confirmed_status === "yes"/);
  assert.match(workflowRoute, /parent_confirmed_status\.is\.null/);
  assert.match(workflowRoute, /prepare activities for the student and send them to Admin as soon as possible\./);
  assert.match(workflowRoute, /friday-tutorial-parent-confirmed/);
  assert.match(workflowRoute, /select\("id, class_name, days, start_time, end_time, level_id"\)/);
  assert.match(workflowRoute, /classRow\?\.class_name/);
});

test("Notification retries are idempotent and do not create duplicates", () => {
  assert.match(workflowRoute, /\.eq\("receiver_id", tutorialStudent\.teacher_id\)/);
  assert.match(workflowRoute, /some\(\(message\) => String\(message\.message \|\| ""\)\.includes\(marker\)\)/);
  assert.match(workflowRoute, /includes\(marker\)/);
  assert.match(workflowRoute, /return false;/);
});

test("Admin updates are server-authorized and limited to existing status fields", () => {
  assert.match(workflowRoute, /requireExamBankAdmin\(request\)/);
  assert.match(workflowRoute, /STATUS_FIELDS/);
  assert.match(workflowRoute, /unsupported fields/);
  assert.match(workflowRoute, /friday_tutorial_session_students/);
});

test("the browser update helper uses the protected workflow endpoint", () => {
  assert.match(fridayTutorials, /fetch\("\/api\/admin\/friday-tutorials\/workflow"/);
  assert.match(fridayTutorials, /session_student_id: id/);
  assert.match(fridayTutorials, /Authorization: `Bearer \$\{token\}`/);
});

test("B1 rows remain excluded from teacher notifications", () => {
  assert.match(workflowRoute, /student_type !== "young_learner"/);
  assert.doesNotMatch(workflowRoute, /student_type === "b1"/);
});

test("B1 weekly-register rows use the earlier B1 duty slot", () => {
  assert.match(fridayTutorials, /duty_type: timeWindow\.duty_type/);
  assert.match(fridayTutorials, /getFridayTutorialTimeWindowForLevel\(/);
  assert.match(fridayTutorials, /normalizeLevelName\(levelName\) === "B1"/);
  assert.match(fridayTutorials, /FRIDAY_AT_6_DUTY_TYPES\.B1/);
  assert.match(fridayTutorials, /start_time: timeWindow\.start_time/);
  assert.match(fridayTutorials, /end_time: timeWindow\.end_time/);
});

test("Friday Tutorial weekly rows are grouped by level in the agreed order", () => {
  const fridayTutorialPage = readFileSync(
    new URL("../app/admin/friday-tutorials/page.tsx", import.meta.url),
    "utf8"
  );
  const levelOrder = [
    "KIDS 2",
    "JUNIOR 1",
    "JUNIOR 2",
    "JUNIOR 3",
    "JUNIOR 4",
    "TEENS 1",
    "B1",
    "B2",
    "C1",
  ];
  const orderStart = fridayTutorialPage.indexOf("const FRIDAY_TUTORIAL_LEVEL_ORDER");
  const orderEnd = fridayTutorialPage.indexOf("] as const;", orderStart);
  const orderBlock = fridayTutorialPage.slice(orderStart, orderEnd);
  let previousIndex = -1;

  for (const level of levelOrder) {
    const index = orderBlock.indexOf(`\"${level}\"`);
    assert.ok(index > previousIndex, `${level} should follow the previous level`);
    previousIndex = index;
  }

  assert.match(fridayTutorialPage, /setRegisterRows\(sortFridayTutorialRegisterRows\(rows\)\)/);
  assert.match(fridayTutorialPage, /student_name.*localeCompare/);
});
