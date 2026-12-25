"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, Shield } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useAuth } from "@/components/AuthContext";
import { apiRequest } from "@/services/api";

export default function ProfilePage() {
  const { user, profile, refreshAuth } = useAuth();
  const [form, setForm] = useState({ display_name: "", headline: "", department: "", hostel: "", bio: "", skills: "" });
  const [msg, setMsg] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (profile) {
      setForm({
        display_name: profile.display_name || "",
        headline: profile.headline || "",
        department: profile.department || "",
        hostel: profile.hostel || "",
        bio: profile.bio || "",
        skills: (profile.skills || []).join(", "),
      });
    }
  }, [profile]);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setError(""); setMsg("");
    try {
      await apiRequest("/profile/me/", {
        method: "PATCH",
        body: JSON.stringify({
          display_name: form.display_name.trim(),
          headline: form.headline.trim(),
          department: form.department.trim(),
          hostel: form.hostel.trim(),
          bio: form.bio.trim(),
          skills: form.skills.split(",").map((s) => s.trim()).filter(Boolean),
        }),
      });
      await refreshAuth();
      setMsg("Profile saved.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Save failed.");
    }
  }

  const initials = (profile?.display_name || user?.email || "M").split(" ").map((s) => s[0]).join("").slice(0, 2).toUpperCase();

  return (
    <AppShell>
      <div className="hero-banner">
        <img className="bg-art" src="/assets/01-mobile-app/11-profile-library-390x844.svg" alt="MNIT Central Library" />
        <div className="overlay-content">
          <div className="row">
            <div className="avatar" style={{ width: 54, height: 54, fontSize: 20 }}>{initials}</div>
            <div>
              <div className="row" style={{ gap: 8 }}>
                <h2 style={{ margin: 0 }}>{profile?.display_name || user?.email}</h2>
                {user?.verification_status.startsWith("verified") ? (
                  <span className="pill verified"><CheckCircle2 size={12} /> {user.verification_status === "verified_alumni" ? "Verified Alumni" : "Verified Student"}</span>
                ) : (
                  <span className="pill pending">{user?.verification_status || "unverified"}</span>
                )}
              </div>
              <p>{profile?.department || "Add your department"}{profile?.hostel ? ` · ${profile.hostel}` : ""}</p>
            </div>
          </div>
        </div>
      </div>

      <form onSubmit={save} className="card" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        <strong>Edit Profile</strong>
        <div className="grid-2">
          <input className="input" placeholder="Display Name" value={form.display_name} onChange={(e) => setForm({ ...form, display_name: e.target.value })} />
          <input className="input" placeholder="Department / Branch" value={form.department} onChange={(e) => setForm({ ...form, department: e.target.value })} />
        </div>
        <div className="grid-2">
          <input className="input" placeholder="Headline" value={form.headline} onChange={(e) => setForm({ ...form, headline: e.target.value })} />
          <input className="input" placeholder="Hostel" value={form.hostel} onChange={(e) => setForm({ ...form, hostel: e.target.value })} />
        </div>
        <input className="input" placeholder="Skills (comma-separated)" value={form.skills} onChange={(e) => setForm({ ...form, skills: e.target.value })} />
        <textarea className="textarea" rows={3} placeholder="Bio..." value={form.bio} onChange={(e) => setForm({ ...form, bio: e.target.value })} />
        {msg && <div className="pill verified" style={{ alignSelf: "flex-start" }}>{msg}</div>}
        {error && <div className="pill pending" style={{ alignSelf: "flex-start" }}>{error}</div>}
        <button type="submit" className="btn btn-primary btn-sm" style={{ alignSelf: "flex-start" }}>Save Profile</button>
      </form>

      <div className="card">
        <div className="row" style={{ gap: 8, marginBottom: 6 }}>
          <Shield size={17} color="var(--primary)" />
          <strong>Privacy by Default</strong>
        </div>
        <p className="muted" style={{ margin: 0 }}>
          Enrollment numbers, private phone numbers, and verification document keys are stored separately and excluded from public profile API responses.
        </p>
      </div>
    </AppShell>
  );
}
