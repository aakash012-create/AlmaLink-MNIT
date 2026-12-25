"use client";

import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, GraduationCap } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useAuth } from "@/components/AuthContext";
import type { MentorItem } from "@/lib/types";
import { apiRequest, unwrapList } from "@/services/api";

interface MentorReq {
  id: string;
  mentor: string;
  mentor_name: string;
  mentee: string;
  mentee_name: string;
  topic: string;
  status: string;
}

export default function MentorshipPage() {
  const { user } = useAuth();
  const [mentors, setMentors] = useState<MentorItem[]>([]);
  const [requests, setRequests] = useState<MentorReq[]>([]);
  const [isAvailable, setIsAvailable] = useState(false);
  const [topics, setTopics] = useState("");
  const [availNote, setAvailNote] = useState("");
  const [reqTopic, setReqTopic] = useState("");
  const [msg, setMsg] = useState("");
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    if (!user) return;
    try {
      const [mRes, rRes, own] = await Promise.all([
        apiRequest<MentorItem[] | { results: MentorItem[] }>("/mentors/"),
        apiRequest<MentorReq[] | { results: MentorReq[] }>("/mentorship/requests/"),
        apiRequest<MentorItem>("/mentorship/profile/"),
      ]);
      setMentors(unwrapList(mRes));
      setRequests(unwrapList(rRes));
      setIsAvailable(own.is_available);
      setTopics((own.topics || []).join(", "));
      setAvailNote(own.availability_note || "");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load mentorship data.");
    }
  }, [user]);

  useEffect(() => { load(); }, [load]);

  async function saveMentorOptIn(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiRequest("/mentorship/profile/", {
        method: "PATCH",
        body: JSON.stringify({
          is_available: isAvailable,
          topics: topics.split(",").map((t) => t.trim()).filter(Boolean),
          availability_note: availNote.trim(),
        }),
      });
      setMsg("Mentor profile updated.");
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update mentor profile.");
    }
  }

  async function requestMentor(mentorUserId: string) {
    const topic = reqTopic.trim() || "Career & placement guidance";
    try {
      await apiRequest("/mentorship/requests/", {
        method: "POST",
        body: JSON.stringify({ mentor: mentorUserId, topic, message: "" }),
      });
      setMsg("Mentorship request sent.");
      setReqTopic("");
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not send request.");
    }
  }

  async function respond(id: string, action: "accepted" | "declined" | "completed") {
    try {
      await apiRequest(`/mentorship/requests/${id}/respond/`, { method: "POST", body: JSON.stringify({ action }) });
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Action failed.");
    }
  }

  return (
    <AppShell>
      <div className="hero-banner">
        <img className="bg-art" src="/assets/01-mobile-app/07-mentorship-prabha-bhawan-390x844.svg" alt="Prabha Bhawan" />
        <div className="overlay-content">
          <span className="pill">Mentorship · Prabha Bhawan</span>
          <h2>Senior &amp; Alumni Mentorship</h2>
          <p>Opt-in mentors offering guidance on placements, higher studies, product careers, and research.</p>
        </div>
      </div>

      <form onSubmit={saveMentorOptIn} className="card" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        <div className="row-between">
          <strong>Your Mentor Availability</strong>
          <label className="row" style={{ fontSize: 13, cursor: "pointer" }}>
            <input type="checkbox" checked={isAvailable} onChange={(e) => setIsAvailable(e.target.checked)} />
            <span>Open to Mentor</span>
          </label>
        </div>
        <div className="grid-2">
          <input className="input" placeholder="Topics (e.g. Placements, ML, Backend)" value={topics} onChange={(e) => setTopics(e.target.value)} />
          <input className="input" placeholder="Availability (e.g. Weekends 11 AM IST)" value={availNote} onChange={(e) => setAvailNote(e.target.value)} />
        </div>
        <button type="submit" className="btn btn-primary btn-sm" style={{ alignSelf: "flex-start" }}>
          <GraduationCap size={14} /> Save Mentor Profile
        </button>
      </form>

      {msg && <div className="pill verified" style={{ alignSelf: "flex-start" }}>{msg}</div>}
      {error && <div className="pill pending" style={{ alignSelf: "flex-start" }}>{error}</div>}

      {requests.length > 0 && (
        <div className="card">
          <strong style={{ display: "block", marginBottom: 8 }}>Mentorship Requests</strong>
          {requests.map((r) => (
            <div key={r.id} className="row-between" style={{ padding: "8px 0", borderTop: "1px solid var(--border)" }}>
              <span><strong>{r.topic}</strong> — {r.mentee_name} → {r.mentor_name} (<span className="muted">{r.status}</span>)</span>
              {r.status === "pending" && r.mentor === user?.id && (
                <div className="row">
                  <button type="button" className="btn btn-primary btn-sm" onClick={() => respond(r.id, "accepted")}>Accept</button>
                  <button type="button" className="btn btn-sm" onClick={() => respond(r.id, "declined")}>Decline</button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      <div className="card">
        <input className="input" placeholder="Optional topic before clicking Request (e.g., Backend resume review)" value={reqTopic} onChange={(e) => setReqTopic(e.target.value)} />
      </div>

      {mentors.length === 0 ? (
        <div className="card muted" style={{ textAlign: "center", padding: 30 }}>No opt-in mentors yet. Toggle &ldquo;Open to Mentor&rdquo; above to be the first!</div>
      ) : (
        <div className="grid-2">
          {mentors.map((m) => (
            <div key={m.id} className="card">
              <div className="row-between" style={{ marginBottom: 6 }}>
                <strong style={{ fontSize: 15 }}>{m.display_name}</strong>
                <span className="pill verified"><CheckCircle2 size={11} /> Available</span>
              </div>
              <div className="muted" style={{ marginBottom: 6 }}>{m.department}{m.availability_note ? ` · ${m.availability_note}` : ""}</div>
              {m.headline && <p style={{ margin: "0 0 10px", fontSize: 13.5 }}>{m.headline}</p>}
              <div className="row" style={{ flexWrap: "wrap", marginBottom: 12 }}>
                {(m.topics || []).map((t) => <span key={t} className="pill tag">{t}</span>)}
              </div>
              {m.user_id !== user?.id && (
                <button type="button" className="btn btn-primary btn-sm" onClick={() => requestMentor(m.user_id)}>Request Mentorship</button>
              )}
            </div>
          ))}
        </div>
      )}
    </AppShell>
  );
}
