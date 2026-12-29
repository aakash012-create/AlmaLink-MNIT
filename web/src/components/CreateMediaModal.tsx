"use client";

import { useEffect, useRef, useState } from "react";
import { Film, ImagePlus, Link2, MapPin, Upload, X } from "lucide-react";
import type { FeedPost, ReelItem } from "@/lib/types";
import { apiRequest } from "@/services/api";

export type CreateMode = "post" | "reel";

const POST_CATEGORIES: { id: FeedPost["post_type"]; label: string }[] = [
  { id: "update", label: "Update" },
  { id: "question", label: "Question" },
  { id: "project", label: "Project" },
  { id: "story", label: "Story" },
];

function inferIsVideo(url: string): boolean {
  const clean = url.split("?")[0].toLowerCase();
  return clean.endsWith(".mp4") || clean.endsWith(".webm") || clean.endsWith(".mov");
}

interface Props {
  initialMode: CreateMode;
  showModeTabs?: boolean;
  onClose: () => void;
  onPostCreated?: (post: FeedPost) => void;
  onReelCreated?: (reel: ReelItem) => void;
}

export function CreateMediaModal({
  initialMode,
  showModeTabs = true,
  onClose,
  onPostCreated,
  onReelCreated,
}: Props) {
  const [mode, setMode] = useState<CreateMode>(initialMode);
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState("");
  const [mediaUrl, setMediaUrl] = useState("");
  const [showUrlInput, setShowUrlInput] = useState(false);

  // Post fields
  const [postType, setPostType] = useState<FeedPost["post_type"]>("update");
  const [title, setTitle] = useState("");
  const [caption, setCaption] = useState("");
  const [tagsText, setTagsText] = useState("");

  // Reel field
  const [campusSpot, setCampusSpot] = useState("");

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  function clearMedia() {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl("");
    setFile(null);
    setMediaUrl("");
    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  function switchMode(next: CreateMode) {
    if (next === mode) return;
    setError("");
    if (next === "reel" && file && !file.type.startsWith("video/")) {
      clearMedia();
    }
    setMode(next);
  }

  function handleFilePicked(selected: File | null) {
    if (!selected) return;
    setError("");
    if (mode === "reel" && !selected.type.startsWith("video/") && !inferIsVideo(selected.name)) {
      setError("Reels require a video file (.mp4, .webm, or .mov).");
      return;
    }
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setFile(selected);
    setMediaUrl("");
    setShowUrlInput(false);
    setPreviewUrl(URL.createObjectURL(selected));
  }

  const activePreview = previewUrl || mediaUrl.trim();
  const isVideoPreview = file
    ? file.type.startsWith("video/") || inferIsVideo(file.name)
    : inferIsVideo(activePreview) || mode === "reel";

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");

    if (mode === "reel") {
      if (!file && !mediaUrl.trim()) {
        setError("Choose a vertical video (.mp4/.webm/.mov) or paste a direct HTTPS video URL.");
        return;
      }
      setSubmitting(true);
      try {
        let created: ReelItem;
        if (file) {
          const fd = new FormData();
          fd.append("video_file", file);
          fd.append("caption", caption.trim());
          fd.append("campus_spot", campusSpot.trim());
          created = await apiRequest<ReelItem>("/reels/", { method: "POST", body: fd });
        } else {
          created = await apiRequest<ReelItem>("/reels/", {
            method: "POST",
            body: JSON.stringify({
              video_url: mediaUrl.trim(),
              caption: caption.trim(),
              campus_spot: campusSpot.trim(),
            }),
          });
        }
        onReelCreated?.(created);
        onClose();
      } catch (err) {
        setError(err instanceof Error ? err.message : "Could not upload reel.");
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (!file && !mediaUrl.trim() && !caption.trim()) {
      setError("Add a photo, video, or caption to share your post.");
      return;
    }

    setSubmitting(true);
    try {
      const tags = tagsText
        .split(",")
        .map((t) => t.trim().replace(/^#/, ""))
        .filter(Boolean);
      let created: FeedPost;
      if (file) {
        const fd = new FormData();
        fd.append("media_file", file);
        fd.append("post_type", postType);
        fd.append("title", title.trim());
        fd.append("body", caption.trim());
        fd.append("tags", JSON.stringify(tags));
        created = await apiRequest<FeedPost>("/posts/", { method: "POST", body: fd });
      } else {
        created = await apiRequest<FeedPost>("/posts/", {
          method: "POST",
          body: JSON.stringify({
            post_type: postType,
            title: title.trim(),
            body: caption.trim(),
            tags,
            media_url: mediaUrl.trim(),
          }),
        });
      }
      onPostCreated?.(created);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not publish post.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="ig-modal-backdrop" onClick={onClose} role="dialog" aria-modal="true" aria-label="Create new post or reel">
      <form className="ig-modal-card" onSubmit={handleSubmit} onClick={(e) => e.stopPropagation()}>
        <div className="ig-modal-header">
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={16} />
          </button>
          <strong style={{ fontSize: 15 }}>
            {mode === "reel" ? "New Reel" : "Create New Post"}
          </strong>
          <button type="submit" className="btn btn-primary btn-sm" disabled={submitting}>
            {submitting ? "Sharing..." : "Share"}
          </button>
        </div>

        {showModeTabs && (
          <div className="ig-mode-tabs" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={mode === "post"}
              className={`ig-mode-tab${mode === "post" ? " active" : ""}`}
              onClick={() => switchMode("post")}
            >
              <ImagePlus size={15} /> Post
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === "reel"}
              className={`ig-mode-tab${mode === "reel" ? " active" : ""}`}
              onClick={() => switchMode("reel")}
            >
              <Film size={15} /> Reel
            </button>
          </div>
        )}

        <div className="ig-modal-body">
          {error && <div className="pill pending" style={{ alignSelf: "flex-start" }}>{error}</div>}

          <input
            ref={fileInputRef}
            type="file"
            hidden
            accept={
              mode === "reel"
                ? "video/mp4,video/webm,video/quicktime,.mp4,.webm,.mov"
                : "image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm,video/quicktime,.jpg,.jpeg,.png,.webp,.gif,.mp4,.webm,.mov"
            }
            onChange={(e) => handleFilePicked(e.target.files?.[0] || null)}
          />

          {activePreview ? (
            <div className={`ig-preview-box${mode === "reel" ? " vertical" : ""}`}>
              {isVideoPreview ? (
                <video src={activePreview} controls playsInline muted loop className="ig-preview-media" />
              ) : (
                <img src={activePreview} alt="Upload preview" className="ig-preview-media" />
              )}
              <div className="ig-preview-actions">
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => fileInputRef.current?.click()}
                >
                  Change
                </button>
                <button type="button" className="btn btn-sm" onClick={clearMedia} aria-label="Remove media">
                  <X size={14} /> Remove
                </button>
              </div>
            </div>
          ) : (
            <div className="ig-dropzone" onClick={() => fileInputRef.current?.click()}>
              <div className="ig-dropzone-icon">
                {mode === "reel" ? <Film size={28} /> : <ImagePlus size={28} />}
              </div>
              <strong style={{ fontSize: 15 }}>
                {mode === "reel" ? "Pick a vertical video" : "Add a photo or video"}
              </strong>
              <span className="muted" style={{ fontSize: 12 }}>
                {mode === "reel"
                  ? "MP4, WebM or MOV (max 25 MB)"
                  : "JPG, PNG, WebP, GIF (max 10 MB) or Video (max 25 MB)"}
              </span>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                style={{ marginTop: 6 }}
                onClick={(e) => {
                  e.stopPropagation();
                  fileInputRef.current?.click();
                }}
              >
                <Upload size={14} /> Select from device
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={() => setShowUrlInput((v) => !v)}
            className="muted"
            style={{
              alignSelf: "flex-start",
              display: "inline-flex",
              alignItems: "center",
              gap: 5,
              border: 0,
              background: "transparent",
              cursor: "pointer",
              padding: 0,
              fontSize: 12,
              fontWeight: 600,
            }}
          >
            <Link2 size={13} /> {showUrlInput ? "Hide direct URL" : "Or paste direct HTTPS link"}
          </button>

          {showUrlInput && (
            <input
              className="input"
              type="url"
              placeholder={
                mode === "reel"
                  ? "https://alma-link-mnit.vercel.app/reels/campus.mp4"
                  : "https://alma-link-mnit.vercel.app/ads/iphone1.png"
              }
              value={mediaUrl}
              onChange={(e) => {
                if (previewUrl) {
                  URL.revokeObjectURL(previewUrl);
                  setPreviewUrl("");
                }
                setFile(null);
                setMediaUrl(e.target.value);
              }}
            />
          )}

          <textarea
            className="textarea"
            rows={3}
            placeholder={
              mode === "reel"
                ? "Write a reel caption... (e.g. Evening vibe at OAT)"
                : "Write a caption, share news, or ask seniors..."
            }
            maxLength={mode === "reel" ? 300 : 2200}
            value={caption}
            onChange={(e) => setCaption(e.target.value)}
          />

          {mode === "reel" ? (
            <div style={{ position: "relative" }}>
              <MapPin
                size={15}
                color="var(--muted)"
                style={{ position: "absolute", left: 10, top: "50%", transform: "translateY(-50%)" }}
              />
              <input
                className="input"
                style={{ paddingLeft: 32 }}
                placeholder="Add campus spot (e.g. VLTC, Prabha Bhawan, OAT)"
                maxLength={80}
                value={campusSpot}
                onChange={(e) => setCampusSpot(e.target.value)}
              />
            </div>
          ) : (
            <>
              <div className="row" style={{ flexWrap: "wrap", gap: 6 }}>
                {POST_CATEGORIES.map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    className={`btn btn-sm${postType === cat.id ? " btn-primary" : ""}`}
                    onClick={() => setPostType(cat.id)}
                  >
                    {cat.label}
                  </button>
                ))}
              </div>
              <input
                className="input"
                placeholder="Short headline (optional)"
                maxLength={180}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
              <input
                className="input"
                placeholder="Tags (comma-separated, e.g. VLTC, Blitz, DSA)"
                value={tagsText}
                onChange={(e) => setTagsText(e.target.value)}
              />
            </>
          )}
        </div>
      </form>
    </div>
  );
}
