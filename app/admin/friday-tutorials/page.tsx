"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import AdminLayout from "../../components/layout/AdminLayout";
import {
  calculateFridayTutorialCalendar,
  calculatePreviousFridayTutorials,
} from "../../../lib/fridayTutorialRotation";
import {
  calculateUpcomingFridayTutorials,
  getFridayTutorialSessionRegister,
  getFridayTutorialRotationContext,
  getFridayTutorialSessionHistory,
  getFridayTutorialStudents,
  getTutorialGroupLabel,
  isB1FridayTutorialSession,
  isFridayTutorialSessionRemovable,
  saveFridayTutorialSettings,
  updateFridayTutorialSessionStudent,
  updateFridayTutorialStudent,
} from "../../../lib/fridayTutorials";
import { supabase } from "../../../lib/supabase";

const sessionTypeOptions = [
  {
    value: "kids2_junior3",
    label: "Kids 2 - Junior 3",
  },
  {
    value: "junior4_teens_b1",
    label: "Junior 4 - Teens + B1 Training",
  },
];

const tabs = [
  { id: "weekly", label: "Weekly Lists" },
  { id: "suggested", label: "Suggested Students" },
  { id: "active", label: "Active Tutorial Students" },
  { id: "settings", label: "Settings" },
];

const statusOptions = [
  { value: "choose", label: "Choose" },
  { value: "yes", label: "Yes" },
  { value: "no", label: "No" },
];

const inputStyle = {
  width: "100%",
  padding: "10px 12px",
  border: "1px solid var(--ss-border)",
  borderRadius: "8px",
  fontSize: "14px",
  color: "#111827",
  background: "#ffffff",
  boxSizing: "border-box" as const,
};

const labelStyle = {
  fontWeight: 700,
  marginBottom: "6px",
  display: "block" as const,
  color: "var(--ss-blue-dark)",
};

const cardStyle = {
  background: "#ffffff",
  border: "1px solid var(--ss-border)",
  borderRadius: "14px",
  padding: "24px",
  boxShadow: "0 8px 24px rgba(31,60,136,0.06)",
} as const;

const primaryButtonStyle = {
  background: "var(--ss-blue)",
  color: "#ffffff",
  border: "none",
  borderRadius: "8px",
  padding: "10px 14px",
  cursor: "pointer",
  fontWeight: 700,
} as const;

function formatDate(date: string) {
  if (!date) return "-";

  return new Date(`${date}T00:00:00`).toLocaleDateString("en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

function formatShortDate(date: string) {
  if (!date) return "-";

  return new Date(`${date}T00:00:00`).toLocaleDateString("en-GB", {
    day: "2-digit",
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

function getStatusStyle(status: string) {
  if (status === "yes") {
    return { color: "#166534", background: "#dcfce7" };
  }

  if (status === "no") {
    return { color: "#991b1b", background: "#fee2e2" };
  }

  return { color: "#374151", background: "#f3f4f6" };
}

function getBadgeStyle(status: string) {
  if (status === "approved") {
    return {
      background: "#dcfce7",
      color: "#166534",
      border: "1px solid #bbf7d0",
    };
  }

  if (status === "removed") {
    return {
      background: "#fee2e2",
      color: "#991b1b",
      border: "1px solid #fecaca",
    };
  }

  return {
    background: "#fef3c7",
    color: "#92400e",
    border: "1px solid #fde68a",
  };
}

const FRIDAY_TUTORIAL_LEVEL_ORDER = [
  "KIDS 2",
  "JUNIOR 1",
  "JUNIOR 2",
  "JUNIOR 3",
  "JUNIOR 4",
  "TEENS 1",
  "B1",
  "B2",
  "C1",
] as const;

type FridayDutyView = "current" | "previous" | "future";

function getFridayTutorialLevelRank(levelName: string | null | undefined) {
  const normalized = String(levelName || "")
    .trim()
    .toUpperCase();
  const index = FRIDAY_TUTORIAL_LEVEL_ORDER.findIndex(
    (level) => normalized === level || normalized.startsWith(`${level} `)
  );

  return index === -1 ? FRIDAY_TUTORIAL_LEVEL_ORDER.length : index;
}

function sortFridayTutorialRegisterRows(rows: any[]) {
  return [...rows].sort((first, second) => {
    const levelRankDifference =
      getFridayTutorialLevelRank(first.level_name) -
      getFridayTutorialLevelRank(second.level_name);

    if (levelRankDifference !== 0) {
      return levelRankDifference;
    }

    const levelDifference = String(first.level_name || "").localeCompare(
      String(second.level_name || ""),
      "en",
      { sensitivity: "base" }
    );

    if (levelDifference !== 0) {
      return levelDifference;
    }

    return String(first.student_name || "").localeCompare(
      String(second.student_name || ""),
      "en",
      { sensitivity: "base" }
    );
  });
}

function groupByTutorialGroup(students: any[]) {
  return students.reduce<Record<string, any[]>>((groups, student) => {
    const group = student.tutorial_group || "unknown";

    return {
      ...groups,
      [group]: [...(groups[group] || []), student],
    };
  }, {});
}

function StatusSelect({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  const statusStyle = getStatusStyle(value);

  return (
    <select
      className="friday-weekly-status-select"
      value={value || "choose"}
      onChange={(event) => onChange(event.target.value)}
      style={{
        ...inputStyle,
        minWidth: "96px",
        color: statusStyle.color,
        background: statusStyle.background,
        fontWeight: 700,
      }}
    >
      {statusOptions.map((option) => (
        <option key={option.value} value={option.value}>
          {option.label}
        </option>
      ))}
    </select>
  );
}

export default function AdminFridayTutorialsPage() {
  const [activeTab, setActiveTab] = useState("weekly");
  const [dutyView, setDutyView] = useState<FridayDutyView>("current");
  const [settings, setSettings] = useState<any>(null);
  const [rotationClosures, setRotationClosures] = useState<any[]>([]);
  const [historicalSessions, setHistoricalSessions] = useState<any[]>([]);
  const [students, setStudents] = useState<any[]>([]);
  const [registerRows, setRegisterRows] = useState<any[]>([]);
  const [selectedSessionKey, setSelectedSessionKey] = useState("");
  const [requestedSessionKey, setRequestedSessionKey] = useState("");
  const [loading, setLoading] = useState(true);
  const [registerLoading, setRegisterLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [studentPendingRemoval, setStudentPendingRemoval] = useState<any>(null);
  const [removingStudent, setRemovingStudent] = useState(false);
  const [removeError, setRemoveError] = useState("");
  const cancelRemoveButtonRef = useRef<HTMLButtonElement | null>(null);
  const [masterCommentDrafts, setMasterCommentDrafts] = useState<
    Record<string, string>
  >({});
  const [registerCommentDrafts, setRegisterCommentDrafts] = useState<
    Record<string, string>
  >({});
  const [form, setForm] = useState({
    first_friday_date: "",
    first_session_type: "kids2_junior3",
  });

  const todayDate = getTodayDateMadrid();
  const currentWeekFriday = getFridayForWeek(todayDate);
  const rotationTutorials = useMemo(
    () => calculateUpcomingFridayTutorials(settings, 520, rotationClosures),
    [rotationClosures, settings]
  );
  const calculatedPreviousTutorials = useMemo(
    () =>
      calculatePreviousFridayTutorials(
        settings,
        todayDate,
        rotationClosures
      ),
    [rotationClosures, settings, todayDate]
  );
  const previousTutorials = useMemo(() => {
    const byKey = new Map<string, any>();
    [...calculatedPreviousTutorials, ...historicalSessions]
      .filter((tutorial) => String(tutorial.session_date || "") < todayDate)
      .forEach((tutorial) => {
        byKey.set(`${tutorial.session_date}|${tutorial.tutorial_group}`, tutorial);
      });
    return Array.from(byKey.values()).sort((first, second) =>
      String(second.session_date).localeCompare(String(first.session_date))
    );
  }, [calculatedPreviousTutorials, historicalSessions, todayDate]);
  const currentWeekTutorials = useMemo(() => {
    const byKey = new Map<string, any>();
    [...rotationTutorials, ...historicalSessions]
      .filter((tutorial) => String(tutorial.session_date || "") === currentWeekFriday)
      .forEach((tutorial) => {
        byKey.set(`${tutorial.session_date}|${tutorial.tutorial_group}`, tutorial);
      });
    return Array.from(byKey.values()).sort((first, second) =>
      String(first.tutorial_group_label || first.tutorial_group || "").localeCompare(
        String(second.tutorial_group_label || second.tutorial_group || "")
      )
    );
  }, [currentWeekFriday, historicalSessions, rotationTutorials]);
  const futureTutorials = useMemo(
    () =>
      rotationTutorials.filter(
        (tutorial) => String(tutorial.session_date || "") > currentWeekFriday
      ),
    [currentWeekFriday, rotationTutorials]
  );
  const availableTutorials = useMemo(() => {
    const byKey = new Map<string, any>();
    [...previousTutorials, ...rotationTutorials].forEach((tutorial) => {
      byKey.set(`${tutorial.session_date}|${tutorial.tutorial_group}`, tutorial);
    });
    return Array.from(byKey.values());
  }, [previousTutorials, rotationTutorials]);
  const displayedTutorials =
    dutyView === "previous"
      ? previousTutorials
      : dutyView === "future"
        ? futureTutorials
        : currentWeekTutorials;
  const selectedDisplaySessionKey = displayedTutorials.some(
    (tutorial) =>
      `${tutorial.session_date}|${tutorial.tutorial_group}` === selectedSessionKey
  )
    ? selectedSessionKey
    : displayedTutorials[0]
      ? `${displayedTutorials[0].session_date}|${displayedTutorials[0].tutorial_group}`
      : "";
  const rotationPreview = useMemo(
    () => calculateFridayTutorialCalendar(settings, 6, rotationClosures),
    [rotationClosures, settings]
  );
  const selectedTutorial =
    displayedTutorials.find(
      (tutorial) =>
        `${tutorial.session_date}|${tutorial.tutorial_group}` === selectedSessionKey
    ) || displayedTutorials[0] || null;
  const suggestedStudents = students.filter(
    (student) => student.approval_status === "suggested"
  );
  const activeStudents = students.filter(
    (student) => student.approval_status === "approved" && student.active !== false
  );
  const groupedActiveStudents = groupByTutorialGroup(activeStudents);

  async function loadMasterData() {
    setLoading(true);
    setError("");

    try {
      const [rotationData, studentData, historyData] = await Promise.all([
        getFridayTutorialRotationContext(),
        getFridayTutorialStudents(),
        getFridayTutorialSessionHistory(),
      ]);
      const settingsData = rotationData.settings;

      setSettings(settingsData);
      setRotationClosures(rotationData.closures);
      setHistoricalSessions(historyData);
      setStudents(studentData);
      setMasterCommentDrafts(
        studentData.reduce((drafts: Record<string, string>, item: any) => {
          drafts[item.id] = item.comment || "";
          return drafts;
        }, {})
      );

      if (settingsData) {
        setForm({
          first_friday_date: settingsData.first_friday_date || "",
          first_session_type: settingsData.first_session_type || "kids2_junior3",
        });
      }
    } catch (loadError) {
      console.error("Unable to load Friday Tutorials:", loadError);
      setError("Unable to load Friday Tutorials.");
    } finally {
      setLoading(false);
    }
  }

  async function loadRegister(
    sessionDate: string,
    tutorialGroup: string,
    syncApprovedStudents = true
  ) {
    setRegisterLoading(true);
    setError("");

    try {
      const rows = await getFridayTutorialSessionRegister(
        sessionDate,
        tutorialGroup,
        { syncApprovedStudents }
      );
      setRegisterRows(sortFridayTutorialRegisterRows(rows));
      setRegisterCommentDrafts(
        rows.reduce((drafts: Record<string, string>, item: any) => {
          drafts[item.session_student_id] = item.comment || "";
          return drafts;
        }, {})
      );
    } catch (loadError) {
      console.error("Unable to load Friday Tutorial register:", loadError);
      setError("Unable to load the weekly Friday Tutorial list.");
      setRegisterRows([]);
    } finally {
      setRegisterLoading(false);
    }
  }

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const sessionDate = String(params.get("session_date") || "").trim();
    const tutorialGroup = String(params.get("tutorial_group") || "").trim();

    if (sessionDate && tutorialGroup) {
      setRequestedSessionKey(`${sessionDate}|${tutorialGroup}`);
    }
  }, []);

  useEffect(() => {
    loadMasterData();
  }, []);

  useEffect(() => {
    if (!settings || availableTutorials.length === 0) return;

    const requestedTutorial = requestedSessionKey
      ? availableTutorials.find(
          (tutorial) =>
            `${tutorial.session_date}|${tutorial.tutorial_group}` ===
            requestedSessionKey
        )
      : null;

    if (requestedTutorial) {
      const requestedView: FridayDutyView =
        String(requestedTutorial.session_date) < currentWeekFriday
          ? "previous"
          : String(requestedTutorial.session_date) > currentWeekFriday
            ? "future"
            : "current";
      setDutyView(requestedView);
      setSelectedSessionKey(requestedSessionKey);
      setRequestedSessionKey("");
      return;
    }

    const fallbackSession =
      currentWeekTutorials[0] || futureTutorials[0] || previousTutorials[0];
    if (!fallbackSession) return;
    const nextKey = `${fallbackSession.session_date}|${fallbackSession.tutorial_group}`;
    const activeTutorials =
      dutyView === "previous"
        ? previousTutorials
        : dutyView === "future"
          ? futureTutorials
          : currentWeekTutorials;

    setSelectedSessionKey((current) => {
      return activeTutorials.some(
        (tutorial) =>
          `${tutorial.session_date}|${tutorial.tutorial_group}` === current
      )
        ? current
        : nextKey;
    });
  }, [
    availableTutorials,
    currentWeekFriday,
    currentWeekTutorials,
    dutyView,
    futureTutorials,
    previousTutorials,
    requestedSessionKey,
    settings,
  ]);

  useEffect(() => {
    if (!selectedTutorial) return;

    const isHistorical = previousTutorials.some(
      (tutorial) =>
        `${tutorial.session_date}|${tutorial.tutorial_group}` === selectedSessionKey
    );
    loadRegister(
      selectedTutorial.session_date,
      selectedTutorial.tutorial_group,
      !isHistorical
    );
  }, [
    previousTutorials,
    selectedSessionKey,
    selectedTutorial?.session_date,
    selectedTutorial?.tutorial_group,
  ]);

  useEffect(() => {
    if (!studentPendingRemoval || removingStudent) return;

    cancelRemoveButtonRef.current?.focus();
  }, [studentPendingRemoval, removingStudent]);

  useEffect(() => {
    if (!studentPendingRemoval) return;

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape" && !removingStudent) {
        closeRemoveModal();
      }
    }

    document.addEventListener("keydown", handleKeyDown);

    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [studentPendingRemoval, removingStudent]);

  function updateForm(field: string, value: string) {
    setForm((current) => ({
      ...current,
      [field]: value,
    }));
  }

  function selectDutyView(nextView: FridayDutyView) {
    setDutyView(nextView);
    const nextTutorials =
      nextView === "previous"
        ? previousTutorials
        : nextView === "future"
          ? futureTutorials
          : currentWeekTutorials;
    const nextTutorial = nextTutorials[0];
    setSelectedSessionKey(
      nextTutorial
        ? `${nextTutorial.session_date}|${nextTutorial.tutorial_group}`
        : ""
    );
  }

  async function handleSaveSettings(event: React.FormEvent) {
    event.preventDefault();
    setSaving(true);
    setMessage("");
    setError("");

    if (!form.first_friday_date) {
      setError("Please choose the first Friday date.");
      setSaving(false);
      return;
    }

    try {
      await saveFridayTutorialSettings(
        form.first_friday_date,
        form.first_session_type
      );
      await loadMasterData();
      setSelectedSessionKey("");
      setMessage("Friday Tutorial rotation saved.");
    } catch (saveError) {
      console.error("Unable to save Friday Tutorial settings:", saveError);
      setError("Unable to save Friday Tutorial settings.");
    } finally {
      setSaving(false);
    }
  }

  async function handleUpdateMasterStudent(id: string, updates: any) {
    setMessage("");
    setError("");

    try {
      await updateFridayTutorialStudent(id, updates);
      await loadMasterData();
      if (selectedTutorial) {
        await loadRegister(
          selectedTutorial.session_date,
          selectedTutorial.tutorial_group
        );
      }
      setMessage("Friday Tutorial student updated.");
    } catch (updateError) {
      console.error("Unable to update Friday Tutorial student:", updateError);
      setError("Unable to update Friday Tutorial student.");
    }
  }

  async function handleUpdateRegisterRow(id: string, updates: any) {
    setMessage("");
    setError("");

    try {
      await updateFridayTutorialSessionStudent(id, updates);
      if (selectedTutorial) {
        await loadRegister(
          selectedTutorial.session_date,
          selectedTutorial.tutorial_group
        );
      }
      setMessage("Weekly register updated.");
    } catch (updateError) {
      console.error("Unable to update weekly register:", updateError);
      setError("Unable to update the weekly register.");
    }
  }

  function openRemoveModal(student: any, source: "active" | "weekly") {
    setStudentPendingRemoval({
      ...student,
      remove_source: source,
    });
    setRemoveError("");
    setMessage("");
    setError("");
  }

  function closeRemoveModal() {
    if (removingStudent) return;

    setStudentPendingRemoval(null);
    setRemoveError("");
  }

  async function getAuthToken() {
    const {
      data: { session },
    } = await supabase.auth.getSession();

    return session?.access_token || "";
  }

  async function handleConfirmRemoveStudent() {
    if (!studentPendingRemoval || removingStudent) return;

    setRemovingStudent(true);
    setRemoveError("");
    setMessage("");
    setError("");

    try {
      const token = await getAuthToken();

      if (!token) {
        throw new Error("Missing authorization token.");
      }

      const response = await fetch("/api/admin/friday-tutorials/delete-student", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(
          studentPendingRemoval.remove_source === "weekly"
            ? { session_student_id: studentPendingRemoval.session_student_id }
            : { tutorial_student_id: studentPendingRemoval.id }
        ),
      });
      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(data?.error || "Unable to remove student.");
      }

      const wasWeeklyRemoval = studentPendingRemoval.remove_source === "weekly";
      const removedSessionStudentId = studentPendingRemoval.session_student_id;

      if (wasWeeklyRemoval && removedSessionStudentId) {
        setRegisterRows((current) =>
          current.filter((row) => row.session_student_id !== removedSessionStudentId)
        );
      }

      setStudentPendingRemoval(null);
      await loadMasterData();

      if (selectedTutorial) {
        await loadRegister(
          selectedTutorial.session_date,
          selectedTutorial.tutorial_group
        );
      }

      setMessage(
        wasWeeklyRemoval
          ? data?.action === "moved_to_suggested"
            ? "Student removed from the weekly list and moved to Suggested Students."
            : "Student removed from Friday Tutorials."
          : data?.action === "moved_to_suggested"
            ? "Student moved back to Suggested Students."
            : "Student removed from Friday Tutorials."
      );
    } catch (removeActiveError: any) {
      console.error("Unable to remove Friday Tutorial student:", removeActiveError);
      const nextError =
        removeActiveError?.message || "Unable to remove student from Friday Tutorials.";
      setRemoveError(nextError);
      setError(nextError);
    } finally {
      setRemovingStudent(false);
    }
  }

  function renderStudentSummary(student: any) {
    const badgeStyle = getBadgeStyle(student.approval_status);

    return (
      <article
        key={student.id}
        style={{
          border: "1px solid var(--ss-border)",
          borderRadius: "12px",
          padding: "16px",
          background: "#ffffff",
        }}
      >
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            gap: "14px",
            alignItems: "flex-start",
            marginBottom: "12px",
          }}
        >
          <div>
            <h3
              style={{
                color: "var(--ss-blue-dark)",
                margin: "0 0 8px",
                fontSize: "18px",
              }}
            >
              {student.student_name}
            </h3>
            <p style={{ color: "#374151", margin: 0, lineHeight: 1.55 }}>
              <strong>Level:</strong> {student.level_name}
              <br />
              <strong>Teacher:</strong> {student.teacher_name}
              <br />
              <strong>Tutorial group:</strong> {student.tutorial_group_label}
            </p>
          </div>

          <span
            style={{
              ...badgeStyle,
              borderRadius: "999px",
              padding: "5px 10px",
              fontWeight: 800,
              fontSize: "12px",
              textTransform: "capitalize",
            }}
          >
            {student.approval_status}
          </span>
        </div>

        <label style={labelStyle}>Comment</label>
        <textarea
          value={masterCommentDrafts[student.id] || ""}
          onChange={(event) =>
            setMasterCommentDrafts((current) => ({
              ...current,
              [student.id]: event.target.value,
            }))
          }
          style={{
            ...inputStyle,
            minHeight: "70px",
            resize: "vertical" as const,
          }}
        />

        <div style={{ display: "flex", gap: "10px", flexWrap: "wrap", marginTop: "12px" }}>
          {student.approval_status === "suggested" && (
            <button
              onClick={() =>
                handleUpdateMasterStudent(student.id, {
                  approval_status: "approved",
                  active: true,
                  approved_at: new Date().toISOString(),
                })
              }
              style={primaryButtonStyle}
            >
              Approve
            </button>
          )}

          <button
            onClick={() =>
              handleUpdateMasterStudent(student.id, {
                approval_status: "removed",
                active: false,
              })
            }
            style={{
              ...primaryButtonStyle,
              background: "#ffffff",
              color: "#991b1b",
              border: "1px solid #fecaca",
            }}
          >
            Remove
          </button>

          <button
            onClick={() =>
              handleUpdateMasterStudent(student.id, {
                comment: masterCommentDrafts[student.id] || "",
              })
            }
            style={{
              ...primaryButtonStyle,
              background: "#ffffff",
              color: "var(--ss-blue-dark)",
              border: "1px solid var(--ss-border)",
            }}
          >
            Save Comment
          </button>
        </div>
      </article>
    );
  }

  return (
    <AdminLayout>
      <div style={{ maxWidth: "1280px" }}>
        <header style={{ marginBottom: "22px" }}>
          <h1 style={{ color: "var(--ss-blue-dark)", margin: "0 0 8px" }}>
            Friday Tutorials
          </h1>
          <p style={{ color: "#4b5563", margin: 0 }}>
            Manage weekly support sessions for weak students.
          </p>
        </header>

        <section
          style={{
            ...cardStyle,
            borderLeft: "5px solid var(--ss-blue)",
            marginBottom: "22px",
          }}
        >
          <strong style={{ color: "var(--ss-blue-dark)" }}>How it works</strong>
          <p style={{ color: "#4b5563", lineHeight: 1.6, margin: "8px 0 0" }}>
            General Friday Tutorials run from 18:00 to 19:00. On the
            Junior 4 - Teens + B1 rotation, B1 students have their separate
            B1 Tutorial duty slot from 17:00 to 18:00. A School Closure pauses
            the rotation, so the pending group moves to the next open Friday.
          </p>
        </section>

        {(message || error) && (
          <div
            style={{
              background: error ? "#fee2e2" : "#dcfce7",
              color: error ? "#991b1b" : "#166534",
              border: error ? "1px solid #fecaca" : "1px solid #bbf7d0",
              borderRadius: "10px",
              padding: "13px 14px",
              marginBottom: "18px",
              fontWeight: 700,
            }}
          >
            {error || message}
          </div>
        )}

        {studentPendingRemoval && (
          <div
            className="friday-remove-modal-backdrop"
            onMouseDown={closeRemoveModal}
          >
            <section
              aria-labelledby="friday-remove-modal-title"
              aria-modal="true"
              className="friday-remove-modal"
              role="dialog"
              onMouseDown={(event) => event.stopPropagation()}
            >
              <h2 id="friday-remove-modal-title">Remove student?</h2>
              {studentPendingRemoval.remove_source === "weekly" ? (
                <>
                  <p>Remove this student from Friday Tutorials?</p>
                  <p>
                    This will remove them from this weekly list and all future
                    Friday sessions. If their current Academic Follow-Up still
                    recommends Friday Tutorial, they will return to Suggested
                    Students. Otherwise, their Friday Tutorial record will be
                    removed.
                  </p>
                </>
              ) : (
                <>
                  <p>Remove this student from the Friday Tutorial list?</p>
                  <p>
                    If their current Academic Follow-Up still recommends Friday
                    Tutorial, they will return to Suggested Students. Otherwise,
                    their Friday Tutorial record will be removed.
                  </p>
                </>
              )}

              {removeError && (
                <div className="friday-remove-error" role="alert">
                  {removeError}
                </div>
              )}

              {removingStudent && (
                <p className="friday-remove-status" aria-live="polite">
                  Removing...
                </p>
              )}

              <div className="friday-remove-modal-actions">
                <button
                  ref={cancelRemoveButtonRef}
                  type="button"
                  className="friday-remove-cancel"
                  onClick={closeRemoveModal}
                  disabled={removingStudent}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="friday-remove-confirm"
                  onClick={handleConfirmRemoveStudent}
                  disabled={removingStudent}
                >
                  {removingStudent ? "Removing..." : "Remove Student"}
                </button>
              </div>
            </section>
          </div>
        )}

        <nav
          style={{
            display: "flex",
            gap: "10px",
            flexWrap: "wrap",
            marginBottom: "20px",
          }}
        >
          {tabs.map((tab) => {
            const isActive = activeTab === tab.id;

            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                style={{
                  background: isActive ? "var(--ss-blue)" : "#ffffff",
                  color: isActive ? "#ffffff" : "var(--ss-blue-dark)",
                  border: isActive ? "1px solid var(--ss-blue)" : "1px solid var(--ss-border)",
                  borderRadius: "999px",
                  padding: "10px 15px",
                  cursor: "pointer",
                  fontWeight: 800,
                }}
              >
                {tab.label}
              </button>
            );
          })}
        </nav>

        {activeTab === "weekly" && (
          <section className="friday-weekly-panel" style={cardStyle}>
            <div className="friday-weekly-panel-header">
              <div>
                <h2>
                  Friday Tutorial List
                </h2>
                <p>
                  Current week’s register is shown first. Use the controls to
                  review previous or future tutorial duties.
                </p>
              </div>

              {settings && (
                <div className="friday-weekly-date-fields">
                  <div
                    style={{
                      display: "flex",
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
                      ] as [FridayDutyView, string][]
                    ).map(([view, label]) => {
                      const count =
                        view === "current"
                          ? currentWeekTutorials.length
                          : view === "previous"
                            ? previousTutorials.length
                            : futureTutorials.length;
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
                  </div>

                  {displayedTutorials.length > 0 ? (
                    <label className="friday-weekly-date-field">
                      <span style={labelStyle}>
                        {dutyView === "current"
                          ? `This week · Friday ${formatShortDate(currentWeekFriday)}`
                          : dutyView === "previous"
                            ? "Previous Friday duty"
                            : "Future Friday duty"}
                      </span>
                      <select
                        value={selectedDisplaySessionKey}
                        onChange={(event) => setSelectedSessionKey(event.target.value)}
                        style={inputStyle}
                      >
                        {displayedTutorials.map((tutorial) => {
                          const key = `${tutorial.session_date}|${tutorial.tutorial_group}`;

                          return (
                            <option key={key} value={key}>
                              {formatShortDate(tutorial.session_date)} -{" "}
                              {tutorial.tutorial_group_label}
                            </option>
                          );
                        })}
                      </select>
                    </label>
                  ) : (
                    <p style={{ color: "#4b5563", margin: 0 }}>
                      There is no Friday Tutorial duty scheduled for this view.
                    </p>
                  )}
                </div>
              )}
            </div>

            {!settings ? (
              <p style={{ color: "#4b5563", margin: 0 }}>
                Please set the first Friday date in Settings before creating
                weekly lists.
              </p>
            ) : selectedTutorial ? (
              <>
                <div className="friday-weekly-session-summary">
                  <div><span>Selected date</span><strong>{formatShortDate(selectedTutorial.session_date)}</strong></div>
                  <div><span>Selected group</span><strong>{selectedTutorial.tutorial_group_label}</strong></div>
                  <div>
                    <span>Session time</span>
                    <strong>
                      {isB1FridayTutorialSession(selectedTutorial.tutorial_group)
                        ? "B1 17:00–18:00 · General 18:00–19:00"
                        : "Friday 18:00–19:00"}
                    </strong>
                  </div>
                </div>

                {registerLoading ? (
                  <p style={{ color: "#4b5563" }}>Loading weekly register...</p>
                ) : registerRows.length === 0 ? (
                  <p className="friday-weekly-empty-state">
                    No students have been added to this Friday Tutorial list.
                  </p>
                ) : (
                  <div className="friday-weekly-table-scroll">
                    <table className="friday-weekly-table">
                      <colgroup>
                        <col className="friday-weekly-col-name" />
                        <col className="friday-weekly-col-actions" />
                        <col className="friday-weekly-col-level" />
                        <col className="friday-weekly-col-reason" />
                        <col className="friday-weekly-col-time" style={{ width: 190 }} />
                        <col className="friday-weekly-col-teacher" style={{ width: 150 }} />
                        <col className="friday-weekly-col-whatsapp" />
                        <col className="friday-weekly-col-confirmed" />
                        <col className="friday-weekly-col-material" />
                        <col className="friday-weekly-col-attended" />
                        <col className="friday-weekly-col-comments" />
                        <col className="friday-weekly-col-save" />
                      </colgroup>
                      <thead>
                        <tr>
                          <th className="friday-weekly-sticky-name">Name</th>
                          <th>Actions</th>
                          <th>Level</th>
                          <th>Reason</th>
                          <th>Time and Day</th>
                          <th>Teacher</th>
                          <th>WhatsApp to Parents</th>
                          <th>Parent Confirmed</th>
                          <th>Teacher Material Received</th>
                          <th>Student Attended</th>
                          <th>Comments</th>
                          <th>Save</th>
                        </tr>
                      </thead>
                      <tbody>
                        {registerRows.map((row) => {
                          const removableSession = {
                            ...selectedTutorial,
                            ...row,
                          };
                          const canRemoveWeeklyRow =
                            isFridayTutorialSessionRemovable(removableSession);
                          const isRemovingThisWeeklyRow =
                            removingStudent &&
                            studentPendingRemoval?.remove_source === "weekly" &&
                            studentPendingRemoval?.session_student_id ===
                              row.session_student_id;

                          return (
                            <tr key={row.session_student_id}>
                              <td className="friday-weekly-sticky-name friday-weekly-student-name">{row.student_name}</td>
                              <td>
                                {canRemoveWeeklyRow ? (
                                  <button
                                    type="button"
                                    className="friday-remove-action friday-weekly-remove-button"
                                    onClick={() => openRemoveModal(row, "weekly")}
                                    disabled={removingStudent}
                                  >
                                    {isRemovingThisWeeklyRow ? "Removing..." : "Remove"}
                                  </button>
                                ) : (
                                  <span className="friday-weekly-remove-unavailable">Not available</span>
                                )}
                              </td>
                              <td>{row.level_name}</td>
                              <td>
                                <input
                                  aria-label={`Reason for ${row.student_name}`}
                                  value={row.reason || "Tutorial"}
                                  onChange={(event) =>
                                    handleUpdateRegisterRow(row.session_student_id, {
                                      reason: event.target.value,
                                    })
                                  }
                                  style={inputStyle}
                                />
                              </td>
                              <td
                                className="friday-weekly-time-cell"
                                style={{ minWidth: 190, width: 190, whiteSpace: "normal" }}
                              >
                                <span style={{ display: "block" }}>
                                  {row.duty_type === "b1"
                                    ? "B1 tutorial duty"
                                    : "General tutorial duty"}
                                </span>
                                <strong style={{ display: "block", whiteSpace: "nowrap" }}>
                                  {row.duty_type === "b1"
                                    ? "Friday 17:00–18:00"
                                    : "Friday 18:00–19:00"}
                                </strong>
                              </td>
                              <td>{row.teacher_name}</td>
                              <td>
                                <StatusSelect
                                  value={row.whatsapp_sent_status}
                                  onChange={(value) =>
                                    handleUpdateRegisterRow(row.session_student_id, {
                                      whatsapp_sent_status: value,
                                    })
                                  }
                                />
                              </td>
                              <td>
                                <StatusSelect
                                  value={row.parent_confirmed_status}
                                  onChange={(value) =>
                                    handleUpdateRegisterRow(row.session_student_id, {
                                      parent_confirmed_status: value,
                                    })
                                  }
                                />
                              </td>
                              <td>
                                <StatusSelect
                                  value={row.material_received_status}
                                  onChange={(value) =>
                                    handleUpdateRegisterRow(row.session_student_id, {
                                      material_received_status: value,
                                    })
                                  }
                                />
                              </td>
                              <td>
                                <StatusSelect
                                  value={row.student_attended_status}
                                  onChange={(value) =>
                                    handleUpdateRegisterRow(row.session_student_id, {
                                      student_attended_status: value,
                                    })
                                  }
                                />
                              </td>
                              <td>
                                <textarea
                                  aria-label={`Comments for ${row.student_name}`}
                                  value={registerCommentDrafts[row.session_student_id] || ""}
                                  onChange={(event) =>
                                    setRegisterCommentDrafts((current) => ({
                                      ...current,
                                      [row.session_student_id]: event.target.value,
                                    }))
                                  }
                                  style={inputStyle}
                                />
                              </td>
                              <td>
                                <button
                                  className="friday-weekly-save-button"
                                  onClick={() =>
                                    handleUpdateRegisterRow(row.session_student_id, {
                                      comment:
                                        registerCommentDrafts[row.session_student_id] || "",
                                    })
                                  }
                                  style={{
                                    ...primaryButtonStyle,
                                    padding: "8px 11px",
                                  }}
                                >
                                  Save
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </>
            ) : null}
          </section>
        )}

        {activeTab === "suggested" && (
          <section style={cardStyle}>
            <h2 style={{ color: "var(--ss-blue-dark)", margin: "0 0 8px" }}>
              Suggested Students
            </h2>
            <p style={{ color: "#4b5563", marginTop: 0 }}>
              Approve or remove students suggested from Academic follow-ups.
            </p>

            {loading ? (
              <p style={{ color: "#4b5563" }}>Loading suggested students...</p>
            ) : suggestedStudents.length === 0 ? (
              <p style={{ color: "#4b5563" }}>No suggested students.</p>
            ) : (
              <div style={{ display: "grid", gap: "14px" }}>
                {suggestedStudents.map(renderStudentSummary)}
              </div>
            )}
          </section>
        )}

        {activeTab === "active" && (
          <section style={cardStyle}>
            <h2 style={{ color: "var(--ss-blue-dark)", margin: "0 0 8px" }}>
              Active Tutorial Students
            </h2>
            <p style={{ color: "#4b5563", marginTop: 0 }}>
              Approved students who will be copied into matching future weekly
              lists.
            </p>

            {loading ? (
              <p style={{ color: "#4b5563" }}>Loading active students...</p>
            ) : activeStudents.length === 0 ? (
              <p style={{ color: "#4b5563" }}>
                No active tutorial students yet.
              </p>
            ) : (
              <div style={{ display: "grid", gap: "22px" }}>
                {["kids2_junior3", "junior4_teens_b1"].map((group) => (
                  <div key={group}>
                    <h3
                      style={{
                        color: "var(--ss-blue-dark)",
                        margin: "0 0 12px",
                      }}
                    >
                      {getTutorialGroupLabel(group)}
                    </h3>

                    {!groupedActiveStudents[group]?.length ? (
                      <p style={{ color: "#4b5563", margin: 0 }}>
                        No active students in this group.
                      </p>
                    ) : (
                      <div style={{ overflowX: "auto" }}>
                        <table
                          style={{
                            width: "100%",
                            borderCollapse: "collapse",
                            minWidth: "820px",
                          }}
                        >
                          <thead>
                            <tr style={{ background: "var(--ss-blue)" }}>
                              {[
                                "Name",
                                "Level",
                                "Teacher",
                                "Tutorial Group",
                                "Comment",
                                "Remove",
                              ].map((heading) => (
                                <th
                                  key={heading}
                                  style={{
                                    color: "#ffffff",
                                    textAlign: "left",
                                    padding: "12px",
                                    fontSize: "13px",
                                  }}
                                >
                                  {heading}
                                </th>
                              ))}
                            </tr>
                          </thead>
                          <tbody>
                            {groupedActiveStudents[group].map((student) => (
                              <tr key={student.id}>
                                <td style={{ padding: "12px", borderBottom: "1px solid var(--ss-border)", fontWeight: 700 }}>
                                  {student.student_name}
                                </td>
                                <td style={{ padding: "12px", borderBottom: "1px solid var(--ss-border)" }}>
                                  {student.level_name}
                                </td>
                                <td style={{ padding: "12px", borderBottom: "1px solid var(--ss-border)" }}>
                                  {student.teacher_name}
                                </td>
                                <td style={{ padding: "12px", borderBottom: "1px solid var(--ss-border)" }}>
                                  {student.tutorial_group_label}
                                </td>
                                <td style={{ padding: "12px", borderBottom: "1px solid var(--ss-border)" }}>
                                  {student.comment || "-"}
                                </td>
                                <td style={{ padding: "12px", borderBottom: "1px solid var(--ss-border)" }}>
                                  <button
                                    type="button"
                                    className="friday-remove-action"
                                    onClick={() => openRemoveModal(student, "active")}
                                    disabled={removingStudent}
                                  >
                                    Remove
                                  </button>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        {activeTab === "settings" && (
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "minmax(280px, 420px) minmax(0, 1fr)",
              gap: "22px",
              alignItems: "start",
            }}
          >
            <form onSubmit={handleSaveSettings} style={cardStyle}>
              <h2 style={{ color: "var(--ss-blue-dark)", margin: "0 0 18px" }}>
                Rotation Settings
              </h2>

              <div style={{ display: "grid", gap: "16px" }}>
                <label>
                  <span style={labelStyle}>First Friday date</span>
                  <input
                    required
                    type="date"
                    value={form.first_friday_date}
                    onChange={(event) =>
                      updateForm("first_friday_date", event.target.value)
                    }
                    style={inputStyle}
                  />
                </label>

                <label>
                  <span style={labelStyle}>First session type</span>
                  <select
                    value={form.first_session_type}
                    onChange={(event) =>
                      updateForm("first_session_type", event.target.value)
                    }
                    style={inputStyle}
                  >
                    {sessionTypeOptions.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </label>

                <button type="submit" disabled={saving} style={primaryButtonStyle}>
                  {saving ? "Saving..." : "Save Rotation"}
                </button>
              </div>
            </form>

            <section style={cardStyle}>
              <h2 style={{ color: "var(--ss-blue-dark)", margin: "0 0 8px" }}>
                Upcoming Rotation
              </h2>

              {!settings ? (
                <p style={{ color: "#4b5563", marginBottom: 0 }}>
                  Choose the first Friday date to start the rotation.
                </p>
              ) : (
                <div style={{ display: "grid", gap: "10px", marginTop: "16px" }}>
                  {rotationPreview.map((tutorial) => (
                    <div
                      key={tutorial.session_date}
                      style={{
                        display: "grid",
                        gridTemplateColumns:
                          "minmax(190px, 1fr) minmax(220px, 1fr) auto",
                        gap: "12px",
                        alignItems: "center",
                        border: "1px solid var(--ss-border)",
                        borderRadius: "10px",
                        padding: "12px",
                        background: "#f8fafd",
                      }}
                    >
                      <strong style={{ color: "var(--ss-blue-dark)" }}>
                        {formatDate(tutorial.session_date)}
                      </strong>
                      <span style={{ color: "#374151" }}>
                        {tutorial.school_closed
                          ? `School closed — ${tutorial.closure?.name || "School Closure"}`
                          : tutorial.tutorial_group_label}
                      </span>
                      <span
                        style={{
                          color: "var(--ss-blue-dark)",
                          fontWeight: 800,
                          whiteSpace: "nowrap",
                        }}
                      >
                        {tutorial.school_closed ? "No Friday Tutorial" : tutorial.time}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        )}
      </div>
    </AdminLayout>
  );
}
