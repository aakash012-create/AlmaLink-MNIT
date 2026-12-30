"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { useAuth } from "@/components/AuthContext";
import { apiRequest } from "@/services/api";

export default function OnboardingPage() {
  const router = useRouter();
  const { profile, refreshAuth } = useAuth();
  const [headline, setHeadline] = useState("");
  const [hostel, setHostel] = useState("");
  const [skills, setSkills] = useState("");
  const [visibility, setVisibility] = useState<"public" | "connections" | "private">("public");
  const [verificationNote, setVerificationNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (profile) {
      setHeadline(profile.headline || "");
      setHostel(profile.hostel || "");
      setSkills((profile.skills || []).join(", "));
      setVisibility(profile.profile_visibility || "public");
    }
  }, [profile]);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError("");
    try {
      await apiRequest("/profile/me/", {
        method: "PATCH",
        body: JSON.stringify({
          headline: headline.trim(),
          hostel: hostel.trim(),
          skills: skills.split(",").map((s) => s.trim()).filter(Boolean),
          profile_visibility: visibility,
        }),
      });
      if (verificationNote.trim()) {
        await apiRequest("/verification/", {
          method: "POST",
          body: JSON.stringify({
            verification_type: profile?.academic_status === "alumni" ? "alumni" : profile?.academic_status === "postgraduate" ? "postgraduate" : "student",
            note: verificationNote.trim(),
          }),
        });
      }
      await refreshAuth();
      router.push("/feed");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save onboarding profile.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <AppShell>
      <div className="hero-banner">
        <img className="bg-art" src="/assets/01-mobile-app/03-onboarding-patrika-gate-390x844.svg" alt="Patrika Gate" />
        <div className="overlay-content">
          <span className="pill">Onboarding · Privacy by Default</span>
          <h2>Set Up Your Academic Identity</h2>
          <p>Share only what you choose. Enrollment references and private phone numbers stay hidden from public profiles.</p>
        </div>
      </div>

      <form onSubmit={save} className="card" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        <div>
          <label className="muted" style={{ fontWeight: 600 }}>Short Headline</label>
          <input className="input" placeholder="e.g. 3rd Year CSE · Backend & Systems" value={headline} onChange={(e) => setHeadline(e.target.value)} style={{ marginTop: 4 }} />
        </div>
        <div>
          <label className="muted" style={{ fontWeight: 600 }}>Campus Hostel (optional)</label>
          <input className="input" placeholder="e.g. Gargi Hostel / Aurobindo Hostel" value={hostel} onChange={(e) => setHostel(e.target.value)} style={{ marginTop: 4 }} />
        </div>
        <div>
          <label className="muted" style={{ fontWeight: 600 }}>Skills (comma-separated)</label>
          <input className="input" placeholder="Python, Django, React, CAD" value={skills} onChange={(e) => setSkills(e.target.value)} style={{ marginTop: 4 }} />
        </div>
        <div>
          <label className="muted" style={{ fontWeight: 600 }}>Default Profile Visibility</label>
          <select className="select" value={visibility} onChange={(e) => setVisibility(e.target.value as "public" | "connections" | "private")} style={{ marginTop: 4 }}>
            <option value="public">Visible to verified AlmaLink MNIT members</option>
            <option value="connections">Visible to connections only</option>
            <option value="private">Private (only me)</option>
          </select>
        </div>
        <div>
          <label className="muted" style={{ fontWeight: 600 }}>Request Verification Badge (optional)</label>
          <input className="input" placeholder="Brief note for moderator review (e.g., batch & branch)" value={verificationNote} onChange={(e) => setVerificationNote(e.target.value)} style={{ marginTop: 4 }} />
        </div>
        {error && <div className="muted" style={{ color: "var(--danger-ink)", fontWeight: 600 }}>{error}</div>}
        <button type="submit" disabled={saving} className="btn btn-primary">
          {saving ? "Saving..." : "Save Preferences & Enter Home Feed"}
        </button>
      </form>
    </AppShell>
  );
}
