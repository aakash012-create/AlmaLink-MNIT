"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ChevronLeft, ChevronRight, Eye, ImagePlus, MapPin, Plus, Send, Trash2, X,
} from "lucide-react";
import { Avatar } from "@/components/Avatar";
import { useAuth } from "@/components/AuthContext";
import type { ConversationItem, StoryBgStyle, StoryGroup } from "@/lib/types";
import { optimizeImageUrl } from "@/lib/mediaUrl";
import { apiRequest } from "@/services/api";

const BG_OPTIONS: { id: StoryBgStyle; label: string }[] = [
  { id: "sunset", label: "Sunset" },
  { id: "indigo", label: "Indigo" },
  { id: "ocean", label: "Ocean" },
  { id: "emerald", label: "Emerald" },
  { id: "berry", label: "Berry" },
  { id: "gold", label: "Gold" },
];

function timeAgo(iso: string): string {
  const diffMin = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 60000));
  if (diffMin < 1) return "just now";
  if (diffMin < 60) return `${diffMin}m ago`;
  const h = Math.floor(diffMin / 60);
  return `${h}h ago`;
}

export function StoriesBar({ onToast }: { onToast?: (msg: string) => void }) {
  const { user, profile } = useAuth();
  const router = useRouter();
  const [groups, setGroups] = useState<StoryGroup[]>([]);
  const [viewerGroupIdx, setViewerGroupIdx] = useState<number | null>(null);
  const [viewerStoryIdx, setViewerStoryIdx] = useState(0);
  const [progress, setProgress] = useState(0);
  const [replyDraft, setReplyDraft] = useState("");
  const [showCreate, setShowCreate] = useState(false);
  const [caption, setCaption] = useState("");
  const [campusSpot, setCampusSpot] = useState("");
  const [bgStyle, setBgStyle] = useState<StoryBgStyle>("sunset");
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const loadStories = useCallback(async () => {
    if (!user) return;
    try {
      const data = await apiRequest<StoryGroup[]>("/stories/");
      setGroups(Array.isArray(data) ? data : []);
    } catch {}
  }, [user]);

  useEffect(() => {
    loadStories();
  }, [loadStories]);

  const activeGroup = viewerGroupIdx !== null ? groups[viewerGroupIdx] || null : null;
  const activeStory = activeGroup ? activeGroup.stories[viewerStoryIdx] || null : null;

  // Mark viewed & auto-advance story every 5.5s
  useEffect(() => {
    if (!activeGroup || !activeStory || !user) return;
    setProgress(0);
    if (!activeGroup.is_mine) {
      apiRequest<{ views_count: number }>(`/stories/${activeStory.id}/view/`, { method: "POST" })
        .then((res) => {
          setGroups((prev) =>
            prev.map((g, gIdx) => {
              if (gIdx !== viewerGroupIdx) return g;
              const nextStories = g.stories.map((s) =>
                s.id === activeStory.id ? { ...s, is_viewed: true, views_count: res.views_count } : s
              );
              return { ...g, stories: nextStories, has_unseen: nextStories.some((s) => !s.is_viewed) };
            })
          );
        })
        .catch(() => {});
    }

    const durationMs = 5500;
    const stepMs = 80;
    const start = Date.now();
    const timer = window.setInterval(() => {
      const pct = Math.min(100, ((Date.now() - start) / durationMs) * 100);
      setProgress(pct);
      if (pct >= 100) {
        window.clearInterval(timer);
        if (viewerStoryIdx + 1 < activeGroup.stories.length) {
          setViewerStoryIdx((i) => i + 1);
        } else if (viewerGroupIdx !== null && viewerGroupIdx + 1 < groups.length) {
          setViewerGroupIdx(viewerGroupIdx + 1);
          setViewerStoryIdx(0);
        } else {
          setViewerGroupIdx(null);
        }
      }
    }, stepMs);
    return () => window.clearInterval(timer);
  }, [activeStory?.id, viewerGroupIdx, viewerStoryIdx]); // eslint-disable-line react-hooks/exhaustive-deps

  function goPrev() {
    if (!activeGroup) return;
    if (viewerStoryIdx > 0) setViewerStoryIdx((i) => i - 1);
    else if (viewerGroupIdx !== null && viewerGroupIdx > 0) {
      const prevG = groups[viewerGroupIdx - 1];
      setViewerGroupIdx(viewerGroupIdx - 1);
      setViewerStoryIdx(Math.max(0, prevG.stories.length - 1));
    }
  }

  function goNext() {
    if (!activeGroup) return;
    if (viewerStoryIdx + 1 < activeGroup.stories.length) setViewerStoryIdx((i) => i + 1);
    else if (viewerGroupIdx !== null && viewerGroupIdx + 1 < groups.length) {
      setViewerGroupIdx(viewerGroupIdx + 1);
      setViewerStoryIdx(0);
    } else {
      setViewerGroupIdx(null);
    }
  }

  function onPickFile(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    if (f.size > 5 * 1024 * 1024) {
      setError("Photo must be 5 MB or smaller.");
      return;
    }
    setError("");
    setPhotoFile(f);
    setPhotoPreview(URL.createObjectURL(f));
  }

  function closeCreate() {
    if (photoPreview) URL.revokeObjectURL(photoPreview);
    setShowCreate(false);
    setCaption("");
    setCampusSpot("");
    setPhotoFile(null);
    setPhotoPreview("");
    setError("");
  }

  async function publishStory(e: React.FormEvent) {
    e.preventDefault();
    if (!caption.trim() && !photoFile) {
      setError("Add a photo or short message.");
      return;
    }
    setSubmitting(true);
    setError("");
    try {
      const fd = new FormData();
      if (photoFile) fd.append("image", photoFile);
      fd.append("caption", caption.trim());
      fd.append("campus_spot", campusSpot.trim());
      fd.append("bg_style", bgStyle);
      await apiRequest("/stories/", { method: "POST", body: fd });
      closeCreate();
      await loadStories();
      onToast?.("Story posted for 24h!");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not post story.");
    } finally {
      setSubmitting(false);
    }
  }

  async function deleteCurrentStory() {
    if (!activeStory || !activeGroup) return;
    try {
      await apiRequest(`/stories/${activeStory.id}/`, { method: "DELETE" });
      await loadStories();
      setViewerGroupIdx(null);
      setViewerStoryIdx(0);
      onToast?.("Story deleted.");
    } catch {}
  }

  async function replyToStory(e: React.FormEvent) {
    e.preventDefault();
    if (!activeStory || !activeGroup || activeGroup.is_mine || !replyDraft.trim()) return;
    const text = replyDraft.trim();
    setReplyDraft("");
    try {
      const conv = await apiRequest<ConversationItem>("/conversations/", {
        method: "POST",
        body: JSON.stringify({ recipient_id: activeGroup.author_id }),
      });
      await apiRequest(`/conversations/${conv.id}/messages/`, {
        method: "POST",
        body: JSON.stringify({ body: `Replied to your story: ${text}` }),
      });
      setViewerGroupIdx(null);
      onToast?.("Reply sent in DM!");
      router.push(`/messages?chat=${conv.id}`);
    } catch {}
  }

  const myGroupIndex = groups.findIndex((g) => g.is_mine);
  const myGroup = myGroupIndex >= 0 ? groups[myGroupIndex] : null;
  const otherGroups = groups.filter((g) => !g.is_mine);

  return (
    <>
      <div className="stories-bar" aria-label="24-hour Campus Stories">
        {/* Your Story */}
        <button
          type="button"
          className="story-bubble"
          onClick={() => {
            if (myGroup) {
              setViewerGroupIdx(myGroupIndex);
              setViewerStoryIdx(0);
            } else {
              setShowCreate(true);
            }
          }}
        >
          <div className={`story-ring${myGroup ? " unseen" : " mine-empty"}`}>
            <div className="story-ring-inner">
              <Avatar name={profile?.display_name || user?.email} src={profile?.avatar_url} size={48} round />
            </div>
            <span
              className="story-add-badge"
              onClick={(e) => {
                e.stopPropagation();
                setShowCreate(true);
              }}
              aria-label="Add story"
              title="Add story"
            >
              <Plus size={12} strokeWidth={3} />
            </span>
          </div>
          <span className="story-label">{myGroup ? "Your Story" : "Add Story"}</span>
        </button>

        {/* Other members' active 24h stories */}
        {otherGroups.map((g) => {
          const idx = groups.findIndex((x) => x.author_id === g.author_id);
          return (
            <button
              key={g.author_id}
              type="button"
              className="story-bubble"
              onClick={() => {
                setViewerGroupIdx(idx);
                const firstUnseen = g.stories.findIndex((s) => !s.is_viewed);
                setViewerStoryIdx(firstUnseen >= 0 ? firstUnseen : 0);
              }}
            >
              <div className={`story-ring${g.has_unseen ? " unseen" : ""}`}>
                <div className="story-ring-inner">
                  <Avatar name={g.author_name} src={g.author_avatar_url} size={48} round />
                </div>
              </div>
              <span className="story-label">{g.author_name.split(" ")[0]}</span>
            </button>
          );
        })}
      </div>

      {/* Create Story Modal */}
      {showCreate && (
        <div className="ig-modal-backdrop" onClick={closeCreate}>
          <form className="ig-modal-card" onClick={(e) => e.stopPropagation()} onSubmit={publishStory}>
            <div className="ig-modal-header">
              <strong>Add 24h Campus Story</strong>
              <button type="button" className="icon-btn" onClick={closeCreate} aria-label="Close">
                <X size={15} />
              </button>
            </div>
            <div className="ig-modal-body" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <div
                className={photoPreview ? "" : `story-bg-${bgStyle}`}
                style={{
                  position: "relative",
                  height: 220,
                  borderRadius: 14,
                  overflow: "hidden",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  padding: 18,
                  color: "#fff",
                  textAlign: "center",
                  background: photoPreview ? "#0B1220" : undefined,
                }}
              >
                {photoPreview ? (
                  <>
                    <img src={photoPreview} alt="Story preview" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                    {caption && (
                      <div style={{ position: "absolute", bottom: 10, left: 12, right: 12, background: "rgba(0,0,0,0.58)", borderRadius: 10, padding: "6px 10px", fontSize: 13.5 }}>
                        {caption}
                      </div>
                    )}
                  </>
                ) : (
                  <div style={{ fontSize: 18, fontWeight: 700, lineHeight: 1.35, textShadow: "0 2px 10px rgba(0,0,0,0.28)" }}>
                    {caption || "Share a quick campus moment..."}
                  </div>
                )}
              </div>

              <div className="row" style={{ gap: 6, flexWrap: "wrap", justifyContent: "space-between" }}>
                <input ref={fileInputRef} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={onPickFile} />
                <button type="button" className="btn btn-sm" onClick={() => fileInputRef.current?.click()}>
                  <ImagePlus size={14} /> {photoFile ? "Change Photo" : "Upload Photo"}
                </button>
                {photoFile ? (
                  <button type="button" className="btn btn-sm" onClick={() => { setPhotoFile(null); setPhotoPreview(""); }}>
                    Text Snap
                  </button>
                ) : (
                  <div className="row" style={{ gap: 5 }}>
                    {BG_OPTIONS.map((bg) => (
                      <button
                        key={bg.id}
                        type="button"
                        className={`story-bg-${bg.id}`}
                        aria-label={bg.label}
                        onClick={() => setBgStyle(bg.id)}
                        style={{
                          width: 22, height: 22, borderRadius: "50%", cursor: "pointer",
                          border: bgStyle === bg.id ? "2px solid var(--ink)" : "1px solid rgba(255,255,255,0.6)",
                        }}
                      />
                    ))}
                  </div>
                )}
              </div>

              <input
                className="input"
                placeholder="Caption or message (e.g. Maggi at canteen?)"
                value={caption}
                onChange={(e) => setCaption(e.target.value)}
                maxLength={240}
              />
              <input
                className="input"
                placeholder="Campus spot (optional, e.g. VLTC, OAT, Hostel)"
                value={campusSpot}
                onChange={(e) => setCampusSpot(e.target.value)}
                maxLength={60}
              />
              {error && <div className="pill pending" style={{ alignSelf: "flex-start" }}>{error}</div>}
              <button type="submit" className="btn btn-primary" disabled={submitting}>
                {submitting ? "Posting..." : "Post Story (24h)"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Full-Screen Story Viewer */}
      {activeGroup && activeStory && (
        <div className="story-viewer-backdrop" onClick={() => setViewerGroupIdx(null)}>
          <div className="story-viewer-frame" onClick={(e) => e.stopPropagation()}>
            {/* Progress segments */}
            <div className="story-progress-row">
              {activeGroup.stories.map((s, idx) => (
                <div key={s.id} className="story-progress-seg">
                  <div
                    className="story-progress-fill"
                    style={{
                      width: idx < viewerStoryIdx ? "100%" : idx === viewerStoryIdx ? `${progress}%` : "0%",
                    }}
                  />
                </div>
              ))}
            </div>

            {/* Header */}
            <div
              className="row-between"
              style={{
                position: "absolute", top: 20, left: 12, right: 12, zIndex: 6,
                textShadow: "0 1px 6px rgba(0,0,0,0.6)",
              }}
            >
              <div className="row" style={{ gap: 8, minWidth: 0 }}>
                <Avatar name={activeGroup.author_name} src={activeGroup.author_avatar_url} size={34} round style={{ border: "1.5px solid #fff" }} />
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 700, fontSize: 13.5, color: "#fff" }}>{activeGroup.author_name}</div>
                  <div style={{ fontSize: 11, color: "rgba(255,255,255,0.86)", display: "flex", alignItems: "center", gap: 4 }}>
                    <span>{timeAgo(activeStory.created_at)}</span>
                    {activeStory.campus_spot && <><span>·</span><MapPin size={10} /><span>{activeStory.campus_spot}</span></>}
                  </div>
                </div>
              </div>
              <div className="row" style={{ gap: 6 }}>
                {activeGroup.is_mine && (
                  <button type="button" className="reels-top-btn" onClick={deleteCurrentStory} aria-label="Delete story">
                    <Trash2 size={16} />
                  </button>
                )}
                <button type="button" className="reels-top-btn" onClick={() => setViewerGroupIdx(null)} aria-label="Close story">
                  <X size={18} />
                </button>
              </div>
            </div>

            {/* Story Body */}
            <div
              className={activeStory.media_url ? "" : `story-bg-${activeStory.bg_style || "sunset"}`}
              style={{
                flex: 1, position: "relative", display: "flex", alignItems: "center", justifyContent: "center",
                padding: activeStory.media_url ? 0 : 28,
              }}
            >
              {activeStory.media_url ? (
                <>
                  <img
                    src={optimizeImageUrl(activeStory.media_url, 1200)}
                    alt={activeStory.caption || "Campus story"}
                    style={{ width: "100%", height: "100%", objectFit: "cover" }}
                  />
                  {activeStory.caption && (
                    <div
                      style={{
                        position: "absolute", left: 16, right: 16, bottom: 72,
                        background: "rgba(0,0,0,0.58)", color: "#fff", padding: "10px 14px",
                        borderRadius: 12, fontSize: 14, textAlign: "center",
                      }}
                    >
                      {activeStory.caption}
                    </div>
                  )}
                </>
              ) : (
                <div style={{ color: "#fff", fontSize: 22, fontWeight: 800, textAlign: "center", lineHeight: 1.35 }}>
                  {activeStory.caption}
                </div>
              )}

              {/* Tap Left / Right Navigation */}
              <button
                type="button"
                onClick={goPrev}
                aria-label="Previous story"
                style={{
                  position: "absolute", left: 0, top: 70, bottom: 70, width: "32%",
                  background: "transparent", border: 0, cursor: "pointer",
                  display: "flex", alignItems: "center", justifyContent: "flex-start", paddingLeft: 8, color: "rgba(255,255,255,0.55)",
                }}
              >
                <ChevronLeft size={24} />
              </button>
              <button
                type="button"
                onClick={goNext}
                aria-label="Next story"
                style={{
                  position: "absolute", right: 0, top: 70, bottom: 70, width: "32%",
                  background: "transparent", border: 0, cursor: "pointer",
                  display: "flex", alignItems: "center", justifyContent: "flex-end", paddingRight: 8, color: "rgba(255,255,255,0.55)",
                }}
              >
                <ChevronRight size={24} />
              </button>
            </div>

            {/* Footer: views count (owner) or Reply in DM */}
            <div style={{ padding: "10px 12px", background: "rgba(0,0,0,0.72)", borderTop: "1px solid rgba(255,255,255,0.12)" }}>
              {activeGroup.is_mine ? (
                <div className="row" style={{ gap: 6, color: "#fff", fontSize: 13 }}>
                  <Eye size={15} />
                  <span>{activeStory.views_count} {activeStory.views_count === 1 ? "view" : "views"}</span>
                </div>
              ) : (
                <form onSubmit={replyToStory} className="row" style={{ gap: 8 }}>
                  <input
                    className="input"
                    style={{ background: "rgba(255,255,255,0.14)", color: "#fff", border: "1px solid rgba(255,255,255,0.28)" }}
                    placeholder={`Reply to ${activeGroup.author_name.split(" ")[0]}...`}
                    value={replyDraft}
                    onChange={(e) => setReplyDraft(e.target.value)}
                  />
                  <button type="submit" className="btn btn-primary btn-sm" disabled={!replyDraft.trim()}>
                    <Send size={14} />
                  </button>
                </form>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
