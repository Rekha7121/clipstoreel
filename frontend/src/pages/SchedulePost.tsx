// Core React hooks and types for form submission and state updates
import React, { useEffect, useState } from "react";
// Lucide icons for navigation, date/time scheduling, social platforms, and selection checkmarks
import {
  ArrowLeft,
  Calendar,
  Clock,
  Youtube,
  Instagram,
  Facebook,
  CheckCircle
} from "lucide-react";
// Reusable stage popup modal (no progress bars)
import StatusModal from "../components/StatusModal";
import type {
  PlatformProgressItem,
  StatusModalVariant
} from "../components/StatusModal";
// Backend API helper and shared domain types
import { createPost } from "../services/api";
import type { ContentPost, Platform } from "../types/content";

// Draft data passed from CreatePost into SchedulePost
export interface ScheduleDraft {
  title: string;
  description: string;
  hashtags: string;
  video: File;
  thumbnail: File | null;
  isShort?: boolean;
  platforms?: Platform[];
}

// Props passed from App.tsx into SchedulePost
interface Props {
  draft: ScheduleDraft | null;
  onBack: () => void;
  onScheduled: (post: ContentPost) => void;
}

// Format current local date/time in YYYY-MM-DDTHH:mm format for datetime-local min validation
function getMinDateTimeLocal() {
  const now = new Date();
  now.setMinutes(now.getMinutes() - now.getTimezoneOffset());
  return now.toISOString().slice(0, 16);
}

// Map Platform labels to StatusModal PlatformKey values
function toPlatformKey(platform: Platform): "youtube" | "instagram" | "facebook" {
  if (platform === "YouTube") return "youtube";
  if (platform === "Instagram") return "instagram";
  return "facebook";
}

// SchedulePost view: lets user pick target platforms and future date/time for scheduled publishing
export default function SchedulePost({ draft, onBack, onScheduled }: Props) {
  // Default to draft.platforms when provided from Schedule ▾ dropdown, otherwise all three platforms
  const [selectedPlatforms, setSelectedPlatforms] = useState<Platform[]>(
    draft?.platforms && draft.platforms.length > 0
      ? draft.platforms
      : ["YouTube", "Instagram", "Facebook"]
  );
  // Selected local date & time string from datetime-local input
  const [scheduledDateTime, setScheduledDateTime] = useState("");
  // True while submitting scheduled post request to backend
  const [saving, setSaving] = useState(false);
  // Inline form error banner text
  const [error, setError] = useState("");

  // Stage popup state (powered by StatusModal, zero progress bars)
  const [modalOpen, setModalOpen] = useState(false);
  const [modalVariant, setModalVariant] = useState<StatusModalVariant>("warning");
  const [modalStage, setModalStage] = useState("Schedule Validation");
  const [modalTitle, setModalTitle] = useState("");
  const [modalMessage, setModalMessage] = useState("");
  const [modalPlatforms, setModalPlatforms] = useState<PlatformProgressItem[]>([]);
  const [modalScheduledFor, setModalScheduledFor] = useState<string | undefined>(
    undefined
  );
  const [pendingSavedPost, setPendingSavedPost] = useState<ContentPost | null>(
    null
  );

  // Sync selected platforms if a new draft with specific platforms arrives
  useEffect(() => {
    if (draft?.platforms && draft.platforms.length > 0) {
      setSelectedPlatforms(draft.platforms);
    }
  }, [draft]);

  // Helper to show a warning or error popup using StatusModal
  function showStagePopup(options: {
    variant: StatusModalVariant;
    stageLabel: string;
    title: string;
    message: string;
    platforms?: PlatformProgressItem[];
    scheduledFor?: string;
  }) {
    setModalVariant(options.variant);
    setModalStage(options.stageLabel);
    setModalTitle(options.title);
    setModalMessage(options.message);
    setModalPlatforms(options.platforms || []);
    setModalScheduledFor(options.scheduledFor);
    setModalOpen(true);
  }

  // Handle closing the stage popup; if a post was scheduled successfully, advance to scheduled view
  function handleCloseModal() {
    setModalOpen(false);
    if (pendingSavedPost && modalVariant === "success") {
      const completedPost = pendingSavedPost;
      setPendingSavedPost(null);
      onScheduled(completedPost);
    }
  }

  // Render empty state if user navigated directly to Schedule Post without a draft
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

  // Toggle an individual platform on or off in the schedule selection
  function togglePlatform(platform: Platform) {
    setSelectedPlatforms((prev) =>
      prev.includes(platform)
        ? prev.filter((p) => p !== platform)
        : [...prev, platform]
    );
  }

  // Validate schedule inputs, display stage progress popup, and save scheduled post via API
  async function handleConfirmSchedule(e: React.FormEvent) {
    e.preventDefault();
    setError("");

    if (!draft) {
      const msg = "No video selected to schedule.";
      setError(msg);
      showStagePopup({
        variant: "warning",
        stageLabel: "Stage 1: Validation",
        title: "Missing Video Draft",
        message: msg
      });
      return;
    }

    if (selectedPlatforms.length === 0) {
      const msg =
        "Please select at least one platform (YouTube, Instagram, or Facebook).";
      setError(msg);
      showStagePopup({
        variant: "warning",
        stageLabel: "Stage 1: Validation",
        title: "No Platform Selected",
        message: msg
      });
      return;
    }

    if (!scheduledDateTime) {
      const msg = "Please select a date and time for the upload.";
      setError(msg);
      showStagePopup({
        variant: "warning",
        stageLabel: "Stage 1: Validation",
        title: "Missing Schedule Time",
        message: msg
      });
      return;
    }

    const scheduledDate = new Date(scheduledDateTime);
    // Reject invalid dates or times in the past
    if (Number.isNaN(scheduledDate.getTime()) || scheduledDate <= new Date()) {
      showStagePopup({
        variant: "warning",
        stageLabel: "Stage 1: Validation",
        title: "Invalid Schedule Time",
        message:
          "You cannot schedule a video for a past date or time. Please select a future time."
      });
      return;
    }

    const formattedTime = scheduledDate.toLocaleString();
    const isShortVideo = Boolean(draft.isShort);

    // Show active scheduling stage popup with per-platform status nodes (no progress bars)
    showStagePopup({
      variant: "loading",
      stageLabel: "Stage 2: Scheduling",
      title: "Saving Schedule",
      message:
        "Scheduling YouTube via YouTube Studio and queueing Instagram/Facebook via Supabase...",
      scheduledFor: formattedTime,
      platforms: selectedPlatforms.map((plat) => ({
        platform: toPlatformKey(plat),
        label: plat,
        state: "active",
        detail:
          plat === "YouTube"
            ? isShortVideo && draft.thumbnail
              ? "Scheduling on YouTube Studio (thumbnail skipped for Short)"
              : "Scheduling on YouTube Studio..."
            : draft.thumbnail
            ? "Uploading video & thumbnail to schedule queue..."
            : "Uploading video to schedule queue..."
      }))
    });

    try {
      setSaving(true);

      const data = new FormData();
      data.append("title", draft.title.trim());
      data.append("description", draft.description);
      data.append("hashtags", draft.hashtags);
      data.append("platforms", JSON.stringify(selectedPlatforms));
      data.append("scheduledAt", scheduledDate.toISOString());
      data.append("status", "Scheduled");
      data.append("isShort", String(isShortVideo));
      data.append("video", draft.video);

      if (draft.thumbnail) {
        data.append("thumbnail", draft.thumbnail);
      }

      const savedPost = await createPost(data);
      setPendingSavedPost(savedPost);

      // Show completion summary popup before transitioning to scheduled posts view
      showStagePopup({
        variant: "success",
        stageLabel: "Stage 3: Scheduled",
        title: "Schedule Confirmed",
        message: `Your post "${draft.title.trim()}" has been scheduled.`,
        scheduledFor: formattedTime,
        platforms: selectedPlatforms.map((plat) => ({
          platform: toPlatformKey(plat),
          label: plat,
          state: "success",
          detail:
            plat === "YouTube"
              ? isShortVideo && draft.thumbnail
                ? "Scheduled on YouTube Studio (Short thumbnail skipped)"
                : "Scheduled on YouTube Studio"
              : draft.thumbnail
              ? "Scheduled in queue with thumbnail"
              : "Scheduled in queue"
        }))
      });
    } catch (err) {
      const errMsg =
        err instanceof Error ? err.message : "Failed to schedule post.";
      setError(errMsg);

      showStagePopup({
        variant: "error",
        stageLabel: "Stage 2: Error",
        title: "Scheduling Failed",
        message: errMsg,
        scheduledFor: formattedTime,
        platforms: selectedPlatforms.map((plat) => ({
          platform: toPlatformKey(plat),
          label: plat,
          state: "failed",
          detail: errMsg
        }))
      });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="page-content">
      {/* Return to CreatePost view */}
      <button className="back-button" onClick={onBack}>
        <ArrowLeft size={17} /> Back to Create Post
      </button>

      {/* Page title and subtitle */}
      <div className="form-heading">
        <h2>Schedule Post</h2>
        <p>Choose when ClipStoreel should automatically upload your video.</p>
      </div>

      {/* Main scheduling form card */}
      <form
        className="form-card"
        style={{ maxWidth: "600px" }}
        onSubmit={handleConfirmSchedule}
      >
        <h3>Video Summary</h3>
        <p style={{ margin: "4px 0 16px", color: "#64748b", fontSize: "14px" }}>
          <strong style={{ color: "#0f172a" }}>Title:</strong> {draft.title}{" "}
          <br />
          <strong style={{ color: "#0f172a" }}>File:</strong> {draft.video.name}
          {draft.thumbnail && (
            <>
              <br />
              <strong style={{ color: "#0f172a" }}>Thumbnail:</strong>{" "}
              {draft.thumbnail.name}
              {draft.isShort
                ? " (Instagram & Facebook only — skipped for YouTube Short)"
                : " (YouTube, Instagram & Facebook)"}
            </>
          )}
        </p>

        {/* Platform toggle buttons */}
        <div className="form-group">
          <label>Select Platforms to Schedule *</label>
          <div
            style={{
              display: "flex",
              gap: "12px",
              flexWrap: "wrap",
              marginTop: "6px"
            }}
          >
            <button
              type="button"
              className={
                selectedPlatforms.includes("YouTube")
                  ? "primary-button"
                  : "secondary-button"
              }
              onClick={() => togglePlatform("YouTube")}
            >
              <Youtube size={17} color="#ff0033" />
              YouTube
              {selectedPlatforms.includes("YouTube") && (
                <CheckCircle size={15} color="#06b6d4" />
              )}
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
              <Instagram size={17} color="#e1306c" />
              Instagram
              {selectedPlatforms.includes("Instagram") && (
                <CheckCircle size={15} color="#06b6d4" />
              )}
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
              <Facebook size={17} color="#1877f2" />
              Facebook
              {selectedPlatforms.includes("Facebook") && (
                <CheckCircle size={15} color="#06b6d4" />
              )}
            </button>
          </div>
        </div>

        {/* Future-only date & time picker */}
        <div className="form-group" style={{ marginTop: "16px" }}>
          <label htmlFor="scheduleTime">
            <Calendar
              size={15}
              color="#2563eb"
              style={{ verticalAlign: "middle", marginRight: "6px" }}
            />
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

        {/* Inline validation/error banner */}
        {error && (
          <div className="error-message" style={{ marginTop: "12px" }}>
            {error}
          </div>
        )}

        {/* Submit and cancel actions */}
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

      {/* Reusable Stage Popup Modal (no progress bars) */}
      <StatusModal
        open={modalOpen}
        variant={modalVariant}
        stageLabel={modalStage}
        title={modalTitle}
        message={modalMessage}
        scheduledFor={modalScheduledFor}
        platforms={modalPlatforms}
        onClose={handleCloseModal}
      />
    </div>
  );
}