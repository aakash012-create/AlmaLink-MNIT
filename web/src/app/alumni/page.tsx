"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, MapPin, MessageCircle } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useAuth } from "@/components/AuthContext";
import { readSwrCache, writeSwrCache } from "@/lib/swrCache";
import type { AlumniItem, ConversationItem } from "@/lib/types";
import { apiRequest, unwrapList } from "@/services/api";

export default function AlumniPage() {
  const { user } = useAuth();
  const router = useRouter();
  const [alumni, setAlumni] = useState<AlumniItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState("");
  const [debouncedQ, setDebouncedQ] = useState("");
  const [company, setCompany] = useState("");
  const [role, setRole] = useState("");
  const [location, setLocation] = useState("");
  const [story, setStory] = useState("");
  const [msg, setMsg] = useState("");
  const [error, setError] = useState("");

  const isAlumni = user?.role === "alumni" || user?.verification_status === "verified_alumni";

  useEffect(() => {
    const t = window.setTimeout(() => setDebouncedQ(q.trim()), 250);
    return () => window.clearTimeout(t);
  }, [q]);

  const load = useCallback(async () => {
    if (!user) return;
    const cacheKey = `almalink_alumni_${user.id}`;
    const isFiltered = Boolean(debouncedQ);
    let hadCache = false;
    if (!isFiltered) {
      const cached = readSwrCache<AlumniItem[]>(cacheKey);
      if (cached) {
        setAlumni(cached);
        setLoading(false);
        hadCache = true;
      }
    }
    if (!hadCache) setLoading(true);
    try {
      const qs = debouncedQ ? `?q=${encodeURIComponent(debouncedQ)}` : "";
      const listRes = await apiRequest<AlumniItem[] | { results: AlumniItem[] }>(`/alumni/${qs}`);
      const rows = unwrapList(listRes);
      setAlumni(rows);
      if (!isFiltered) writeSwrCache(cacheKey, rows);
    } catch (err) {
      if (!hadCache) setError(err instanceof Error ? err.message : "Could not load alumni directory.");
    } finally {
      setLoading(false);
    }
  }, [user, debouncedQ]);

  useEffect(() => { load(); }, [load]);

  // Only fetch /alumni/me/ for actual alumni — never block students from seeing the directory.
  useEffect(() => {
    if (!user || !isAlumni) return;
    apiRequest<AlumniItem>("/alumni/me/")
      .then((own) => {
        setCompany(own.current_company || "");
        setRole(own.current_role || "");
        setLocation(own.location || "");
        setStory(own.career_story || "");
      })
      .catch(() => {});
  }, [user, isAlumni]);

  async function saveCareer(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiRequest("/alumni/me/", {
        method: "PATCH",
        body: JSON.stringify({ current_company: company, current_role: role, location, career_story: story }),
      });
      setMsg("Alumni career profile updated.");
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Update failed.");
    }
  }

  async function requestTransition() {
    try {
      await apiRequest("/verification/", {
        method: "POST",
        body: JSON.stringify({ verification_type: "student_to_alumni", note: "Requesting graduation transition while keeping account history." }),
      });
      setMsg("Student-to-Alumni transition request submitted for review.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not submit transition request.");
    }
  }

  async function messageAlumni(userId: string) {
    try {
      const conv = await apiRequest<ConversationItem>("/conversations/", {
        method: "POST",
        body: JSON.stringify({ recipient_id: userId }),
      });
      router.push(`/messages?chat=${conv.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not open chat.");
    }
  }

  return (
    <AppShell>
      <div className="hero-banner dark-art" style={{ minHeight: 176 }}>
        <img className="bg-art" src="/assets/03-web-modules/07-profile-cover-original-1200x280.svg" alt="Original heritage dusk skyline" />
        <div className="overlay-content">
          <span className="pill pill-hero">Alumni Connect</span>
          <h2>Chat With MNIT Alumni</h2>
          <p>Only verified and registered MNIT alumni appear here. Graduating students can request transition while keeping all chats.</p>
        </div>
      </div>

      {isAlumni ? (
        <form onSubmit={saveCareer} className="card" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <div className="row-between">
            <strong>Your Alumni Career Profile</strong>
          </div>
          <div className="grid-3">
            <input className="input" placeholder="Company" value={company} onChange={(e) => setCompany(e.target.value)} />
            <input className="input" placeholder="Role / Title" value={role} onChange={(e) => setRole(e.target.value)} />
            <input className="input" placeholder="City / Location" value={location} onChange={(e) => setLocation(e.target.value)} />
          </div>
          <textarea className="textarea" rows={2} placeholder="Share a brief career journey or advice for juniors..." value={story} onChange={(e) => setStory(e.target.value)} />
          <button type="submit" className="btn btn-primary btn-sm" style={{ alignSelf: "flex-start" }}>Save Career Profile</button>
        </form>
      ) : (
        <div className="card row-between" style={{ flexWrap: "wrap", gap: 10 }}>
          <div>
            <strong>Are you an MNIT Jaipur alumnus?</strong>
            <div className="muted" style={{ fontSize: 12.5 }}>
              Only approved alumni appear in this directory. Students can request transition after graduation.
            </div>
          </div>
          <button type="button" className="btn btn-primary btn-sm" onClick={requestTransition}>
            Graduated? Request Alumni Status
          </button>
        </div>
      )}

      {msg && <div className="pill verified" style={{ alignSelf: "flex-start" }}>{msg}</div>}
      {error && <div className="pill pending" style={{ alignSelf: "flex-start" }}>{error}</div>}

      <div className="card">
        <input className="input" placeholder="Search alumni by name, company, role, or city..." value={q} onChange={(e) => setQ(e.target.value)} />
      </div>

      {loading ? (
        <div className="card muted">Loading alumni...</div>
      ) : alumni.length === 0 ? (
        <div className="card muted" style={{ textAlign: "center", padding: 30 }}>No alumni profiles match yet.</div>
      ) : (
        <div className="grid-2">
          {alumni.map((a) => (
            <div key={a.id} className="card">
              <div className="row-between" style={{ marginBottom: 6 }}>
                <div>
                  <strong style={{ fontSize: 16 }}>{a.display_name}</strong>
                  <div className="muted">{a.department || "MNIT Jaipur"}{a.graduation_year ? ` · Batch of ${a.graduation_year}` : ""}</div>
                </div>
                {a.verification_status === "verified_alumni" && (
                  <span className="pill verified"><CheckCircle2 size={11} /> Verified Alumni</span>
                )}
              </div>
              <div style={{ fontWeight: 700, fontSize: 13.5, marginBottom: 4 }}>
                {a.current_role || "Alumnus/Alumna"}{a.current_company ? ` @ ${a.current_company}` : ""}
              </div>
              {a.location && <div className="row muted" style={{ gap: 5, marginBottom: 8 }}><MapPin size={13} /> {a.location}</div>}
              {a.career_story && <p className="muted" style={{ margin: "0 0 10px" }}>{a.career_story}</p>}
              <div className="row-between" style={{ flexWrap: "wrap", gap: 8 }}>
                <div className="row" style={{ flexWrap: "wrap" }}>
                  {a.open_to_refer && <span className="pill verified">Open to Refer</span>}
                </div>
                {user?.id !== a.user_id && (
                  <button type="button" className="btn btn-primary btn-sm" onClick={() => messageAlumni(a.user_id)}>
                    <MessageCircle size={13} /> Message
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </AppShell>
  );
}
