"use client";

import { useCallback, useEffect, useState } from "react";

import AdminLayout from "../../components/layout/AdminLayout";
import { supabase } from "../../../lib/supabase";
import type { CambridgeHomeworkReport } from "../../../lib/cambridgeHomeworkReportServer";

function formatDate(value: string) {
  const [year, month, day] = String(value || "").slice(0, 10).split("-");
  return year && month && day ? `${day}/${month}/${year}` : value;
}

export default function CambridgeHomeworkReportPage() {
  const [report, setReport] = useState<CambridgeHomeworkReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState("");

  const getToken = useCallback(async () => {
    const { data } = await supabase.auth.getSession();
    if (!data.session?.access_token) throw new Error("Your session has expired.");
    return data.session.access_token;
  }, []);

  const loadReport = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const token = await getToken();
      const response = await fetch("/api/admin/cambridge-homework", {
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.error || "Unable to load the Cambridge Homework report.");
      setReport(payload);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to load the Cambridge Homework report.");
    } finally {
      setLoading(false);
    }
  }, [getToken]);

  useEffect(() => {
    void loadReport();
  }, [loadReport]);

  async function downloadPdf() {
    if (downloading) return;
    setDownloading(true);
    setError("");
    try {
      const token = await getToken();
      const response = await fetch("/api/admin/cambridge-homework/pdf", {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!response.ok) {
        const payload = await response.json().catch(() => ({}));
        throw new Error(payload.error || "Unable to create the PDF.");
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `cambridge-homework-${report?.report_date || "report"}.pdf`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to create the PDF.");
    } finally {
      setDownloading(false);
    }
  }

  return (
    <AdminLayout>
      <div className="cambridge-homework-page">
        <header className="cambridge-homework-header">
          <div>
            <p className="cambridge-homework-kicker">Exams &amp; Assessment</p>
            <h1>Cambridge Homework</h1>
            <p>Outstanding homework by current B1, B2, C1 and C2 Cambridge class.</p>
          </div>
          <div className="cambridge-homework-actions">
            <button type="button" className="cambridge-homework-button is-secondary" onClick={() => void loadReport()} disabled={loading}>
              Refresh
            </button>
            <button type="button" className="cambridge-homework-button" onClick={() => void downloadPdf()} disabled={!report || downloading}>
              {downloading ? "Preparing PDF…" : "Download PDF"}
            </button>
          </div>
        </header>

        <section className="cambridge-homework-note">
          <strong>How this report works</strong>
          <span>Only homework past its own cut-off is listed when it has no recorded grade. Writing tasks stay hidden during the seven-calendar-day marking grace period, while the report keeps the original cut-off date for each task.</span>
          {report && <small>Generated {formatDate(report.report_date)} · Includes classes with no outstanding homework.</small>}
        </section>

        {error && <div className="cambridge-homework-alert" role="alert"><span>{error}</span><button type="button" onClick={() => void loadReport()}>Retry</button></div>}

        {loading ? (
          <div className="cambridge-homework-loading" role="status">Loading Cambridge Homework report…</div>
        ) : report ? (
          <>
            <section className="cambridge-homework-summary" aria-label="Report summary">
              <div><span>Teachers</span><strong>{report.totals.teachers}</strong></div>
              <div><span>Current classes</span><strong>{report.totals.classes}</strong></div>
              <div><span>Students with outstanding work</span><strong>{report.totals.students}</strong></div>
              <div><span>Outstanding items</span><strong>{report.totals.outstanding_items}</strong></div>
            </section>

            <div className="cambridge-homework-teachers">
              {report.teachers.map((teacher) => (
                <section className="cambridge-homework-teacher" key={teacher.teacher_id || teacher.teacher_name}>
                  <div className="cambridge-homework-teacher-heading">
                    <div><span>Teacher</span><h2>{teacher.teacher_name}</h2></div>
                    <strong>{teacher.classes.length} class{teacher.classes.length === 1 ? "" : "es"}</strong>
                  </div>
                  <div className="cambridge-homework-classes">
                    {teacher.classes.map((classroom) => (
                      <article className="cambridge-homework-class" key={classroom.class_id}>
                        <header>
                          <div><span>{classroom.level} · {classroom.course_label}</span><h3>{classroom.class_name}</h3></div>
                          <span className="cambridge-homework-class-count">{classroom.students.reduce((sum, student) => sum + student.items.length, 0)} outstanding</span>
                        </header>
                        {classroom.students.length === 0 ? (
                          <div className="cambridge-homework-empty">No outstanding homework</div>
                        ) : (
                          <div className="cambridge-homework-table-wrap">
                            <table className="cambridge-homework-table">
                              <thead><tr><th>Student</th><th>Cut-off date</th><th>Homework</th></tr></thead>
                              <tbody>
                                {classroom.students.flatMap((student) => student.items.map((item, index) => (
                                  <tr key={`${student.student_id}-${item.skill}-${item.cutoff_date}-${index}`}>
                                    <td>{index === 0 ? student.student_name : ""}</td>
                                    <td>{formatDate(item.cutoff_date)}</td>
                                    <td>{item.homework}</td>
                                  </tr>
                                )))}
                              </tbody>
                            </table>
                          </div>
                        )}
                      </article>
                    ))}
                  </div>
                </section>
              ))}
              {report.teachers.length === 0 && <div className="cambridge-homework-empty cambridge-homework-empty--large">No current Cambridge classes were found.</div>}
            </div>
          </>
        ) : null}
      </div>
    </AdminLayout>
  );
}
