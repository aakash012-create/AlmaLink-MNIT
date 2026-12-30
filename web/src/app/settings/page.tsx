"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { Shield, Trash2 } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useAuth } from "@/components/AuthContext";
import { apiRequest, unwrapList } from "@/services/api";

interface BlockRow {
  id: string;
  blocked: string;
  blocked_name: string;
}

export default function SettingsPage() {
  const router = useRouter();
  const { user, profile, refreshAuth, signOut } = useAuth();
  const [visibility, setVisibility] = useState<"public" | "connections" | "private">("public");
  const [showEmail, setShowEmail] = useState(false);
  const [blocks, setBlocks] = useState<BlockRow[]>([]);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (profile) {
      setVisibility(profile.profile_visibility || "public");
      setShowEmail(Boolean((profile as unknown as { show_email?: boolean }).show_email));
    }
  }, [profile]);

  const loadBlocks = useCallback(async () => {
    if (!user) return;
    try {
      setBlocks(unwrapList(await apiRequest<BlockRow[] | { results: BlockRow[] }>("/blocks/")));
    } catch {
      // handled gracefully
    }
  }, [user]);

  useEffect(() => { loadBlocks(); }, [loadBlocks]);

  async function savePrivacy() {
    setNotice(""); setError("");
    try {
      await apiRequest("/profile/me/", {
        method: "PATCH",
        body: JSON.stringify({ profile_visibility: visibility, show_email: showEmail }),
      });
      await refreshAuth();
      setNotice("Privacy settings saved.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save settings.");
    }
  }

  async function unblock(blockedUserId: string) {
    try {
      await apiRequest(`/blocks/${blockedUserId}/`, { method: "DELETE" });
      loadBlocks();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not unblock.");
    }
  }

  async function deleteAccount() {
    if (!window.confirm("Deactivate and schedule deletion of your AlmaLink MNIT account?")) return;
    try {
      await apiRequest("/auth/me/", { method: "DELETE" });
      await signOut();
      router.push("/");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not delete account.");
    }
  }

  return (
    <AppShell>
      <div className="hero-banner">
        <img className="bg-art" src="/assets/01-mobile-app/12-trust-admin-amer-fort-390x844.svg" alt="Amer Fort ramparts" />
        <div className="overlay-content">
          <span className="pill">Trust &amp; Privacy Settings</span>
          <h2>Account, Privacy &amp; Safety</h2>
          <p>Control who sees your profile, manage blocked accounts, and request account deletion anytime.</p>
        </div>
      </div>

      <div className="card" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        <div className="row" style={{ gap: 8 }}>
          <Shield size={17} color="var(--primary)" />
          <strong>Privacy Controls</strong>
        </div>
        <select className="select" value={visibility} onChange={(e) => setVisibility(e.target.value as "public" | "connections" | "private")}>
          <option value="public">Visible to verified AlmaLink MNIT members</option>
          <option value="connections">Connections only</option>
          <option value="private">Private (hidden from directory)</option>
        </select>
        <label className="row" style={{ fontSize: 13.5, cursor: "pointer" }}>
          <input type="checkbox" checked={showEmail} onChange={(e) => setShowEmail(e.target.checked)} />
          <span>Allow verified members to view my email address (off by default)</span>
        </label>
        <button type="button" className="btn btn-primary btn-sm" style={{ alignSelf: "flex-start" }} onClick={savePrivacy}>Save Privacy Settings</button>
        {notice && <span className="pill verified" style={{ alignSelf: "flex-start" }}>{notice}</span>}
        {error && <span className="pill pending" style={{ alignSelf: "flex-start" }}>{error}</span>}
      </div>

      <div className="card">
        <strong style={{ display: "block", marginBottom: 6 }}>Blocked Users</strong>
        {blocks.length === 0 ? (
          <p className="muted" style={{ margin: 0 }}>No users currently blocked.</p>
        ) : (
          blocks.map((b) => (
            <div key={b.id} className="row-between" style={{ padding: "8px 0", borderTop: "1px solid var(--border)" }}>
              <span>{b.blocked_name || b.blocked}</span>
              <button type="button" className="btn btn-sm" onClick={() => unblock(b.blocked)}>Unblock</button>
            </div>
          ))
        )}
      </div>

      <div className="card row-between">
        <div>
          <strong style={{ color: "var(--danger-ink)" }}>Account Deletion</strong>
          <div className="muted">Soft-deactivates your account and schedules removal.</div>
        </div>
        <button type="button" className="btn btn-sm" onClick={deleteAccount}><Trash2 size={14} /> Delete Account</button>
      </div>
    </AppShell>
  );
}
