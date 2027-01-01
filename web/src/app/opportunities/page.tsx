"use client";

import { useCallback, useEffect, useState } from "react";
import { Bookmark, ExternalLink } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useAuth } from "@/components/AuthContext";
import { readSwrCache, writeSwrCache } from "@/lib/swrCache";
import type { OpportunityItem } from "@/lib/types";
import { apiRequest, unwrapList } from "@/services/api";

export default function OpportunitiesPage() {
  const { user } = useAuth();
  const [items, setItems] = useState<OpportunityItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [cat, setCat] = useState("all");
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({ title: "", organization: "", category: "internship", location: "", description: "", source_url: "", deadline: "" });
  const [msg, setMsg] = useState("");
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    if (!user) return;
    const cacheKey = `almalink_opps_${user.id}_${cat}`;
    const cached = readSwrCache<OpportunityItem[]>(cacheKey);
    if (cached) {
      setItems(cached);
      setLoading(false);
    } else {
      setLoading(true);
    }
    try {
      const qs = cat !== "all" ? `?category=${cat}` : "";
      const data = await apiRequest<OpportunityItem[] | { results: OpportunityItem[] }>(`/opportunities/${qs}`);
      const rows = unwrapList(data);
      setItems(rows);
      writeSwrCache(cacheKey, rows);
    } catch (err) {
      if (!cached) setError(err instanceof Error ? err.message : "Failed to load opportunities.");
    } finally {
      setLoading(false);
    }
  }, [user, cat]);

  useEffect(() => { load(); }, [load]);

  async function createOpp(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiRequest("/opportunities/", {
        method: "POST",
        body: JSON.stringify({ ...form, deadline: form.deadline || null }),
      });
      setForm({ title: "", organization: "", category: "internship", location: "", description: "", source_url: "", deadline: "" });
      setShowForm(false);
      setMsg("Opportunity posted.");
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not post opportunity.");
    }
  }

  async function apply(id: string) {
    try {
      await apiRequest(`/opportunities/${id}/apply/`, { method: "POST", body: JSON.stringify({ note: "" }) });
      setItems((p) => p.map((x) => (x.id === id ? { ...x, has_applied: true } : x)));
      setMsg("Application recorded.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not apply.");
    }
  }

  async function toggleSave(id: string) {
    try {
      const res = await apiRequest<{ saved: boolean }>(`/opportunities/${id}/bookmark/`, { method: "POST" });
      setItems((p) => p.map((x) => (x.id === id ? { ...x, is_saved: res.saved } : x)));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save.");
    }
  }

  return (
    <AppShell>
      <div className="hero-banner">
        <img className="bg-art" src="/assets/01-mobile-app/08-opportunities-jantar-mantar-390x844.svg" alt="Jantar Mantar Samrat Yantra" />
        <div className="overlay-content">
          <span className="pill">Career Hub · Jantar Mantar</span>
          <h2>Opportunities &amp; Referrals</h2>
          <p>Curated internships, jobs, hackathons, research openings, and alumni referrals with deadlines and source links.</p>
        </div>
      </div>

      <div className="row-between">
        <div className="row" style={{ flexWrap: "wrap" }}>
          {["all", "internship", "referral", "hackathon", "job", "research"].map((c) => (
            <button key={c} type="button" className={`btn btn-sm${cat === c ? " btn-primary" : ""}`} onClick={() => setCat(c)}>
              {c === "all" ? "All" : c[0].toUpperCase() + c.slice(1)}
            </button>
          ))}
        </div>
        <button type="button" className="btn btn-primary btn-sm" onClick={() => setShowForm(!showForm)}>
          {showForm ? "Cancel" : "+ Share Opportunity"}
        </button>
      </div>

      {showForm && (
        <form onSubmit={createOpp} className="card" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <div className="grid-2">
            <input className="input" required placeholder="Title" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
            <input className="input" required placeholder="Organization" value={form.organization} onChange={(e) => setForm({ ...form, organization: e.target.value })} />
          </div>
          <div className="grid-3">
            <select className="select" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
              <option value="internship">Internship</option>
              <option value="job">Job</option>
              <option value="hackathon">Hackathon</option>
              <option value="research">Research</option>
              <option value="referral">Referral</option>
            </select>
            <input className="input" placeholder="Location" value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} />
            <input className="input" type="date" value={form.deadline} onChange={(e) => setForm({ ...form, deadline: e.target.value })} />
          </div>
          <input className="input" type="url" placeholder="Source URL (https://...)" value={form.source_url} onChange={(e) => setForm({ ...form, source_url: e.target.value })} />
          <textarea className="textarea" rows={2} required placeholder="Eligibility, role details, referral instructions..." value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
          <button type="submit" className="btn btn-primary btn-sm" style={{ alignSelf: "flex-start" }}>Publish Opportunity</button>
        </form>
      )}

      {msg && <div className="pill verified" style={{ alignSelf: "flex-start" }}>{msg}</div>}
      {error && <div className="pill pending" style={{ alignSelf: "flex-start" }}>{error}</div>}

      {loading ? (
        <div className="card muted">Loading opportunities...</div>
      ) : items.length === 0 ? (
        <div className="card muted" style={{ textAlign: "center", padding: 30 }}>No opportunities posted yet.</div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          {items.map((o) => (
            <div key={o.id} className="card">
              <div className="row-between">
                <div>
                  <span className="pill">{o.category}</span>
                  <h3 style={{ margin: "6px 0 2px", fontSize: 16 }}>{o.title}</h3>
                  <div className="muted">{o.organization} · {o.location} · Shared by {o.creator_name}</div>
                </div>
                <div className="muted">Deadline: <strong>{o.deadline || "Rolling"}</strong></div>
              </div>
              <p style={{ margin: "10px 0 12px", fontSize: 13.5 }}>{o.description}</p>
              <div className="row-between">
                <div className="row">
                  <button type="button" className={`btn btn-sm${o.has_applied ? "" : " btn-primary"}`} onClick={() => apply(o.id)}>
                    {o.has_applied ? "Applied ✓" : "Apply Now"}
                  </button>
                  <button type="button" className="btn btn-sm" onClick={() => toggleSave(o.id)}>
                    <Bookmark size={14} fill={o.is_saved ? "currentColor" : "none"} /> {o.is_saved ? "Saved" : "Save"}
                  </button>
                </div>
                {o.source_url && (
                  <a href={o.source_url} target="_blank" rel="noreferrer" className="btn btn-sm">
                    Source <ExternalLink size={13} />
                  </a>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </AppShell>
  );
}
