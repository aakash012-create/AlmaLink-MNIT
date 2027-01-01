"use client";

import { useEffect, useRef, useState } from "react";
import { Camera, CheckCircle2, Shield, Trash2 } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { Avatar } from "@/components/Avatar";
import { useAuth } from "@/components/AuthContext";
import { apiRequest } from "@/services/api";

export default function ProfilePage() {
  const { user, profile, refreshAuth } = useAuth();
  const [form, setForm] = useState({ display_name: "", headline: "", department: "", hostel: "", bio: "", skills: "" });
  const [msg, setMsg] = useState("");
  const [error, setError] = useState("");
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const avatarInputRef = useRef<HTMLInputElement | null>(null);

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

  async function handleAvatarChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      setError("Profile photo must be 5 MB or smaller.");
      return;
    }
    setUploadingAvatar(true);
    setError("");
    setMsg("");
    try {
      const fd = new FormData();
      fd.append("avatar", file);
      await apiRequest("/profile/me/avatar/", { method: "POST", body: fd });
      await refreshAuth();
      setMsg("Profile photo updated!");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not upload profile photo.");
    } finally {
      setUploadingAvatar(false);
    }
  }

  async function removeAvatar() {
    setUploadingAvatar(true);
    setError("");
    setMsg("");
    try {
      await apiRequest("/profile/me/avatar/", { method: "DELETE" });
      await refreshAuth();
      setMsg("Profile photo removed.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not remove profile photo.");
    } finally {
      setUploadingAvatar(false);
    }
  }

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

  return (
    <AppShell>
      <div className="hero-banner">
        <img className="bg-art" src="/assets/01-mobile-app/11-profile-library-390x844.svg" alt="MNIT Central Library" />
        <div className="overlay-content">
          <div className="row" style={{ gap: 14, flexWrap: "wrap" }}>
            <Avatar name={profile?.display_name || user?.email} src={profile?.avatar_url} size={64} round />
            <div style={{ flex: 1, minWidth: 180 }}>
              <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
                <h2 style={{ margin: 0 }}>{profile?.display_name || user?.email}</h2>
                {user?.verification_status.startsWith("verified") ? (
                  <span className="pill verified"><CheckCircle2 size={12} /> {user.verification_status === "verified_alumni" ? "Verified Alumni" : "Verified Student"}</span>
                ) : (
                  <span className="pill pending">{user?.verification_status || "unverified"}</span>
                )}
              </div>
              <p>{profile?.department || "Add your department"}{profile?.hostel ? ` · ${profile.hostel}` : ""}</p>
              <div className="row" style={{ gap: 8, marginTop: 8 }}>
                <input
                  ref={avatarInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  hidden
                  onChange={handleAvatarChange}
                />
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={uploadingAvatar}
                  onClick={() => avatarInputRef.current?.click()}
                >
                  <Camera size={14} /> {uploadingAvatar ? "Uploading..." : profile?.avatar_url ? "Change Photo" : "Upload Photo"}
                </button>
                {profile?.avatar_url && (
                  <button type="button" className="btn btn-sm" disabled={uploadingAvatar} onClick={removeAvatar}>
                    <Trash2 size={13} /> Remove
                  </button>
                )}
              </div>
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
