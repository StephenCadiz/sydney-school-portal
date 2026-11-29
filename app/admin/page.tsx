"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

import AdminLayout, { type AdminMonitoringSummary } from "../components/layout/AdminLayout";
import TeacherWorkingDayPanel from "../components/teacher/TeacherWorkingDayPanel";
import { getAdminClasses } from "../../lib/adminClasses";
import { getTeachers } from "../../lib/adminTeachers";
import { getUnreviewedFollowUpsForAdmin } from "../../lib/followUps";
import {
  filterTeacherDashboardCalendarEvents,
  getUpcomingCalendarGroups,
  getUpcomingTeacherCalendarEvents,
} from "../../lib/teacherCalendar";
import { supabase } from "../../lib/supabase";
import { getCurrentAcademicYear } from "../../lib/academicYears";
import { resolveCurrentStudentClass } from "../../lib/academicYearRules";
import { type SchoolClosure } from "../../lib/schoolClosures";
import { isRocioRestrictedAdmin } from "../../lib/adminAccess";

type IconName =
  | "classes"
  | "teachers"
  | "cambridge"
  | "youngLearners"
  | "homework"
  | "addClass"
  | "addUsers"
  | "announcements"
  | "calendar"
  | "followUps"
  | "attendance"
  | "envelope"
  | "chevron";

const quickActions = [
  {
    label: "Add Class",
    href: "/admin/classes",
    description: "Create and schedule a new class.",
    icon: "addClass" as IconName,
  },
  {
    label: "Add Users",
    href: "/admin/add-users",
    description: "Add students, teachers or staff.",
    icon: "addUsers" as IconName,
  },
  {
    label: "Assigned Exams",
    href: "/admin/exam-bank/assignments",
    description:
      "Manage Cambridge weekly homework by level, course type, release date and due date.",
    icon: "homework" as IconName,
  },
  {
    label: "Announcements",
    href: "/admin/announcements",
    description: "Send an announcement to a selected audience.",
    icon: "announcements" as IconName,
  },
];

function DashboardIcon({ name, size = 22 }: { name: IconName; size?: number }) {
  const commonProps = {
    "aria-hidden": true,
    width: size,
    height: size,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 2,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
  };

  switch (name) {
    case "classes":
    case "addClass":
      return (
        <svg {...commonProps}>
          <path d="M3 21h18" />
          <path d="M5 21V8l7-5 7 5v13" />
          <path d="M9 21v-7h6v7" />
          <path d="M9 10h.01" />
          <path d="M15 10h.01" />
        </svg>
      );
    case "teachers":
    case "youngLearners":
      return (
        <svg {...commonProps}>
          <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
          <circle cx="9" cy="7" r="4" />
          <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
          <path d="M16 3.13a4 4 0 0 1 0 7.75" />
        </svg>
      );
    case "cambridge":
      return (
        <svg {...commonProps}>
          <path d="m22 10-10-5-10 5 10 5 10-5Z" />
          <path d="M6 12v5c3 2 9 2 12 0v-5" />
          <path d="M22 10v6" />
        </svg>
      );
    case "homework":
      return (
        <svg {...commonProps}>
          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z" />
          <path d="M14 2v6h6" />
          <path d="M8 13h8" />
          <path d="M8 17h5" />
        </svg>
      );
    case "addUsers":
      return (
        <svg {...commonProps}>
          <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
          <circle cx="9" cy="7" r="4" />
          <path d="M19 8v6" />
          <path d="M22 11h-6" />
        </svg>
      );
    case "announcements":
      return (
        <svg {...commonProps}>
          <path d="m3 11 18-5v12L3 13v-2Z" />
          <path d="M11.6 16.8a3 3 0 1 1-5.8-1.6" />
        </svg>
      );
    case "calendar":
      return (
        <svg {...commonProps}>
          <rect x="3" y="4" width="18" height="18" rx="2" />
          <path d="M16 2v4" />
          <path d="M8 2v4" />
          <path d="M3 10h18" />
        </svg>
      );
    case "followUps":
      return (
        <svg {...commonProps}>
          <path d="M9 11l3 3L22 4" />
          <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" />
        </svg>
      );
    case "attendance":
      return (
        <svg {...commonProps}>
          <path d="M9 11l2 2 4-4" />
          <path d="M9 17h6" />
          <rect x="5" y="3" width="14" height="18" rx="2" />
          <path d="M9 3V2h6v1" />
        </svg>
      );
    case "envelope":
      return (
        <svg {...commonProps}>
          <rect width="20" height="16" x="2" y="4" rx="2" />
          <path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" />
        </svg>
      );
    case "chevron":
      return (
        <svg {...commonProps}>
          <path d="m9 18 6-6-6-6" />
        </svg>
      );
    default:
      return null;
  }
}

function formatDate(value?: string | null) {
  if (!value) return "-";

  return new Date(`${value}T00:00:00`).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
  });
}

function formatDay(value?: string | null) {
  if (!value) return "";

  return new Date(`${value}T00:00:00`).toLocaleDateString("en-GB", {
    weekday: "long",
  });
}

function formatTime(startTime?: string | null, endTime?: string | null) {
  const start = startTime ? startTime.slice(0, 5) : "";
  const end = endTime ? endTime.slice(0, 5) : "";

  if (!start && !end) return "All day";
  if (!end || start === end) return start;

  return `${start} - ${end}`;
}

function getPreview(value?: string | null) {
  if (!value) return "";

  return value.length > 110 ? `${value.slice(0, 110).trim()}...` : value;
}

function StatItem({
  label,
  value,
  icon,
  active = false,
  onClick,
}: {
  label: string;
  value: number | string;
  icon: IconName;
  active?: boolean;
  onClick?: () => void;
}) {
  const interactive = Boolean(onClick);

  return (
    <article
      className={`admin-dashboard-kpi-card ${active ? "is-active" : ""}`}
    >
      <div className="admin-dashboard-kpi-icon">
        <DashboardIcon name={icon} />
      </div>

      <div className="admin-dashboard-kpi-body">
        <div className="admin-dashboard-kpi-label">{label}</div>
        <div className="admin-dashboard-kpi-value">{value}</div>
      </div>

      {interactive && (
        <button
          type="button"
          className="admin-dashboard-kpi-action"
          onClick={onClick}
          aria-expanded={active}
        >
          {active ? "Hide breakdown" : "View breakdown"}
          <DashboardIcon name="chevron" size={16} />
        </button>
      )}
    </article>
  );
}

function buildStudentOverview(
  studentProfiles: any[],
  enrolments: any[],
  youngLearnersData: any[],
  classes: any[],
  levels: any[],
  currentAcademicYearId: string
) {
  const cambridgeLevels = ["B1", "B2", "C1", "C2"];
  const studentIds = new Set(studentProfiles.map((student) => student.id));
  const countedStudentIds = new Set<string>();
  const countedYoungLearnerIds = new Set<string>();
  const cambridgeByLevel: Record<string, number> = {
    B1: 0,
    B2: 0,
    C1: 0,
    C2: 0,
  };
  const youngLearnersByLevel: Record<string, number> = {};
  let cambridgeStudents = 0;
  let youngLearners = 0;

  const enrolmentsByStudent = new Map<string, any[]>();
  for (const enrolment of enrolments) {
    const studentId = String(enrolment.student_id || "");
    if (!studentIds.has(studentId)) continue;
    enrolmentsByStudent.set(studentId, [
      ...(enrolmentsByStudent.get(studentId) || []),
      enrolment,
    ]);
  }

  for (const [studentId, studentEnrolments] of enrolmentsByStudent) {
    if (countedStudentIds.has(studentId)) continue;

    const enrolledClasses = studentEnrolments.flatMap((enrolment) => {
      const classroom = classes.find((item) => item.id === enrolment.class_id);
      return classroom ? [classroom] : [];
    });
    const classroom =
      resolveCurrentStudentClass(enrolledClasses, currentAcademicYearId)
        .classroom || enrolledClasses[0];

    if (!classroom) continue;

    countedStudentIds.add(studentId);

    const level = levels.find((item) => item.id === classroom.level_id);
    const levelName = level?.name || "Level not set";
    const normalizedLevelName = String(levelName || "").trim().toUpperCase();

    if (classroom.is_cambridge === true) {
      cambridgeStudents += 1;

      if (cambridgeLevels.includes(normalizedLevelName)) {
        cambridgeByLevel[normalizedLevelName] += 1;
      }
    }
  }

  for (const youngLearner of youngLearnersData) {
    if (countedYoungLearnerIds.has(youngLearner.id)) continue;

    const classroom = classes.find(
      (item) => item.id === youngLearner.class_id
    );

    if (!classroom) continue;

    countedYoungLearnerIds.add(youngLearner.id);

    const level = levels.find((item) => item.id === classroom.level_id);
    const levelName = level?.name || "Level not set";

    youngLearners += 1;
    youngLearnersByLevel[levelName] =
      (youngLearnersByLevel[levelName] || 0) + 1;
  }

  return {
    cambridgeStudents,
    youngLearners,
    cambridgeByLevel,
    youngLearnersByLevel,
  };
}

function BreakdownList({
  type,
  cambridgeByLevel,
  youngLearnersByLevel,
  cambridgeTotal,
  youngLearnersTotal,
}: {
  type: "cambridge" | "youngLearners";
  cambridgeByLevel: Record<string, number>;
  youngLearnersByLevel: Record<string, number>;
  cambridgeTotal: number;
  youngLearnersTotal: number;
}) {
  const entries =
    type === "cambridge"
      ? ["B1", "B2", "C1", "C2"].map((level) => [
          level,
          cambridgeByLevel[level] || 0,
        ])
      : Object.entries(youngLearnersByLevel).sort(([first], [second]) =>
          first.localeCompare(second)
        );

  const emptyMessage =
    type === "cambridge"
      ? "No Cambridge students enrolled yet."
      : "No Young Learner students enrolled yet.";

  const total = type === "cambridge" ? cambridgeTotal : youngLearnersTotal;

  return (
    <div className="admin-dashboard-breakdown">
      <div className="admin-dashboard-breakdown-title">
        {type === "cambridge"
          ? "Cambridge level breakdown"
          : "Young Learner level breakdown"}
      </div>

      {total === 0 ? (
        <p className="admin-dashboard-empty-text">{emptyMessage}</p>
      ) : (
        <div className="admin-dashboard-breakdown-list">
          {entries.map(([level, count]) => (
            <div key={level} className="admin-dashboard-breakdown-row">
              <span>{level}</span>
              <strong>{count}</strong>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default function AdminDashboard() {
  const [unreviewedFollowUps, setUnreviewedFollowUps] = useState<any[]>([]);
  const [parentMeetingReminders, setParentMeetingReminders] = useState<any[]>([]);
  const [mockResultsAwaitingReview, setMockResultsAwaitingReview] = useState(0);
  const [calendarEvents, setCalendarEvents] = useState<any[]>([]);
  const [calendarGroups, setCalendarGroups] = useState<any[]>([]);
  const [schoolClosures, setSchoolClosures] = useState<SchoolClosure[]>([]);
  const [nextSchoolClosure, setNextSchoolClosure] =
    useState<SchoolClosure | null>(null);
  const [fridayTutorialReminder, setFridayTutorialReminder] = useState<any | null>(null);
  const [overview, setOverview] = useState({
    classes: 0,
    teachers: 0,
    cambridgeStudents: 0,
    youngLearners: 0,
    cambridgeByLevel: {
      B1: 0,
      B2: 0,
      C1: 0,
      C2: 0,
    } as Record<string, number>,
    youngLearnersByLevel: {} as Record<string, number>,
  });
  const [activeStudentBreakdown, setActiveStudentBreakdown] = useState<
    "cambridge" | "youngLearners" | ""
  >("");
  const [overviewError, setOverviewError] = useState(false);
  const [calendarError, setCalendarError] = useState(false);
  const [schoolCalendarError, setSchoolCalendarError] = useState(false);
  const [calendarLoading, setCalendarLoading] = useState(true);
  const [schoolCalendarLoading, setSchoolCalendarLoading] = useState(true);
  const [restrictedAdmin, setRestrictedAdmin] = useState<boolean | null>(null);

  useEffect(() => {
    async function loadDashboard() {
      let isRestricted: boolean | null = null;
      try {
        const {
          data: { session },
        } = await supabase.auth.getSession();
        const { data: profile } = session?.user?.id
          ? await supabase
              .from("profiles")
              .select("id, role")
              .eq("id", session.user.id)
              .maybeSingle()
          : { data: null };
        if (profile?.role === "admin" && profile.id) {
          isRestricted = isRocioRestrictedAdmin(profile.id);
          setRestrictedAdmin(isRestricted);
        }
      } catch {
        // AdminLayout performs the authoritative route check.
      }

      try {
        const {
          data: { session },
        } = await supabase.auth.getSession();

        if (session?.access_token && isRestricted === false) {
          const response = await fetch("/api/admin/mock-results?mode=count", {
            cache: "no-store",
            headers: {
              Authorization: `Bearer ${session.access_token}`,
            },
          });
          const payload = await response.json().catch(() => ({}));

          if (!response.ok) {
            throw new Error(payload.error || "Unable to load the review count.");
          }

          setMockResultsAwaitingReview(
            Math.max(0, Number(payload.awaiting_review) || 0)
          );
        }
      } catch (error) {
        console.error("Unable to load Mock Results awaiting review:", error);
      }

      try {
        const {
          data: { session },
        } = await supabase.auth.getSession();
        if (session?.access_token) {
          const response = await fetch("/api/admin/friday-tutorials/workflow", {
            cache: "no-store",
            headers: { Authorization: `Bearer ${session.access_token}` },
          });
          const payload = await response.json().catch(() => ({}));
          if (!response.ok) throw new Error(payload.error || "Unable to load Friday Tutorial reminder.");
          setFridayTutorialReminder(payload.show ? payload : null);
        }
      } catch (error) {
        console.error("Unable to load Friday Tutorial reminder:", error);
      }

      try {
        if (isRestricted === false) {
          const data = await getUnreviewedFollowUpsForAdmin();
          setUnreviewedFollowUps(data);

          const {
            data: { session },
          } = await supabase.auth.getSession();
          if (session?.access_token) {
            const response = await fetch("/api/admin/parent-meeting-notices", {
              cache: "no-store",
              headers: { Authorization: `Bearer ${session.access_token}` },
            });
            const payload = await response.json().catch(() => ({}));
            if (!response.ok) {
              throw new Error(
                payload.error || "Unable to load parent meeting reminders."
              );
            }
            setParentMeetingReminders(payload.meetings || []);
          }
        }
      } catch (error) {
        console.error("Unable to load unreviewed follow-ups:", error);
        setParentMeetingReminders([]);
      }

      const calendarSources = await Promise.allSettled([
        getUpcomingTeacherCalendarEvents(),
        getUpcomingCalendarGroups(),
      ]);
      const teacherEvents = calendarSources[0];
      const groupedEvents = calendarSources[1];
      if (teacherEvents.status === "fulfilled") {
        setCalendarEvents(teacherEvents.value);
      } else {
        console.error("Unable to load teacher calendar events:", teacherEvents.reason);
      }
      if (groupedEvents.status === "fulfilled") {
        setCalendarGroups(groupedEvents.value);
      } else {
        console.error(
          "Unable to load Friday Tutorial and Exam Week events:",
          groupedEvents.reason
        );
      }
      if (
        teacherEvents.status === "rejected" &&
        groupedEvents.status === "rejected"
      ) {
        setCalendarError(true);
      }
      setCalendarLoading(false);

      try {
        const {
          data: { session },
        } = await supabase.auth.getSession();
        if (!session?.access_token) throw new Error("Admin session unavailable.");
        const response = await fetch("/api/admin/school-closures/summary", {
          cache: "no-store",
          headers: { Authorization: `Bearer ${session.access_token}` },
        });
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) {
          throw new Error(payload.error || "Unable to load School Calendar.");
        }
        setSchoolClosures(
          Array.isArray(payload.closures)
            ? (payload.closures as SchoolClosure[])
            : []
        );
        setNextSchoolClosure((payload.next_closure as SchoolClosure | null) || null);
      } catch (error) {
        console.error("Unable to load School Calendar summary:", error);
        setSchoolCalendarError(true);
      } finally {
        setSchoolCalendarLoading(false);
      }

      try {
        const [classes, teachers, studentProfiles, currentAcademicYear] = await Promise.all([
          getAdminClasses(),
          getTeachers(),
          supabase
            .from("profiles")
            .select("id")
            .eq("role", "student"),
          getCurrentAcademicYear(),
        ]);

        if (studentProfiles.error) {
          throw studentProfiles.error;
        }

        const studentIds = (studentProfiles.data || []).map(
          (student) => student.id
        );

        const [enrolmentsResult, youngLearnersResult, levelsResult] =
          await Promise.all([
          studentIds.length > 0
            ? supabase
                .from("class_roster_profiles")
                .select("student_id, class_id")
                .in("student_id", studentIds)
            : { data: [], error: null },
          supabase
            .from("class_roster_young_learners")
            .select("id, class_id")
            .eq("active", true),
          supabase.from("levels").select("id, name"),
        ]);

        if (enrolmentsResult.error) {
          throw enrolmentsResult.error;
        }

        if (youngLearnersResult.error) {
          throw youngLearnersResult.error;
        }

        if (levelsResult.error) {
          throw levelsResult.error;
        }

        const studentOverview = buildStudentOverview(
          studentProfiles.data || [],
          enrolmentsResult.data || [],
          youngLearnersResult.data || [],
          classes,
          levelsResult.data || [],
          currentAcademicYear?.id || ""
        );

        setOverview({
          classes: classes.length,
          teachers: teachers.length,
          ...studentOverview,
        });
      } catch (error) {
        console.error("Unable to load admin overview:", error);
        setOverviewError(true);
      }
    }

    loadDashboard();
  }, []);

  const latestFollowUps = unreviewedFollowUps.slice(0, 3);
  const dashboardCalendarEvents = filterTeacherDashboardCalendarEvents(
    calendarEvents,
    schoolClosures
  );
  return (
    <AdminLayout>
      {(unreadMessageCount, attendanceAlertCount, monitoringSummary: AdminMonitoringSummary) => {
        const visibleAttendanceCount =
          attendanceAlertCount > 99 ? "99+" : String(attendanceAlertCount);

        return (
          <div className="admin-dashboard-page">
        {fridayTutorialReminder?.show && (
          <section className="admin-dashboard-alert-card admin-dashboard-friday-tutorial-alert" aria-labelledby="friday-tutorial-reminder-title">
            <div className="admin-dashboard-alert-header">
              <div>
                <h2 id="friday-tutorial-reminder-title">Friday Tutorial list requires completion</h2>
                <p>
                  Complete WhatsApp status and parent confirmation for all {fridayTutorialReminder.total_students} student{fridayTutorialReminder.total_students === 1 ? "" : "s"} on the {fridayTutorialReminder.session_date} weekly list. Teacher material is required when parents confirm.
                </p>
              </div>
              <Link
                href={
                  fridayTutorialReminder.session_date
                    ? `/admin/friday-tutorials?session_date=${encodeURIComponent(
                        String(fridayTutorialReminder.session_date)
                      )}&tutorial_group=${encodeURIComponent(
                        String(fridayTutorialReminder.tutorial_group || "")
                      )}`
                    : "/admin/friday-tutorials"
                }
                className="admin-dashboard-button"
              >
                Open Friday Tutorials
                <DashboardIcon name="chevron" size={16} />
              </Link>
            </div>
          </section>
        )}
        {restrictedAdmin === false && mockResultsAwaitingReview > 0 && (
          <section className="admin-dashboard-alert-card admin-dashboard-mock-review-alert">
            <div className="admin-dashboard-alert-header">
              <div>
                <h2>Mock Results Awaiting Review</h2>
                <p>
                  {mockResultsAwaitingReview} Mock Result
                  {mockResultsAwaitingReview === 1 ? " is" : "s are"} ready
                  for Admin review and publishing.
                </p>
              </div>

              <Link href="/admin/mock-results" className="admin-dashboard-button">
                Review Mock Results
                <DashboardIcon name="chevron" size={16} />
              </Link>
            </div>
          </section>
        )}

        {attendanceAlertCount > 0 && (
          <section className="admin-dashboard-alert-card admin-dashboard-attendance-alert">
            <div className="admin-dashboard-alert-header">
              <div>
                <div className="admin-dashboard-attendance-alert-title">
                  <DashboardIcon name="attendance" size={21} />
                  <h2>Attendance Alerts</h2>
                  <span aria-hidden="true">{visibleAttendanceCount}</span>
                </div>
                <p>
                  {attendanceAlertCount} attendance issue
                  {attendanceAlertCount === 1 ? " requires" : "s require"} Admin attention.
                </p>
              </div>

              <Link href="/admin/attendance" className="admin-dashboard-button">
                Review Attendance
                <DashboardIcon name="chevron" size={16} />
              </Link>
            </div>
          </section>
        )}

        {restrictedAdmin === false && monitoringSummary.feedbackCount > 0 && (
          <section className="admin-dashboard-alert-card admin-dashboard-monitoring-alert" aria-labelledby="monitoring-review-title">
            <div className="admin-dashboard-alert-header">
              <div>
                <div className="admin-dashboard-monitoring-alert-title">
                  <h2 id="monitoring-review-title">Student Monitoring requires review</h2>
                  <span aria-label={`${monitoringSummary.feedbackCount} feedback submissions awaiting review`}>{monitoringSummary.feedbackCount}</span>
                </div>
                <p>{monitoringSummary.feedbackCount} teacher feedback submission{monitoringSummary.feedbackCount === 1 ? "" : "s"} await an Admin outcome.</p>
              </div>
              <Link href="/admin/student-monitoring" className="admin-dashboard-button">Review feedback <DashboardIcon name="chevron" size={16} /></Link>
            </div>
            <div className="admin-dashboard-monitoring-feedback-list">
              {monitoringSummary.feedback.slice(0, 4).map((item) => (
                <div key={item.id} className="admin-dashboard-monitoring-feedback-item">
                  <strong>{item.student_name || "Student"}</strong>
                  <span>{item.class_name || "Class"} · {item.level_name || "Level"} · {item.teacher_name || "Teacher"} · {item.submitted_at ? new Date(item.submitted_at).toLocaleDateString("en-GB") : "Date unavailable"}</span>
                </div>
              ))}
            </div>
          </section>
        )}

        {restrictedAdmin === false && monitoringSummary.overdueCount > 0 && (
          <section className="admin-dashboard-alert-card admin-dashboard-monitoring-overdue-alert" aria-labelledby="monitoring-overdue-title">
            <div className="admin-dashboard-alert-header">
              <div>
                <h2 id="monitoring-overdue-title">Student Monitoring overdue</h2>
                <p>{monitoringSummary.overdueCount} teacher feedback task{monitoringSummary.overdueCount === 1 ? " is" : "s are"} overdue.</p>
              </div>
              <Link href="/admin/student-monitoring" className="admin-dashboard-button">Review monitoring <DashboardIcon name="chevron" size={16} /></Link>
            </div>
          </section>
        )}

        {restrictedAdmin !== null && (
          <TeacherWorkingDayPanel
            endpoint="/api/admin/staff-time/self"
            hideWhenUnavailable
          />
        )}

        {restrictedAdmin === false && unreviewedFollowUps.length > 0 && (
          <section className="admin-dashboard-alert-card">
            <div className="admin-dashboard-alert-header">
              <div>
                <h2>Follow Ups Requiring Review</h2>
                <p>
                  {unreviewedFollowUps.length} new follow-up
                  {unreviewedFollowUps.length === 1 ? "" : "s"} need admin
                  attention.
                </p>
              </div>

              <Link href="/admin/follow-ups" className="admin-dashboard-button">
                Open Follow Ups
                <DashboardIcon name="chevron" size={16} />
              </Link>
            </div>

            <div className="admin-dashboard-follow-up-list">
              {latestFollowUps.map((item) => (
                <div key={item.id} className="admin-dashboard-follow-up-item">
                  <strong>{item.title || "Follow up"}</strong>

                  <div>
                    {item.student_name || "Unknown student"} ·{" "}
                    {item.teacher_name || "Unknown teacher"}
                    {item.created_at && (
                      <>
                        {" "}
                        · {new Date(item.created_at).toLocaleDateString()}
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {restrictedAdmin === false && parentMeetingReminders.length > 0 && (
          <section
            className="admin-dashboard-alert-card"
            aria-labelledby="admin-parent-meeting-reminder-title"
          >
            <div className="admin-dashboard-alert-header">
              <div>
                <h2 id="admin-parent-meeting-reminder-title">
                  Parent meetings in the next 3 hours
                </h2>
                <p>
                  These accepted meetings are coming up soon. The assigned teacher
                  will also see a dashboard reminder.
                </p>
              </div>

              <Link href="/admin/follow-ups" className="admin-dashboard-button">
                Open Follow Ups
                <DashboardIcon name="chevron" size={16} />
              </Link>
            </div>

            <div className="admin-dashboard-follow-up-list">
              {parentMeetingReminders.map((meeting) => (
                <div key={meeting.id} className="admin-dashboard-follow-up-item">
                  <strong>{meeting.student_name}</strong>
                  <div>
                    {new Date(meeting.meeting_at).toLocaleString("en-GB", {
                      timeZone: "Europe/Madrid",
                      dateStyle: "full",
                      timeStyle: "short",
                    })}
                    {" · "}
                    {meeting.teacher_name}
                    {meeting.class_label ? ` · ${meeting.class_label}` : ""}
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        <section className="admin-dashboard-school-calendar" aria-labelledby="dashboard-school-calendar-title">
          <div className="admin-dashboard-school-calendar-icon" aria-hidden="true">
            <DashboardIcon name="calendar" size={22} />
          </div>
          <div className="admin-dashboard-school-calendar-copy">
            <span>Next School Closure</span>
            <h2 id="dashboard-school-calendar-title">
              {schoolCalendarLoading
                ? "Loading School Calendar…"
                : schoolCalendarError
                ? "School Calendar unavailable"
                : nextSchoolClosure?.name || "No upcoming closures"}
            </h2>
            {nextSchoolClosure && !schoolCalendarLoading && !schoolCalendarError && (
              <p>
                {nextSchoolClosure.start_date === nextSchoolClosure.end_date
                  ? formatDate(nextSchoolClosure.start_date)
                  : `${formatDate(nextSchoolClosure.start_date)} – ${formatDate(nextSchoolClosure.end_date)}`}
              </p>
            )}
          </div>
          {restrictedAdmin === false && (
            <Link href="/admin/school-calendar" className="admin-dashboard-secondary-link">
              Manage School Calendar
              <DashboardIcon name="chevron" size={16} />
            </Link>
          )}
        </section>

        <section className="admin-dashboard-main-grid">
          <div className="admin-dashboard-card admin-dashboard-calendar">
            <div className="admin-dashboard-card-header">
              <div>
                <h2>Teacher Calendar</h2>
                <p>Upcoming school-wide teacher events.</p>
              </div>

              {restrictedAdmin === false && (
                <Link
                  href="/admin/teacher-calendar"
                  className="admin-dashboard-secondary-link"
                >
                  Add Events to Calendar
                  <DashboardIcon name="chevron" size={16} />
                </Link>
              )}
            </div>

            {calendarLoading ? (
              <p className="admin-dashboard-empty-text">Loading teacher calendar…</p>
            ) : calendarError ? (
              <p className="admin-dashboard-error">
                Unable to load teacher calendar.
              </p>
            ) : dashboardCalendarEvents.length === 0 && calendarGroups.length === 0 ? (
              <p className="admin-dashboard-empty-text">
                No upcoming teacher events.
              </p>
            ) : (
              <div className="admin-dashboard-event-list">
                {[...dashboardCalendarEvents, ...calendarGroups]
                  .sort((left, right) => String(left.event_date).localeCompare(String(right.event_date)))
                  .map((event) => (
                  <article key={event.id} className="admin-dashboard-event">
                    <div className="admin-dashboard-event-date">
                      <span>{formatDate(event.event_date).split(" ")[0]}</span>
                      <strong>
                        {formatDate(event.event_date).split(" ")[1] || ""}
                      </strong>
                    </div>

                    <div className="admin-dashboard-event-content">
                      <div className="admin-dashboard-event-meta">
                        {formatDay(event.event_date)}
                        {" · "}
                        {formatTime(event.start_time, event.end_time)}
                      </div>

                      <h3>{event.title || "Untitled event"}</h3>

                      {"items" in event ? (
                        <>
                          <p>{event.description}{event.end_date !== event.event_date ? ` · ${formatDate(event.end_date)}` : ""}</p>
                          <ul className="admin-dashboard-calendar-group-items">
                            {event.items.map((item: any) => (
                              <li key={item.id}>
                                <span>{item.label}</span>
                                {(item.start_time || item.end_time) && (
                                  <small>{formatTime(item.start_time, item.end_time)}</small>
                                )}
                              </li>
                            ))}
                          </ul>
                        </>
                      ) : event.description && (
                        <p>{getPreview(event.description)}</p>
                      )}
                  </div>
                </article>
                  ))}
              </div>
            )}
          </div>

          <aside className="admin-dashboard-card admin-dashboard-quick-actions admin-dashboard-overview-actions">
            <section className="admin-dashboard-compact-overview" aria-label="Academy Overview">
              <div className="admin-dashboard-card-header">
                <div>
                  <h2>Academy Overview</h2>
                  <p>Current portal records.</p>
                </div>
                <span className="admin-dashboard-glass-label">Live</span>
              </div>

              {overviewError && (
                <p className="admin-dashboard-error">
                  Unable to load all overview counts.
                </p>
              )}

              <div className="admin-dashboard-kpi-grid">
                {restrictedAdmin === false && (
                  <>
                    <StatItem label="Classes" value={overview.classes} icon="classes" />
                    <StatItem label="Teachers" value={overview.teachers} icon="teachers" />
                  </>
                )}
                <StatItem
                  label="Cambridge Students"
                  value={overview.cambridgeStudents}
                  icon="cambridge"
                  active={activeStudentBreakdown === "cambridge"}
                  onClick={() => setActiveStudentBreakdown((current) => current === "cambridge" ? "" : "cambridge")}
                />
                <StatItem
                  label="Young Learners"
                  value={overview.youngLearners}
                  icon="youngLearners"
                  active={activeStudentBreakdown === "youngLearners"}
                  onClick={() => setActiveStudentBreakdown((current) => current === "youngLearners" ? "" : "youngLearners")}
                />
              </div>

              {activeStudentBreakdown && (
                <BreakdownList
                  type={activeStudentBreakdown}
                  cambridgeByLevel={overview.cambridgeByLevel}
                  youngLearnersByLevel={overview.youngLearnersByLevel}
                  cambridgeTotal={overview.cambridgeStudents}
                  youngLearnersTotal={overview.youngLearners}
                />
              )}

              <p className="admin-dashboard-count-note">
                Counts are based on enrolled Cambridge students and active Young Learners.
              </p>
            </section>

            {restrictedAdmin === false && (
              <section className="admin-dashboard-quick-actions-section" aria-label="Quick Actions">
                <div className="admin-dashboard-card-header">
                  <div>
                    <h2>Quick Actions</h2>
                    <p>Common admin tasks.</p>
                  </div>
                </div>

                <div className="admin-dashboard-action-grid">
                  {quickActions.map((action) => (
                    <Link
                      key={action.href}
                      href={action.href}
                      className="admin-dashboard-action-card"
                      aria-label={`${action.label}: ${action.description}`}
                    >
                      <span className="admin-dashboard-action-icon">
                        <DashboardIcon name={action.icon} />
                      </span>
                      <span className="admin-dashboard-action-copy">
                        <strong>{action.label}</strong>
                        <span>{action.description}</span>
                      </span>
                      <span className="admin-dashboard-action-arrow">
                        <DashboardIcon name="chevron" size={17} />
                      </span>
                    </Link>
                  ))}
                </div>
              </section>
            )}
          </aside>
        </section>
          </div>
        );
      }}
    </AdminLayout>
  );
}
