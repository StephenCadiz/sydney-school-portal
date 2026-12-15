"use client";

import type { ReactNode } from "react";
import { useEffect, useMemo, useState } from "react";
import AdminLayout from "../../components/layout/AdminLayout";
import { getTeachers } from "../../../lib/adminTeachers";
import {
  CambridgeExamRecord,
  getExamPartLabel,
} from "../../../lib/cambridgeExamBank";
import {
  createFridayExamPracticeSession,
  deleteFridayAt6Duty,
  deleteFridayExamPracticeSession,
  getActivityOptionsForLevel,
  getFridayAt6Duties,
  getFridayExamPracticeSessions,
  isListeningActivity,
  saveFridayAt6Duty,
  updateFridayAt6Duty,
  updateFridayExamPracticeSession,
} from "../../../lib/fridayExamPractice";
import {
  FRIDAY_AT_6_DUTY_LABELS,
  FRIDAY_AT_6_DUTY_TYPES,
  getFridayTutorialSessionTypeForDate,
  getFridayTutorialRotationContext,
  getFridayTutorialTimeWindow,
  getTutorialGroupLabel,
  isB1FridayTutorialSession,
} from "../../../lib/fridayTutorials";
import { supabase } from "../../../lib/supabase";
import { formatClockTime } from "../../../lib/timeDisplay";

const levelOptions = ["B1", "B2", "C1", "C2"];

const inputStyle = {
  width: "100%",
  padding: "12px",
  border: "1px solid var(--ss-border)",
  borderRadius: "8px",
  fontSize: "15px",
  color: "#111827",
  background: "#ffffff",
  boxSizing: "border-box" as const,
};

const labelStyle = {
  display: "block" as const,
  marginBottom: "6px",
  color: "var(--ss-blue-dark)",
  fontWeight: 700,
};

const cardStyle = {
  background: "#ffffff",
  border: "1px solid var(--ss-border)",
  borderRadius: "14px",
  boxShadow: "0 8px 24px rgba(31,60,136,0.06)",
  padding: "24px",
} as const;

const primaryButtonStyle = {
  border: "none",
  borderRadius: "8px",
  background: "var(--ss-blue)",
  color: "#ffffff",
  padding: "11px 16px",
  cursor: "pointer",
  fontWeight: 700,
} as const;

function emptyExamForm() {
  return {
    session_date: "",
    start_time: "18:00",
    end_time: "19:00",
    level_name: "B1",
    activity_type: "Reading",
    exam_part: "",
    pdf_url: "",
    audio_url: "",
    key_url: "",
    cambridge_exam_part_id: "",
    note: "",
    active: true,
  };
}

function emptyDutyForm() {
  return {
    session_date: "",
    teacher_id: "",
    b1_teacher_id: "",
    note: "",
    active: true,
  };
}

function formatDate(date: string) {
  if (!date) return "-";

  return new Date(`${date}T00:00:00`).toLocaleDateString("en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

function getTodayDateMadrid() {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Madrid",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}

function getFridayForWeek(dateValue: string) {
  const date = new Date(`${dateValue}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return "";

  const weekday = date.getUTCDay();
  const daysUntilFriday = weekday <= 5 ? 5 - weekday : 6;
  date.setUTCDate(date.getUTCDate() + daysUntilFriday);
  return date.toISOString().slice(0, 10);
}

type DutyView = "current" | "previous" | "future";

function groupByDate(items: any[]) {
  return items.reduce<Record<string, any[]>>((groups, item) => {
    const date = item.session_date || "No date";

    return {
      ...groups,
      [date]: [...(groups[date] || []), item],
    };
  }, {});
}

function getTeacherName(teacher: any) {
  return `${teacher?.first_name || ""} ${teacher?.last_name || ""}`.trim() ||
    teacher?.email ||
    "Unnamed teacher";
}

function LinkButton({
  href,
  children,
}: {
  href: string;
  children: ReactNode;
}) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="friday-six-planned-resource"
    >
      {children}
    </a>
  );
}

export default function FridayAt6Page() {
  const [sessions, setSessions] = useState<any[]>([]);
  const [duties, setDuties] = useState<any[]>([]);
  const [dutyView, setDutyView] = useState<DutyView>("current");
  const [selectedDutyDate, setSelectedDutyDate] = useState("");
  const [teachers, setTeachers] = useState<any[]>([]);
  const [tutorialSettings, setTutorialSettings] = useState<any | null>(null);
  const [rotationClosures, setRotationClosures] = useState<any[]>([]);
  const [examForm, setExamForm] = useState(emptyExamForm());
  const [dutyForm, setDutyForm] = useState(emptyDutyForm());
  const [editingExamId, setEditingExamId] = useState("");
  const [editingDutyId, setEditingDutyId] = useState("");
  const [loading, setLoading] = useState(true);
  const [savingExam, setSavingExam] = useState(false);
  const [savingDuty, setSavingDuty] = useState(false);
  const [deletingDutyId, setDeletingDutyId] = useState("");
  const [message, setMessage] = useState("");
  const [examBankExams, setExamBankExams] = useState<CambridgeExamRecord[]>([]);
  const [selectedExamId, setSelectedExamId] = useState("");
  const [loadingExamBank, setLoadingExamBank] = useState(false);
  const [pendingExamDelete, setPendingExamDelete] = useState<{
    id: string;
    linkedResultSheetCount: number;
  } | null>(null);
  const [deletingLinkedResults, setDeletingLinkedResults] = useState(false);

  const activityOptions = getActivityOptionsForLevel(examForm.level_name);
  const isListening = isListeningActivity(examForm.activity_type);
  const groupedSessions = useMemo(() => groupByDate(sessions), [sessions]);
  const orderedSessionDates = Object.keys(groupedSessions).sort((first, second) =>
    first.localeCompare(second)
  );
  const todayDate = getTodayDateMadrid();
  const currentWeekFriday = getFridayForWeek(todayDate);
  const currentWeekDuties = useMemo(
    () =>
      duties.filter(
        (duty) => String(duty.effective_session_date || "") === currentWeekFriday
      ),
    [currentWeekFriday, duties]
  );
  const previousDuties = useMemo(
    () =>
      duties
        .filter(
          (duty) => String(duty.effective_session_date || "") < currentWeekFriday
        )
        .sort((first, second) =>
          String(second.effective_session_date || "").localeCompare(
            String(first.effective_session_date || "")
          )
        ),
    [currentWeekFriday, duties]
  );
  const futureDuties = useMemo(
    () =>
      duties
        .filter(
          (duty) => String(duty.effective_session_date || "") > currentWeekFriday
        )
        .sort((first, second) =>
          String(first.effective_session_date || "").localeCompare(
            String(second.effective_session_date || "")
          )
        ),
    [currentWeekFriday, duties]
  );
  const dutyPool =
    dutyView === "previous"
      ? previousDuties
      : dutyView === "future"
        ? futureDuties
        : currentWeekDuties;
  const dutyDates = Array.from(
    new Set(dutyPool.map((duty) => String(duty.effective_session_date || "")))
  );
  const activeDutyDate =
    dutyView === "current"
      ? currentWeekFriday
      : dutyDates.includes(selectedDutyDate)
        ? selectedDutyDate
        : dutyDates[0] || "";
  const visibleDuties =
    dutyView === "current"
      ? currentWeekDuties
      : dutyPool.filter(
          (duty) => String(duty.effective_session_date || "") === activeDutyDate
        );
  const dutySessionType = getFridayTutorialSessionTypeForDate(
    tutorialSettings,
    dutyForm.session_date,
    rotationClosures
  );
  const b1DutyRequired = isB1FridayTutorialSession(dutySessionType);

  async function loadPageData() {
    setLoading(true);
    setMessage("");

    try {
      const [sessionData, dutyData, teacherData, rotationData] = await Promise.all([
        getFridayExamPracticeSessions(),
        getFridayAt6Duties(),
        getTeachers(),
        getFridayTutorialRotationContext(),
      ]);

      setSessions(sessionData);
      setDuties(dutyData);
      setTeachers(teacherData);
      setTutorialSettings(rotationData.settings);
      setRotationClosures(rotationData.closures);
      return { ok: true, duties: dutyData };
    } catch (error: any) {
      console.error(error);
      setMessage(error?.message || "Unable to load Friday @ 6 planning data.");
      return { ok: false, duties: [] };
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadPageData();
  }, []);

  useEffect(() => {
    if (dutyView === "current") {
      setSelectedDutyDate(currentWeekFriday);
      return;
    }

    if (!dutyDates.includes(selectedDutyDate)) {
      setSelectedDutyDate(dutyDates[0] || "");
    }
  }, [currentWeekFriday, dutyDates, dutyView, selectedDutyDate]);

  useEffect(() => {
    let cancelled = false;

    async function loadExamBankOptions() {
      setLoadingExamBank(true);
      try {
        const {
          data: { session },
        } = await supabase.auth.getSession();
        if (!session?.access_token) {
          throw new Error("Your Admin session has expired.");
        }

        const response = await fetch(
          `/api/admin/exam-bank?status=active&level=${encodeURIComponent(
            examForm.level_name
          )}`,
          {
            headers: {
              Authorization: `Bearer ${session.access_token}`,
            },
          }
        );
        const result = await response.json();
        if (!response.ok) {
          throw new Error(result.error || "Unable to load Exam Bank options.");
        }

        if (!cancelled) {
          setExamBankExams(result.exams || []);
        }
      } catch (error) {
        if (!cancelled) {
          setExamBankExams([]);
          setMessage(
            error instanceof Error
              ? error.message
              : "Unable to load Exam Bank options."
          );
        }
      } finally {
        if (!cancelled) setLoadingExamBank(false);
      }
    }

    void loadExamBankOptions();
    return () => {
      cancelled = true;
    };
  }, [examForm.level_name]);

  function updateExamForm(field: string, value: any) {
    setExamForm((current) => {
      const next = {
        ...current,
        [field]: value,
      };

      if (field === "level_name") {
        const nextActivities = getActivityOptionsForLevel(value);

        next.activity_type = nextActivities.includes(current.activity_type)
          ? current.activity_type
          : nextActivities[0] || "";
        next.cambridge_exam_part_id = "";
        setSelectedExamId("");
      }

      if (field === "activity_type" && !isListeningActivity(value)) {
        next.audio_url = "";
      }

      return next;
    });
  }

  function updateDutyForm(field: string, value: any) {
    setDutyForm((current) => {
      const next = {
        ...current,
        [field]: value,
      };

      if (
        field === "session_date" &&
        !isB1FridayTutorialSession(
          getFridayTutorialSessionTypeForDate(
            tutorialSettings,
            value,
            rotationClosures
          )
        )
      ) {
        next.b1_teacher_id = "";
      }

      return next;
    });
  }

  function resetExamForm() {
    setExamForm(emptyExamForm());
    setEditingExamId("");
    setSelectedExamId("");
  }

  function resetDutyForm() {
    setDutyForm(emptyDutyForm());
    setEditingDutyId("");
  }

  function selectDutyView(nextView: DutyView) {
    const nextPool =
      nextView === "previous"
        ? previousDuties
        : nextView === "future"
          ? futureDuties
          : currentWeekDuties;
    const nextDates = Array.from(
      new Set(nextPool.map((duty) => String(duty.effective_session_date || "")))
    );

    setDutyView(nextView);
    setSelectedDutyDate(
      nextView === "current" ? currentWeekFriday : nextDates[0] || ""
    );
  }

  function editExamSession(item: any) {
    setEditingExamId(item.id);
    setExamForm({
      session_date: item.session_date || "",
      start_time: formatClockTime(item.start_time, "18:00"),
      end_time: formatClockTime(item.end_time, "19:00"),
      level_name: item.level_name || "B1",
      activity_type: item.activity_type || "Reading",
      exam_part: item.exam_part || "",
      pdf_url: item.pdf_url || "",
      audio_url: item.audio_url || "",
      key_url: item.key_url || "",
      cambridge_exam_part_id: item.cambridge_exam_part_id || "",
      note: item.note || "",
      active: item.active !== false,
    });
    setSelectedExamId(item.exam_bank?.exam_id || "");
    setMessage("");
  }

  const selectedExam =
    examBankExams.find((exam) => exam.id === selectedExamId) || null;

  function editDuty(item: any) {
    setEditingDutyId(item.id);
    setDutyForm({
      session_date: item.session_date || "",
      teacher_id: item.teacher_id || "",
      b1_teacher_id: item.b1_teacher_id || "",
      note: item.note || "",
      active: item.active !== false,
    });
    setMessage("");
  }

  async function saveExamSession(event: React.FormEvent) {
    event.preventDefault();
    setSavingExam(true);
    setMessage("");

    try {
      if (editingExamId) {
        await updateFridayExamPracticeSession(editingExamId, examForm);
        setMessage("Exam practice activity updated.");
      } else {
        await createFridayExamPracticeSession(examForm);
        setMessage("Exam practice activity saved.");
      }

      resetExamForm();
      await loadPageData();
    } catch (error: any) {
      console.error(error);
      setMessage(error?.message || "Unable to save exam practice activity.");
    } finally {
      setSavingExam(false);
    }
  }

  async function saveDuty(event: React.FormEvent) {
    event.preventDefault();
    setSavingDuty(true);
    setMessage("");

    try {
      if (!dutySessionType) {
        throw new Error(
          "Choose a Friday from the current Friday Tutorial rotation."
        );
      }

      if (b1DutyRequired && !dutyForm.b1_teacher_id) {
        throw new Error("Please choose the B1 Tutorial Duty teacher.");
      }

      const dutyPayload = {
        ...dutyForm,
        b1_teacher_id: b1DutyRequired ? dutyForm.b1_teacher_id : null,
      };

      if (editingDutyId) {
        await updateFridayAt6Duty(editingDutyId, dutyPayload);
        setMessage("Friday @ 6 duties updated.");
      } else {
        await saveFridayAt6Duty(dutyPayload);
        setMessage("Friday @ 6 duties saved.");
      }

      resetDutyForm();
      await loadPageData();
    } catch (error: any) {
      console.error(error);
      setMessage(error?.message || "Unable to save Friday @ 6 duties.");
    } finally {
      setSavingDuty(false);
    }
  }

  async function removeExamSession(id: string) {
    if (!confirm("Delete this exam practice activity?")) return;

    setMessage("");

    try {
      const result = await deleteFridayExamPracticeSession(id);
      if (!result.deleted) {
        setPendingExamDelete({
          id,
          linkedResultSheetCount: result.linked_result_sheet_count,
        });
        return;
      }

      await loadPageData();
      setMessage("Exam practice activity deleted.");
    } catch (error: any) {
      console.error(error);
      setMessage(error?.message || "Unable to delete exam practice activity.");
    }
  }

  async function confirmExamDeleteWithResults() {
    if (!pendingExamDelete) return;

    setDeletingLinkedResults(true);
    setMessage("");

    try {
      const result = await deleteFridayExamPracticeSession(
        pendingExamDelete.id,
        true
      );
      if (!result.deleted) {
        throw new Error("Unable to confirm deletion of submitted results.");
      }

      setPendingExamDelete(null);
      await loadPageData();
      setMessage(
        "Exam practice activity and its submitted result sheets and student results were permanently deleted."
      );
    } catch (error: any) {
      console.error(error);
      setMessage(error?.message || "Unable to delete exam practice activity.");
    } finally {
      setDeletingLinkedResults(false);
    }
  }

  async function removeDuty(duty: any) {
    if (deletingDutyId) return;

    const assignedTeachers = [duty.teacher_name, duty.b1_teacher_name]
      .filter((name) => name && name !== "Not required" && name !== "Not assigned")
      .join(" and ");
    const teacherSummary = assignedTeachers || "no named teachers";
    if (
      !confirm(
        `Delete the tutorial duty for ${formatDate(
          duty.effective_session_date || duty.session_date
        )}? Assigned teachers: ${teacherSummary}.`
      )
    ) {
      return;
    }

    setDeletingDutyId(duty.id);
    setMessage("");

    try {
      const result = await deleteFridayAt6Duty(duty.id);
      const refreshed = await loadPageData();
      if (!refreshed.ok) return;

      const rowStillExists = refreshed.duties.some((item) => item.id === duty.id);
      if (result.action === "deleted" && rowStillExists) {
        throw new Error("The tutorial duty is still present after deletion.");
      }
      if (result.action === "general_removed" && !rowStillExists) {
        throw new Error("The B1 tutorial duty row could not be preserved.");
      }

      if (result.action === "general_removed") {
        setMessage("General duty removed; B1 duty preserved.");
      } else {
        setMessage("Tutorial duty deleted successfully.");
      }
    } catch (error: any) {
      console.error(error);
      setMessage(error?.message || "Unable to delete Friday @ 6 duties.");
    } finally {
      setDeletingDutyId("");
    }
  }

  return (
    <AdminLayout>
      <div style={{ maxWidth: "1120px" }}>
        <header style={{ marginBottom: "26px" }}>
          <h1 style={{ color: "var(--ss-blue-dark)", margin: "0 0 8px" }}>
            Friday @ 6
          </h1>
          <p style={{ color: "#4b5563", margin: 0 }}>
            Plan Friday exam practice activities and tutorial duties. B1
            Tutorial duty runs 17:00-18:00; General Tutorial duty runs
            18:00-19:00.
          </p>
        </header>

        {message && (
          <div
            style={{
              background: "var(--ss-blue-light)",
              border: "1px solid var(--ss-border)",
              borderRadius: "10px",
              color: "var(--ss-blue-dark)",
              padding: "12px 14px",
              marginBottom: "18px",
              whiteSpace: "pre-wrap",
            }}
          >
            {message}
          </div>
        )}

        {pendingExamDelete && (
          <div className="friday-six-delete-confirmation-backdrop">
            <section
              className="friday-six-delete-confirmation"
              role="alertdialog"
              aria-modal="true"
              aria-labelledby="friday-six-delete-confirmation-title"
              aria-describedby="friday-six-delete-confirmation-description"
            >
              <h2 id="friday-six-delete-confirmation-title">
                Delete activity and submitted results?
              </h2>
              <p id="friday-six-delete-confirmation-description">
                This activity has {pendingExamDelete.linkedResultSheetCount} submitted
                {" tutorial result"}
                {pendingExamDelete.linkedResultSheetCount === 1
                  ? " sheet"
                  : " sheets"}
                . Permanently deleting it will also delete all associated result
                sheets and student results. This cannot be undone.
              </p>
              <div className="friday-six-delete-confirmation-actions">
                <button
                  type="button"
                  onClick={() => setPendingExamDelete(null)}
                  disabled={deletingLinkedResults}
                  className="friday-six-delete-confirmation-cancel"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={confirmExamDeleteWithResults}
                  disabled={deletingLinkedResults}
                  className="friday-six-delete-confirmation-confirm"
                >
                  {deletingLinkedResults
                    ? "Deleting..."
                    : "Delete Activity and Results"}
                </button>
              </div>
            </section>
          </div>
        )}

        <section
          className="friday-weekly-panel friday-six-general-section"
          style={{ ...cardStyle, marginBottom: "26px" }}
        >
          <header className="friday-weekly-panel-header friday-six-general-header">
            <h2>Tutorial Duties</h2>
            <p>
              Assign General Tutorial Duty and, on Junior 4, Teens 1 and B1
              Fridays, a separate B1 Tutorial Duty teacher.
            </p>
          </header>

          <form
            className="friday-six-general-form"
            onSubmit={saveDuty}
          >
            <label>
              <span>Date</span>
              <input
                type="date"
                value={dutyForm.session_date}
                onChange={(event) =>
                  updateDutyForm("session_date", event.target.value)
                }
                required
              />
            </label>

            <div className="friday-six-duty-rotation" aria-live="polite">
              <span>Session rotation</span>
              <strong>
                {dutySessionType
                  ? getTutorialGroupLabel(dutySessionType)
                  : dutyForm.session_date
                    ? "Not in the current rotation"
                    : "Choose a Friday date"}
              </strong>
            </div>

            <div className="friday-six-duty-assignments">
              <label className="friday-six-duty-assignment">
                <span>
                  {FRIDAY_AT_6_DUTY_LABELS[FRIDAY_AT_6_DUTY_TYPES.GENERAL]}
                </span>
                <select
                  value={dutyForm.teacher_id}
                  onChange={(event) =>
                    updateDutyForm("teacher_id", event.target.value)
                  }
                  required
                >
                  <option value="">Select teacher</option>
                  {teachers.map((teacher) => (
                    <option key={teacher.id} value={teacher.id}>
                      {getTeacherName(teacher)}
                    </option>
                  ))}
                </select>
                <small>
                  {dutySessionType
                    ? b1DutyRequired
                      ? "Responsible for Junior 4 and Teens 1."
                      : "Responsible for Kids 2 and Junior 1-3."
                    : "Select a rotation Friday first."}
                </small>
              </label>

              <label
                className={`friday-six-duty-assignment ${
                  dutySessionType && !b1DutyRequired ? "is-not-required" : ""
                }`}
              >
                <span>
                  {FRIDAY_AT_6_DUTY_LABELS[FRIDAY_AT_6_DUTY_TYPES.B1]}
                </span>
                {b1DutyRequired ? (
                  <select
                    value={dutyForm.b1_teacher_id}
                    onChange={(event) =>
                      updateDutyForm("b1_teacher_id", event.target.value)
                    }
                    required
                  >
                    <option value="">Select teacher</option>
                    {teachers.map((teacher) => (
                      <option key={teacher.id} value={teacher.id}>
                        {getTeacherName(teacher)}
                      </option>
                    ))}
                  </select>
                ) : (
                  <span className="friday-six-duty-not-required">
                    {dutySessionType
                      ? "Not required this Friday"
                      : "Select a rotation Friday first"}
                  </span>
                )}
                <small>
                  {b1DutyRequired
                    ? "Responsible only for B1 students."
                    : dutySessionType
                      ? "B1 returns on the alternate Friday rotation."
                      : "Select a rotation Friday first."}
                </small>
              </label>
            </div>

            <label className="friday-six-duty-note">
              <span>Duty note</span>
              <input
                value={dutyForm.note}
                onChange={(event) => updateDutyForm("note", event.target.value)}
                placeholder="Optional duty note"
              />
            </label>

            <label className="friday-six-general-active">
              <input
                type="checkbox"
                checked={dutyForm.active}
                onChange={(event) =>
                  updateDutyForm("active", event.target.checked)
                }
              />
              Active
            </label>

            <div className="friday-six-general-form-actions">
              <button
                type="submit"
                disabled={savingDuty}
                className="friday-six-general-primary"
              >
                {savingDuty ? "Saving..." : "Save Duties"}
              </button>
              {editingDutyId && (
                <button
                  type="button"
                  onClick={resetDutyForm}
                  className="friday-six-general-secondary"
                >
                  Cancel Edit
                </button>
              )}
            </div>
          </form>

          <div
            style={{
              display: "flex",
              alignItems: "flex-end",
              justifyContent: "space-between",
              gap: "16px",
              flexWrap: "wrap",
              margin: "6px 0 18px",
              padding: "14px 16px",
              border: "1px solid var(--ss-border)",
              borderRadius: "12px",
              background: "var(--ss-blue-light)",
            }}
          >
            <div>
              <strong style={{ color: "var(--ss-blue-dark)" }}>
                Friday Tutorial duties
              </strong>
              <p style={{ margin: "4px 0 0", color: "#5d6b7d", fontSize: "14px" }}>
                Current week: {formatDate(currentWeekFriday)}. Choose another
                view to access previous or future duties.
              </p>
            </div>
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: "8px",
                flexWrap: "wrap",
                justifyContent: "flex-end",
              }}
            >
              {(
                [
                  ["current", "Current week"],
                  ["previous", "Previous duties"],
                  ["future", "Future duties"],
                ] as [DutyView, string][]
              ).map(([view, label]) => {
                const count =
                  view === "current"
                    ? currentWeekDuties.length
                    : view === "previous"
                      ? previousDuties.length
                      : futureDuties.length;
                const isActive = dutyView === view;

                return (
                  <button
                    key={view}
                    type="button"
                    onClick={() => selectDutyView(view)}
                    disabled={count === 0}
                    style={{
                      ...primaryButtonStyle,
                      background: isActive ? "var(--ss-blue)" : "#ffffff",
                      color: isActive ? "#ffffff" : "var(--ss-blue-dark)",
                      border: "1px solid var(--ss-border)",
                      opacity: count === 0 ? 0.55 : 1,
                      cursor: count === 0 ? "not-allowed" : "pointer",
                    }}
                  >
                    {label}
                  </button>
                );
              })}
              {dutyView !== "current" && dutyDates.length > 0 && (
                <select
                  aria-label={
                    dutyView === "previous"
                      ? "Previous Friday duty"
                      : "Future Friday duty"
                  }
                  value={activeDutyDate}
                  onChange={(event) => setSelectedDutyDate(event.target.value)}
                  style={{ ...inputStyle, width: "260px" }}
                >
                  {dutyDates.map((date) => (
                    <option key={date} value={date}>
                      {formatDate(date)}
                    </option>
                  ))}
                </select>
              )}
            </div>
          </div>

          {loading ? (
            <p className="friday-six-general-empty">Loading duties...</p>
          ) : visibleDuties.length === 0 ? (
            <p className="friday-six-general-empty">
              No Friday @ 6 duties are available for this view.
            </p>
          ) : (
            <div className="friday-weekly-table-scroll friday-six-general-register-scroll">
              <table
                className="friday-weekly-table friday-six-general-register"
                style={{ tableLayout: "auto" }}
              >
                <colgroup>
                  <col className="is-date" />
                  <col className="is-rotation" />
                  <col className="is-teacher" />
                  <col className="is-b1-teacher" />
                  <col className="is-note" />
                  <col className="is-time" />
                  <col className="is-status" />
                  <col className="is-actions" />
                </colgroup>
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Session Group</th>
                    <th>General Duty</th>
                    <th>B1 Duty</th>
                    <th>Note</th>
                    <th>Duty times</th>
                    <th>Status</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleDuties.map((duty) => {
                    const sessionType = getFridayTutorialSessionTypeForDate(
                      tutorialSettings,
                      duty.effective_session_date,
                      rotationClosures
                    );
                    const requiresB1Duty = isB1FridayTutorialSession(sessionType);

                    return (
                      <tr key={duty.id}>
                        <td>
                          {formatDate(duty.effective_session_date)}
                          {duty.deferred_by_school_closure && (
                            <small className="friday-six-deferred-duty">
                              Deferred from {formatDate(duty.original_session_date)}
                            </small>
                          )}
                        </td>
                        <td>{
                          sessionType
                            ? getTutorialGroupLabel(sessionType)
                            : "Rotation unavailable"
                        }</td>
                        <td className="friday-six-general-teacher">
                          {duty.teacher_name}
                        </td>
                        <td className="friday-six-general-teacher">
                          {!sessionType
                            ? "Rotation unavailable"
                            : requiresB1Duty
                              ? duty.b1_teacher_name
                              : "Not required"}
                        </td>
                        <td>{duty.note || "—"}</td>
                        <td
                          className="friday-six-general-time"
                          style={{ minWidth: "220px", whiteSpace: "normal" }}
                        >
                          <div
                            className="friday-six-time-stack"
                            style={{
                              display: "grid",
                              gap: "5px",
                              lineHeight: 1.25,
                            }}
                          >
                            {requiresB1Duty && (
                              <span style={{ display: "grid", gap: "1px" }}>
                                <strong>B1 Tutorial</strong>
                                <span style={{ whiteSpace: "nowrap" }}>
                                  {formatClockTime(getFridayTutorialTimeWindow(
                                    FRIDAY_AT_6_DUTY_TYPES.B1
                                  ).start_time)}
                                  –
                                  {formatClockTime(getFridayTutorialTimeWindow(
                                    FRIDAY_AT_6_DUTY_TYPES.B1
                                  ).end_time)}
                                </span>
                              </span>
                            )}
                            <span style={{ display: "grid", gap: "1px" }}>
                              <strong>General Tutorial</strong>
                              <span style={{ whiteSpace: "nowrap" }}>18:00–19:00</span>
                            </span>
                          </div>
                        </td>
                        <td>
                          <span
                            className={`friday-six-general-status ${
                              duty.active ? "is-active" : "is-inactive"
                            }`}
                          >
                            {duty.active ? "Active" : "Inactive"}
                          </span>
                        </td>
                        <td>
                          <div className="friday-six-general-row-actions">
                            <button
                              type="button"
                              onClick={() => editDuty(duty)}
                              className="friday-six-general-edit"
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => removeDuty(duty)}
                              disabled={deletingDutyId === duty.id}
                              className="friday-six-general-delete"
                            >
                              {deletingDutyId === duty.id ? "Deleting..." : "Delete"}
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section style={cardStyle}>
          <h2 style={{ color: "var(--ss-blue-dark)", margin: "0 0 6px" }}>
            Exam Practice Activities
          </h2>
          <p style={{ color: "#6b7280", margin: "0 0 20px" }}>
            Add one planned exam-practice activity per level and Friday date.
            B1 exam practice is scheduled independently and may be planned for
            any Friday.
          </p>

          <form
            onSubmit={saveExamSession}
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
              gap: "16px",
              alignItems: "end",
              marginBottom: "26px",
            }}
          >
            <label>
              <span style={labelStyle}>Date</span>
              <input
                type="date"
                value={examForm.session_date}
                onChange={(event) =>
                  updateExamForm("session_date", event.target.value)
                }
                style={inputStyle}
                required
              />
            </label>

            <label>
              <span style={labelStyle}>Madrid start time</span>
              <input
                type="time"
                value={examForm.start_time}
                onChange={(event) => updateExamForm("start_time", event.target.value)}
                style={inputStyle}
                required
              />
            </label>

            <label>
              <span style={labelStyle}>Madrid end time</span>
              <input
                type="time"
                value={examForm.end_time}
                onChange={(event) => updateExamForm("end_time", event.target.value)}
                style={inputStyle}
                required
              />
            </label>

            <label>
              <span style={labelStyle}>Level</span>
              <select
                value={examForm.level_name}
                onChange={(event) =>
                  updateExamForm("level_name", event.target.value)
                }
                style={inputStyle}
                required
              >
                {levelOptions.map((level) => (
                  <option key={level} value={level}>
                    {level}
                  </option>
                ))}
              </select>
            </label>

            <label>
              <span style={labelStyle}>Activity type</span>
              <select
                value={examForm.activity_type}
                onChange={(event) =>
                  updateExamForm("activity_type", event.target.value)
                }
                style={inputStyle}
                required
              >
                {activityOptions.map((activity) => (
                  <option key={activity} value={activity}>
                    {activity}
                  </option>
                ))}
              </select>
            </label>

            <label>
              <span style={labelStyle}>Exam Bank exam</span>
              <select
                value={selectedExamId}
                onChange={(event) => {
                  setSelectedExamId(event.target.value);
                  updateExamForm("cambridge_exam_part_id", "");
                }}
                style={inputStyle}
                disabled={loadingExamBank}
                required
              >
                <option value="">
                  {loadingExamBank ? "Loading exams..." : "Select exam"}
                </option>
                {examBankExams.map((exam) => (
                  <option key={exam.id} value={exam.id}>
                    Exam {exam.exam_number}
                    {exam.title ? ` — ${exam.title}` : ""}
                  </option>
                ))}
              </select>
            </label>

            <label>
              <span style={labelStyle}>Exact Exam Bank part</span>
              <select
                value={examForm.cambridge_exam_part_id}
                onChange={(event) =>
                  updateExamForm(
                    "cambridge_exam_part_id",
                    event.target.value
                  )
                }
                style={inputStyle}
                disabled={!selectedExam}
                required
              >
                <option value="">Select part</option>
                {(selectedExam?.parts || [])
                  .filter((part) => Boolean(part.id))
                  .map((part) => (
                    <option key={part.id} value={part.id || ""}>
                      {getExamPartLabel(
                        examForm.level_name,
                        part.part_type
                      )}
                    </option>
                  ))}
              </select>
            </label>

            <label>
              <span style={labelStyle}>Tutorial part detail</span>
              <input
                value={examForm.exam_part}
                onChange={(event) =>
                  updateExamForm("exam_part", event.target.value)
                }
                placeholder="Part 4"
                style={inputStyle}
                required
              />
            </label>

            <label>
              <span style={labelStyle}>Legacy PDF link</span>
              <input
                value={examForm.pdf_url}
                onChange={(event) => updateExamForm("pdf_url", event.target.value)}
                placeholder="Google Drive PDF link"
                style={inputStyle}
              />
            </label>

            {isListening && (
              <label>
                <span style={labelStyle}>Legacy audio link</span>
                <input
                  value={examForm.audio_url}
                  onChange={(event) =>
                    updateExamForm("audio_url", event.target.value)
                  }
                  placeholder="Listening audio link"
                  style={inputStyle}
                />
              </label>
            )}

            <label>
              <span style={labelStyle}>Legacy key link</span>
              <input
                value={examForm.key_url}
                onChange={(event) => updateExamForm("key_url", event.target.value)}
                placeholder="Teacher key link"
                style={inputStyle}
              />
            </label>

            <label>
              <span style={labelStyle}>Note</span>
              <input
                value={examForm.note}
                onChange={(event) => updateExamForm("note", event.target.value)}
                placeholder="Optional teacher note"
                style={inputStyle}
              />
            </label>

            <label
              style={{
                display: "flex",
                alignItems: "center",
                gap: "10px",
                color: "#374151",
                fontWeight: 700,
              }}
            >
              <input
                type="checkbox"
                checked={examForm.active}
                onChange={(event) =>
                  updateExamForm("active", event.target.checked)
                }
              />
              Active
            </label>

            <div style={{ display: "flex", gap: "10px", flexWrap: "wrap" }}>
              <button type="submit" disabled={savingExam} style={primaryButtonStyle}>
                {savingExam ? "Saving..." : "Save Activity"}
              </button>
              {editingExamId && (
                <button
                  type="button"
                  onClick={resetExamForm}
                  style={{
                    ...primaryButtonStyle,
                    background: "#ffffff",
                    color: "var(--ss-blue-dark)",
                    border: "1px solid var(--ss-border)",
                  }}
                >
                  Cancel Edit
                </button>
              )}
            </div>
          </form>

          <h3 style={{ color: "var(--ss-blue-dark)", margin: "0 0 18px" }}>
            Planned Exam Practice Activities
          </h3>

          {loading ? (
            <p style={{ color: "#4b5563", margin: 0 }}>Loading activities...</p>
          ) : sessions.length === 0 ? (
            <p className="friday-six-planned-empty">
              No exam practice activities have been planned yet.
            </p>
          ) : (
            <div className="friday-six-planned-groups">
              {orderedSessionDates.map((date) => (
                <section className="friday-six-planned-group" key={date}>
                  <header className="friday-six-planned-group-header">
                    <h4 className="friday-six-planned-group-date">
                      {formatDate(date)}
                    </h4>
                    <p className="friday-six-planned-group-time">
                      Friday 18:00-19:00
                    </p>
                  </header>

                  <div className="friday-six-planned-rows">
                    {groupedSessions[date].map((item) => (
                      <article
                        key={item.id}
                        className="friday-six-planned-row"
                      >
                        <div className="friday-six-planned-primary">
                          <h5 className="friday-six-planned-title">
                            {item.exam_bank
                              ? `${item.level_name} — Exam ${
                                  item.exam_bank.exam_number
                                }${
                                  item.exam_bank.exam_title
                                    ? ` — ${item.exam_bank.exam_title}`
                                    : ""
                                } — ${getExamPartLabel(
                                  item.level_name,
                                  item.exam_bank.part_type
                                )}`
                              : `${item.level_name} — ${item.activity_type}`}
                          </h5>
                          {!item.exam_bank && (
                            <p className="friday-six-planned-legacy">
                              No Exam Bank part linked
                            </p>
                          )}
                        </div>

                        <div className="friday-six-planned-details">
                          {item.exam_part && (
                            <p className="friday-six-planned-detail">
                              Tutorial detail: {item.exam_part}
                            </p>
                          )}
                          {item.note && (
                            <p className="friday-six-planned-note">{item.note}</p>
                          )}
                        </div>

                        <div className="friday-six-planned-meta">
                          <span
                            className={`friday-six-planned-status ${
                              item.active ? "is-active" : "is-inactive"
                            }`}
                          >
                            {item.active ? "Active" : "Inactive"}
                          </span>

                          <div className="friday-six-planned-resources">
                            {item.pdf_url && (
                              <LinkButton href={item.pdf_url}>PDF</LinkButton>
                            )}
                            {isListeningActivity(item.activity_type) && item.audio_url && (
                              <LinkButton href={item.audio_url}>Audio</LinkButton>
                            )}
                            {item.key_url && (
                              <LinkButton href={item.key_url}>Key</LinkButton>
                            )}
                          </div>
                        </div>

                        <div className="friday-six-planned-actions">
                          <button
                            type="button"
                            onClick={() => editExamSession(item)}
                            className="friday-six-planned-edit"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => removeExamSession(item.id)}
                            className="friday-six-planned-delete"
                          >
                            Delete
                          </button>
                        </div>
                      </article>
                    ))}
                  </div>
                </section>
              ))}
            </div>
          )}
        </section>
      </div>
    </AdminLayout>
  );
}
