"use client";

import Link from "next/link";
import { useState } from "react";

import { markParentMeetingRead } from "../../../lib/followUps";

type MeetingNotice = {
  id: string;
  student_name: string;
  class_label: string;
  meeting_at: string;
  summary?: string;
  acknowledged?: boolean;
  is_reminder?: boolean;
  url: string;
};

function formatMeetingTime(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Time unavailable";

  return date.toLocaleString("en-GB", {
    timeZone: "Europe/Madrid",
    dateStyle: "full",
    timeStyle: "short",
  });
}

export default function TeacherParentMeetingReminderCard({
  meetings,
}: {
  meetings: MeetingNotice[];
}) {
  const [readIds, setReadIds] = useState<string[]>([]);
  const [readingId, setReadingId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const visibleMeetings = meetings.filter(
    (meeting) =>
      meeting.is_reminder ||
      (!meeting.acknowledged && !readIds.includes(meeting.id))
  );

  if (!visibleMeetings.length) return null;

  async function acknowledge(id: string) {
    setReadingId(id);
    setError("");
    try {
      await markParentMeetingRead(id);
      setReadIds((current) => (current.includes(id) ? current : [...current, id]));
    } catch (acknowledgeError) {
      setError(
        acknowledgeError instanceof Error
          ? acknowledgeError.message
          : "Unable to mark the parent meeting as read."
      );
    } finally {
      setReadingId(null);
    }
  }

  return (
    <section
      className="teacher-dashboard-section teacher-dashboard-parent-meeting"
      aria-labelledby="teacher-parent-meeting-title"
      style={{ borderLeft: "4px solid #2f80c0" }}
    >
      <div className="teacher-dashboard-section-title">
        <div>
          <p className="teacher-dashboard-duty-reminder-eyebrow">PARENT MEETING</p>
          <h2 id="teacher-parent-meeting-title">Parent meeting scheduled</h2>
          <p>Check the meeting details below. This notice stays here until acknowledged.</p>
        </div>
      </div>
      {error && (
        <p className="teacher-dashboard-follow-up-action-error" role="alert">
          {error}
        </p>
      )}
      <div className="teacher-dashboard-follow-up-action-list">
        {visibleMeetings.map((meeting) => (
          <div key={`${meeting.id}:${meeting.is_reminder ? "reminder" : "meeting"}`} className="teacher-dashboard-follow-up-action-row">
            <Link className="teacher-dashboard-follow-up-action-link" href={meeting.url}>
              <span>
                <strong>
                  {meeting.is_reminder ? "Reminder: " : ""}
                  {meeting.student_name}
                </strong>
                <small>
                  {formatMeetingTime(meeting.meeting_at)}
                  {meeting.class_label ? ` · ${meeting.class_label}` : ""}
                </small>
              </span>
              <span aria-hidden="true">Open follow-up&nbsp;›</span>
            </Link>
            {!meeting.is_reminder && (
              <button
                type="button"
                className="teacher-dashboard-follow-up-action-read"
                onClick={() => void acknowledge(meeting.id)}
                disabled={readingId === meeting.id}
              >
                {readingId === meeting.id ? "Saving…" : "Read and Understood"}
              </button>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}
