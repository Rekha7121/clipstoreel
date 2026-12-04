import { useState } from "react";
import {
  ArrowLeft,
  Calendar,
  Clock,
  Youtube,
  Instagram,
  Facebook,
  CheckCircle
} from "lucide-react";
import { createPost } from "../services/api";
import type { ContentPost, Platform } from "../types/content";

export interface ScheduleDraft {
  title: string;
  description: string;
  hashtags: string;
  video: File;
  thumbnail: File | null;
}

interface Props {
  draft: ScheduleDraft | null;
  onBack: () => void;
  onScheduled: (post: ContentPost) => void;
}

// Helper to get current local time formatted for datetime-local min attribute
function getMinDateTimeLocal() {
  const now = new Date();
  now.setMinutes(now.getMinutes() - now.getTimezoneOffset());
  return now.toISOString().slice(0, 16);
}

export default function SchedulePost({ draft, onBack, onScheduled }: Props) {
  const [selectedPlatforms, setSelectedPlatforms] = useState<Platform[]>([
    "YouTube",
    "Instagram",
    "Facebook"
  ]);
  const [scheduledDateTime, setScheduledDateTime] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [pastTimePopup, setPastTimePopup] = useState(false);

  if (!draft) {
    return (
      <div className="page-content">
        <button className="back-button" onClick={onBack}>
          <ArrowLeft size={17} /> Back to Create Post
        </button>
        <div className="error-message" style={{ marginTop: "16px" }}>
          No video selected to schedule. Please go back and select a video first.
        </div>
      </div>
    );
  }

  function togglePlatform(platform: Platform) {
    setSelectedPlatforms((prev) =>
      prev.includes(platform)
        ? prev.filter((p) => p !== platform)
        : [...prev, platform]
    );
  }

  async function handleConfirmSchedule(e: React.FormEvent) {
    e.preventDefault();
    setError("");

    if (!draft) {
      setError("No video selected to schedule.");
      return;
    }

    if (selectedPlatforms.length === 0) {
      setError(
        "Please select at least one platform (YouTube, Instagram, or Facebook)."
      );
      return;
    }

    if (!scheduledDateTime) {
      setError("Please select a date and time for the upload.");
      return;
    }

    const scheduledDate = new Date(scheduledDateTime);
    if (Number.isNaN(scheduledDate.getTime()) || scheduledDate <= new Date()) {
      setPastTimePopup(true);
      return;
    }

    try {
      setSaving(true);
      const data = new FormData();
      data.append("title", draft.title.trim());
      data.append("description", draft.description);
      data.append("hashtags", draft.hashtags);
      data.append("platforms", JSON.stringify(selectedPlatforms));
      data.append("scheduledAt", scheduledDate.toISOString());
      data.append("status", "Scheduled");
      data.append("video", draft.video);

      if (draft.thumbnail) {
        data.append("thumbnail", draft.thumbnail);
      }

      const savedPost = await createPost(data);
      onScheduled(savedPost);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to schedule post.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="page-content">
      <button className="back-button" onClick={onBack}>
        <ArrowLeft size={17} /> Back to Create Post
      </button>

      <div className="form-heading">
        <h2>Schedule Post</h2>
        <p>Choose when ClipStoreel should automatically upload your video.</p>
      </div>

      <form
        className="form-card"
        style={{ maxWidth: "600px" }}
        onSubmit={handleConfirmSchedule}
      >
        <h3>Video Summary</h3>
        <p style={{ margin: "4px 0 16px", color: "#475569", fontSize: "14px" }}>
          <strong>Title:</strong> {draft.title} <br />
          <strong>File:</strong> {draft.video.name}
        </p>

        {/* Platform Selection */}
        <div className="form-group">
          <label>Select Platforms to Schedule *</label>
          <div style={{ display: "flex", gap: "12px", flexWrap: "wrap", marginTop: "6px" }}>
            <button
              type="button"
              className={
                selectedPlatforms.includes("YouTube")
                  ? "primary-button"
                  : "secondary-button"
              }
              onClick={() => togglePlatform("YouTube")}
            >
              <Youtube size={17} />
              YouTube
              {selectedPlatforms.includes("YouTube") && <CheckCircle size={15} />}
            </button>

            <button
              type="button"
              className={
                selectedPlatforms.includes("Instagram")
                  ? "primary-button"
                  : "secondary-button"
              }
              onClick={() => togglePlatform("Instagram")}
            >
              <Instagram size={17} />
              Instagram
              {selectedPlatforms.includes("Instagram") && <CheckCircle size={15} />}
            </button>

            <button
              type="button"
              className={
                selectedPlatforms.includes("Facebook")
                  ? "primary-button"
                  : "secondary-button"
              }
              onClick={() => togglePlatform("Facebook")}
            >
              <Facebook size={17} />
              Facebook
              {selectedPlatforms.includes("Facebook") && <CheckCircle size={15} />}
            </button>
          </div>
        </div>

        {/* Date & Time Picker (Future only) */}
        <div className="form-group" style={{ marginTop: "16px" }}>
          <label htmlFor="scheduleTime">
            <Calendar size={15} style={{ verticalAlign: "middle", marginRight: "6px" }} />
            Upload Date &amp; Time *
          </label>
          <input
            id="scheduleTime"
            type="datetime-local"
            min={getMinDateTimeLocal()}
            value={scheduledDateTime}
            onChange={(e) => setScheduledDateTime(e.target.value)}
            required
          />
        </div>

        {error && (
          <div className="error-message" style={{ marginTop: "12px" }}>
            {error}
          </div>
        )}

        <div style={{ display: "flex", gap: "10px", marginTop: "20px" }}>
          <button type="submit" className="primary-button" disabled={saving}>
            <Clock size={17} />
            {saving ? "Scheduling..." : "Set Schedule"}
          </button>
          <button
            type="button"
            className="secondary-button"
            onClick={onBack}
            disabled={saving}
          >
            Cancel
          </button>
        </div>
      </form>

      {/* Past Time Warning Popup */}
      {pastTimePopup && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            backgroundColor: "rgba(0, 0, 0, 0.55)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 9999,
            padding: "16px"
          }}
        >
          <div
            style={{
              backgroundColor: "#ffffff",
              color: "#111827",
              borderRadius: "12px",
              maxWidth: "400px",
              width: "100%",
              padding: "24px",
              boxShadow: "0 20px 40px rgba(0, 0, 0, 0.25)"
            }}
          >
            <h3 style={{ margin: "0 0 10px 0", fontSize: "18px", fontWeight: 600 }}>
              Invalid Schedule Time
            </h3>
            <p style={{ margin: "0 0 20px 0", fontSize: "14px", color: "#4b5563" }}>
              You cannot schedule a video for a past date or time. Please select a future time.
            </p>
            <div style={{ display: "flex", justifyContent: "flex-end" }}>
              <button
                type="button"
                className="primary-button"
                onClick={() => setPastTimePopup(false)}
              >
                OK
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}