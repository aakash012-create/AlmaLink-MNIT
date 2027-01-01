"use client";

import { useCallback, useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { useAuth } from "@/components/AuthContext";
import { readSwrCache, writeSwrCache } from "@/lib/swrCache";
import type { KnowledgeItem, LostFoundItem, MarketplaceItem, MemberProfile, MemoryItem, ProjectItem } from "@/lib/types";
import { apiRequest, unwrapList } from "@/services/api";

const TABS = [
  { id: "projects", label: "Projects (VLTC)", banner: "/assets/03-web-modules/03-projects-vltc-lab-banner-1200x280.svg", phase: "Phase 2" },
  { id: "marketplace", label: "Marketplace (Bazaar)", banner: "/assets/03-web-modules/04-marketplace-bazaar-banner-1200x280.svg", phase: "Phase 2" },
  { id: "lostfound", label: "Lost & Found", banner: "/assets/03-web-modules/05-lost-found-campus-path-1200x280.svg", phase: "Phase 2" },
  { id: "knowledge", label: "Knowledge Hub", banner: "/assets/03-web-modules/06-knowledge-hub-library-1200x280.svg", phase: "Phase 2" },
  { id: "skills", label: "Skill Graph", banner: "/assets/03-web-modules/09-skill-graph-jantar-1200x280.svg", phase: "Later" },
  { id: "memories", label: "Batch Memories", banner: "/assets/03-web-modules/10-batch-memories-hostel-1200x280.svg", phase: "Later" },
] as const;

export default function CampusModulesPage() {
  const { user } = useAuth();
  const [tab, setTab] = useState<(typeof TABS)[number]["id"]>("projects");
  const [projects, setProjects] = useState<ProjectItem[]>([]);
  const [listings, setListings] = useState<MarketplaceItem[]>([]);
  const [lostFound, setLostFound] = useState<LostFoundItem[]>([]);
  const [knowledge, setKnowledge] = useState<KnowledgeItem[]>([]);
  const [memories, setMemories] = useState<MemoryItem[]>([]);
  const [skillsAgg, setSkillsAgg] = useState<[string, number][]>([]);
  const [error, setError] = useState("");
  const [msg, setMsg] = useState("");

  // Compact create form fields
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [extra, setExtra] = useState("");
  const [extra2, setExtra2] = useState("");

  const active = TABS.find((t) => t.id === tab)!;

  const load = useCallback(async () => {
    if (!user) return;
    setError("");
    const cacheKey = `almalink_mod_${user.id}_${tab}`;
    const cached = readSwrCache<unknown>(cacheKey);
    if (cached) {
      if (tab === "projects") setProjects(cached as ProjectItem[]);
      if (tab === "marketplace") setListings(cached as MarketplaceItem[]);
      if (tab === "lostfound") setLostFound(cached as LostFoundItem[]);
      if (tab === "knowledge") setKnowledge(cached as KnowledgeItem[]);
      if (tab === "memories") setMemories(cached as MemoryItem[]);
      if (tab === "skills") setSkillsAgg(cached as [string, number][]);
    }
    try {
      if (tab === "projects") {
        const rows = unwrapList(await apiRequest<ProjectItem[] | { results: ProjectItem[] }>("/projects/"));
        setProjects(rows);
        writeSwrCache(cacheKey, rows);
      }
      if (tab === "marketplace") {
        const rows = unwrapList(await apiRequest<MarketplaceItem[] | { results: MarketplaceItem[] }>("/marketplace/"));
        setListings(rows);
        writeSwrCache(cacheKey, rows);
      }
      if (tab === "lostfound") {
        const rows = unwrapList(await apiRequest<LostFoundItem[] | { results: LostFoundItem[] }>("/lost-found/"));
        setLostFound(rows);
        writeSwrCache(cacheKey, rows);
      }
      if (tab === "knowledge") {
        const rows = unwrapList(await apiRequest<KnowledgeItem[] | { results: KnowledgeItem[] }>("/knowledge/"));
        setKnowledge(rows);
        writeSwrCache(cacheKey, rows);
      }
      if (tab === "memories") {
        const rows = unwrapList(await apiRequest<MemoryItem[] | { results: MemoryItem[] }>("/memories/"));
        setMemories(rows);
        writeSwrCache(cacheKey, rows);
      }
      if (tab === "skills") {
        const users = unwrapList(await apiRequest<MemberProfile[] | { results: MemberProfile[] }>("/users/"));
        const counts = new Map<string, number>();
        users.forEach((u) => (u.skills || []).forEach((s) => counts.set(s, (counts.get(s) || 0) + 1)));
        const agg = [...counts.entries()].sort((a, b) => b[1] - a[1]);
        setSkillsAgg(agg);
        writeSwrCache(cacheKey, agg);
      }
    } catch (err) {
      if (!cached) setError(err instanceof Error ? err.message : "Could not load module data.");
    }
  }, [user, tab]);

  useEffect(() => {
    setTitle(""); setBody(""); setExtra(""); setExtra2(""); setMsg("");
    load();
  }, [load]);

  async function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    try {
      if (tab === "projects") {
        await apiRequest("/projects/", {
          method: "POST",
          body: JSON.stringify({ title, summary: body, required_skills: extra.split(",").map((s) => s.trim()).filter(Boolean) }),
        });
      } else if (tab === "marketplace") {
        await apiRequest("/marketplace/", {
          method: "POST",
          body: JSON.stringify({ title, description: body, category: extra2 || "books", price_inr: Number(extra) || 0 }),
        });
      } else if (tab === "lostfound") {
        await apiRequest("/lost-found/", {
          method: "POST",
          body: JSON.stringify({ title, description: body, item_type: extra2 || "lost", location_description: extra }),
        });
      } else if (tab === "knowledge") {
        await apiRequest("/knowledge/", {
          method: "POST",
          body: JSON.stringify({ title, body, subject: extra, kind: extra2 || "qa" }),
        });
      } else if (tab === "memories") {
        await apiRequest("/memories/", {
          method: "POST",
          body: JSON.stringify({ title, story: body, batch_year: Number(extra) || new Date().getFullYear(), campus_spot: extra2 || "Hostel Courtyard" }),
        });
      }
      setTitle(""); setBody(""); setExtra(""); setExtra2("");
      setMsg("Saved.");
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save item.");
    }
  }

  async function applyProject(id: string) {
    await apiRequest(`/projects/${id}/apply/`, { method: "POST", body: JSON.stringify({ pitch: "" }) });
    setMsg("Teammate application sent.");
  }

  async function upvoteKnowledge(id: string) {
    const res = await apiRequest<{ upvotes: number }>(`/knowledge/${id}/upvote/`, { method: "POST" });
    setKnowledge((p) => p.map((k) => (k.id === id ? { ...k, upvotes: res.upvotes } : k)));
  }

  return (
    <AppShell>
      <div className="hero-banner" style={{ minHeight: 168 }}>
        <img className="bg-art" src={active.banner} alt={active.label} />
        <div className="overlay-content">
          <span className="pill">{active.phase} · Live Blueprint Module</span>
          <h2>{active.label}</h2>
          <p>Backed directly by the Django REST API (`/api/v1/`).</p>
        </div>
      </div>

      <div className="row" style={{ flexWrap: "wrap" }}>
        {TABS.map((t) => (
          <button key={t.id} type="button" onClick={() => setTab(t.id)} className={`btn btn-sm${tab === t.id ? " btn-primary" : ""}`}>
            {t.label}
          </button>
        ))}
      </div>

      {msg && <div className="pill verified" style={{ alignSelf: "flex-start" }}>{msg}</div>}
      {error && <div className="pill pending" style={{ alignSelf: "flex-start" }}>{error}</div>}

      {tab !== "skills" && (
        <form onSubmit={handleAdd} className="card" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <strong>Add New Entry</strong>
          <div className="grid-2">
            <input className="input" required placeholder="Title" value={title} onChange={(e) => setTitle(e.target.value)} />
            <input
              className="input"
              placeholder={
                tab === "projects" ? "Skills (comma-separated)" :
                tab === "marketplace" ? "Price (INR)" :
                tab === "lostfound" ? "Campus Location" :
                tab === "knowledge" ? "Subject" : "Batch Year (e.g. 2025)"
              }
              value={extra}
              onChange={(e) => setExtra(e.target.value)}
            />
          </div>
          {tab === "marketplace" && (
            <select className="select" value={extra2} onChange={(e) => setExtra2(e.target.value)}>
              <option value="books">Books &amp; Notes</option>
              <option value="cycles">Cycles</option>
              <option value="calculators">Calculators</option>
              <option value="electronics">Electronics</option>
              <option value="other">Hostel Essentials</option>
            </select>
          )}
          {tab === "lostfound" && (
            <select className="select" value={extra2} onChange={(e) => setExtra2(e.target.value)}>
              <option value="lost">Lost</option>
              <option value="found">Found</option>
            </select>
          )}
          {tab === "knowledge" && (
            <select className="select" value={extra2} onChange={(e) => setExtra2(e.target.value)}>
              <option value="qa">Subject Q&amp;A</option>
              <option value="resource">Learning Resource</option>
              <option value="interview">Interview Experience</option>
            </select>
          )}
          {tab === "memories" && (
            <input className="input" placeholder="Campus Spot (e.g. OAT, Gargi Courtyard)" value={extra2} onChange={(e) => setExtra2(e.target.value)} />
          )}
          <textarea className="textarea" rows={2} required placeholder="Details..." value={body} onChange={(e) => setBody(e.target.value)} />
          <button type="submit" className="btn btn-primary btn-sm" style={{ alignSelf: "flex-start" }}>Publish</button>
        </form>
      )}

      {tab === "projects" && (
        projects.length === 0 ? <div className="card muted">No projects posted yet.</div> :
        <div className="grid-2">
          {projects.map((p) => (
            <div key={p.id} className="card">
              <span className="pill verified">{p.status}</span>
              <h3 style={{ margin: "6px 0 4px" }}>{p.title}</h3>
              <p className="muted" style={{ margin: "0 0 10px" }}>{p.summary}</p>
              <div className="row" style={{ flexWrap: "wrap", marginBottom: 10 }}>{(p.required_skills || []).map((s) => <span key={s} className="pill tag">{s}</span>)}</div>
              <button type="button" className="btn btn-primary btn-sm" onClick={() => applyProject(p.id)}>Apply to Join</button>
            </div>
          ))}
        </div>
      )}

      {tab === "marketplace" && (
        listings.length === 0 ? <div className="card muted">No marketplace listings yet.</div> :
        <div className="grid-2">
          {listings.map((item) => (
            <div key={item.id} className="card">
              <div className="row-between">
                <span className="pill">{item.category}</span>
                <strong style={{ color: "var(--primary)" }}>&#8377;{item.price_inr}</strong>
              </div>
              <h3 style={{ margin: "6px 0 4px" }}>{item.title}</h3>
              <div className="muted">{item.condition} · Seller: {item.seller_name}</div>
              <p className="muted" style={{ margin: "6px 0 0" }}>{item.description}</p>
            </div>
          ))}
        </div>
      )}

      {tab === "lostfound" && (
        lostFound.length === 0 ? <div className="card muted">No lost or found reports yet.</div> :
        <div className="grid-2">
          {lostFound.map((it) => (
            <div key={it.id} className="card">
              <span className={`pill${it.item_type === "found" ? " verified" : " pending"}`}>{it.item_type.toUpperCase()}</span>
              <h3 style={{ margin: "6px 0 4px" }}>{it.title}</h3>
              <div className="muted">{it.location_description}</div>
              <p className="muted" style={{ margin: "6px 0 0" }}>{it.description}</p>
            </div>
          ))}
        </div>
      )}

      {tab === "knowledge" && (
        knowledge.length === 0 ? <div className="card muted">No knowledge posts yet.</div> :
        <div className="grid-2">
          {knowledge.map((k) => (
            <div key={k.id} className="card">
              <span className="pill">{k.subject || "General"} · {k.kind}</span>
              <h3 style={{ margin: "6px 0 4px" }}>{k.title}</h3>
              <p className="muted" style={{ margin: "0 0 8px" }}>{k.body}</p>
              <div className="row-between">
                <span className="muted">By {k.author_name}</span>
                <button type="button" className="btn btn-sm" onClick={() => upvoteKnowledge(k.id)}>▲ {k.upvotes}</button>
              </div>
            </div>
          ))}
        </div>
      )}

      {tab === "skills" && (
        <div className="card">
          <h3 style={{ marginTop: 0 }}>Live Campus Skill Graph</h3>
          {skillsAgg.length === 0 ? (
            <p className="muted">No member skills recorded yet. Add skills on your Profile or Onboarding page to populate the live graph.</p>
          ) : (
            <div className="row" style={{ flexWrap: "wrap", gap: 10 }}>
              {skillsAgg.map(([skill, count]) => (
                <span key={skill} className="pill" style={{ padding: "8px 14px", fontSize: 13 }}>{skill} ({count})</span>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === "memories" && (
        memories.length === 0 ? <div className="card muted">No batch memories shared yet.</div> :
        <div className="grid-2">
          {memories.map((mm) => (
            <div key={mm.id} className="card">
              <span className="pill">Batch {mm.batch_year} · {mm.campus_spot}</span>
              <h3 style={{ margin: "6px 0 4px" }}>{mm.title}</h3>
              <p className="muted" style={{ margin: "0 0 6px" }}>{mm.story}</p>
              <div className="muted">— {mm.author_name}</div>
            </div>
          ))}
        </div>
      )}
    </AppShell>
  );
}
