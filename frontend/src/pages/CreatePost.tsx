// Core React hooks and types for component state, lifecycle effects, outside clicks, and nodes
import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
// Lucide icons for navigation, platforms, actions, and status indicators
import {
  ArrowLeft,
  UploadCloud,
  Youtube,
  Instagram,
  Facebook,
  CheckCircle,
  ExternalLink,
  Loader2,
  Clock,
  ChevronDown,
  Sparkles
} from "lucide-react";

// Media uploader & preview subcomponents
import VideoUploader from "../components/VideoUploader";
import ThumbnailUploader from "../components/ThumbnailUploader";
import VideoPreview from "../components/VideoPreview";
// Phase 2 reusable stage popup modal (no progress bars)
import StatusModal from "../components/StatusModal";
import type {
  PlatformProgressItem,
  StatusModalVariant
} from "../components/StatusModal";

// API helpers and shared domain/OAuth types
import {
  createPost,
  publishPost,
  getSocialAccounts,
  connectYouTube,
  connectInstagram,
  connectFacebook
} from "../services/api";
import type { SocialAccount } from "../services/api";
import type { ContentPost, Platform } from "../types/content";
import type { OAuthPopupState } from "../App";
import type { ScheduleDraft } from "./SchedulePost";

// Optional extra fields returned per platform inside publishPost result.results
interface PlatformPublishEntry {
  url?: string;
  error?: string;
  success?: boolean;
}

// Props passed from App.tsx into CreatePost
interface Props {
  onBack: () => void;
  onSave?: (data: FormData) => Promise<void>;
  socialAccounts?: SocialAccount[];
  onRefreshAccounts?: () => Promise<SocialAccount[]>;
  onShowOAuthPopup?: (popup: OAuthPopupState | null) => void;
  onOpenSchedule?: (draft: ScheduleDraft) => void;
}

// CreatePost view: handles post metadata, media selection, smart Short thumbnail rules, and Upload/Schedule actions
export default function CreatePost({
  onBack,
  socialAccounts,
  onShowOAuthPopup,
  onOpenSchedule
}: Props) {
  // Post form state fields
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [hashtags, setHashtags] = useState("");
  const [video, setVideo] = useState<File | null>(null);
  // True when selected video matches Short dimensions/duration (skips YouTube thumbnail, keeps IG & FB thumbnail)
  const [isShort, setIsShort] = useState(false);
  const [thumbnail, setThumbnail] = useState<File | null>(null);

  // Connected social accounts list (kept in sync with App.tsx)
  const [accounts, setAccounts] = useState<SocialAccount[]>(socialAccounts || []);
  // Tracks which platform OAuth connection is currently opening ("youtube" | "instagram" | "facebook" | null)
  const [connectingPlatform, setConnectingPlatform] = useState<string | null>(null);

  // Saved draft record and active preview targets
  const [savedPost, setSavedPost] = useState<ContentPost | null>(null);
  const [previewPlatforms, setPreviewPlatforms] = useState<Platform[]>([
    "YouTube",
    "Instagram",
    "Facebook"
  ]);

  // Upload & feedback banners
  const [publishingTarget, setPublishingTarget] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState("");
  const [youtubeUrl, setYoutubeUrl] = useState("");
  const [facebookUrl, setFacebookUrl] = useState("");
  const [error, setError] = useState("");

  // Dropdown visibility state for "Upload ▾" and "Schedule ▾" menus
  const [openMenu, setOpenMenu] = useState<"upload" | "schedule" | null>(null);
  const actionBarRef = useRef<HTMLDivElement | null>(null);

  // Stage popup state (powered by StatusModal, zero progress bars)
  const [stageModalOpen, setStageModalOpen] = useState(false);
  const [stageVariant, setStageVariant] = useState<StatusModalVariant>("loading");
  const [stageLabel, setStageLabel] = useState("Stage 1: Preparation");
  const [stageTitle, setStageTitle] = useState("");
  const [stageMessage, setStageMessage] = useState("");
  const [stagePlatforms, setStagePlatforms] = useState<PlatformProgressItem[]>([]);
  const [lastRetryFn, setLastRetryFn] = useState<(() => void) | null>(null);

  // Close open action dropdowns when clicking outside the action control area
  useEffect(() => {
    function handleOutsideClick(event: MouseEvent) {
      if (
        actionBarRef.current &&
        !actionBarRef.current.contains(event.target as Node)
      ) {
        setOpenMenu(null);
      }
    }

    document.addEventListener("mousedown", handleOutsideClick);
    return () => document.removeEventListener("mousedown", handleOutsideClick);
  }, []);

  // Inspect video metadata on selection to detect Shorts (vertical/square and <= 180s) without blocking popups
  function handleVideoSelect(file: File | null) {
    setVideo(file);
    setIsShort(false);

    if (!file) return;

    const tempUrl = URL.createObjectURL(file);
    const videoEl = document.createElement("video");
    videoEl.preload = "metadata";

    videoEl.onloadedmetadata = () => {
      URL.revokeObjectURL(tempUrl);

      // Vertical or square frame + Short duration threshold (up to 3 minutes)
      const isVerticalOrSquare = videoEl.videoHeight >= videoEl.videoWidth;
      const isShortDuration = videoEl.duration <= 180;

      if (isVerticalOrSquare && isShortDuration) {
        setIsShort(true);
      }
    };

    videoEl.onerror = () => {
      URL.revokeObjectURL(tempUrl);
      setIsShort(false);
    };

    videoEl.src = tempUrl;
  }

  // Sync local socialAccounts whenever App.tsx refreshes connections after OAuth
  useEffect(() => {
    if (socialAccounts) {
      setAccounts(socialAccounts);
      setConnectingPlatform(null);
    }
  }, [socialAccounts]);

  // Fallback account fetch on mount if parent did not pass socialAccounts
  useEffect(() => {
    if (!socialAccounts) {
      getSocialAccounts()
        .then((data) => setAccounts(data))
        .catch(() => {});
    }
  }, [socialAccounts]);

  // Resolve connected account records per platform
  const ytAccount = accounts.find(
    (a) => a.platform === "youtube" && a.connected
  );
  const igAccount = accounts.find(
    (a) => a.platform === "instagram" && a.connected
  );
  const fbAccount = accounts.find(
    (a) => a.platform === "facebook" && a.connected
  );

  // Helper to check if a given platform is currently connected
  function isPlatformConnected(platform: Platform): boolean {
    if (platform === "YouTube") return Boolean(ytAccount);
    if (platform === "Instagram") return Boolean(igAccount);
    return Boolean(fbAccount);
  }

  // Open OAuth connection flow for a selected platform from the top status bar
  async function handleQuickConnect(
    platform: "youtube" | "instagram" | "facebook"
  ) {
    setError("");
    const label =
      platform === "youtube"
        ? "YouTube"
        : platform === "instagram"
        ? "Instagram"
        : "Facebook";

    try {
      setConnectingPlatform(platform);
      if (platform === "youtube") {
        await connectYouTube();
      } else if (platform === "instagram") {
        await connectInstagram();
      } else {
        await connectFacebook();
      }
    } catch (err) {
      const message =
        err instanceof Error ? err.message : `Unable to connect ${label}.`;

      if (onShowOAuthPopup) {
        onShowOAuthPopup({
          title: `${label} Connection Issue`,
          message
        });
      } else {
        setError(message);
      }
      setConnectingPlatform(null);
    }
  }

  // Reset previously created post state whenever user edits fields or media
  function resetSavedState() {
    if (savedPost) {
      setSavedPost(null);
      setYoutubeUrl("");
      setFacebookUrl("");
    }
  }

  // Map Platform display names to StatusModal PlatformKey identifiers
  function toPlatformKey(platform: Platform): "youtube" | "instagram" | "facebook" {
    if (platform === "YouTube") return "youtube";
    if (platform === "Instagram") return "instagram";
    return "facebook";
  }

  // Helper to show a validation or error popup via StatusModal
  function openValidationPopup(
    title: string,
    message: string,
    retryAction?: () => void
  ) {
    setStageVariant("warning");
    setStageLabel("Stage 1: Validation");
    setStageTitle(title);
    setStageMessage(message);
    setStagePlatforms([]);
    setLastRetryFn(() => retryAction || null);
    setStageModalOpen(true);
  }

  // Save draft post (if needed) and upload to chosen platform(s) while updating stage popup nodes
  async function handleDirectUpload(targetPlatforms: Platform[]) {
    setOpenMenu(null);
    setError("");
    setSuccessMessage("");

    // Guard 1: Title is required
    if (!title.trim()) {
      const msg = "Please enter a video title before uploading.";
      setError(msg);
      openValidationPopup("Missing Video Title", msg);
      return;
    }

    // Guard 2: Video file is required
    if (!video) {
      const msg = "Please select a video file before uploading.";
      setError(msg);
      openValidationPopup("No Video Selected", msg);
      return;
    }

    // Filter out any target platforms that are not connected
    const connectedTargets = targetPlatforms.filter((p) =>
      isPlatformConnected(p)
    );

    if (connectedTargets.length === 0) {
      const msg = `Selected platform (${targetPlatforms.join(", ")}) is not connected. Connect the account first.`;
      setError(msg);
      openValidationPopup("Account Not Connected", msg);
      return;
    }

    const label = connectedTargets.join(" & ");
    setPreviewPlatforms(connectedTargets);

    // Initialize stage popup with queued platform nodes (no progress bars)
    const initialNodes: PlatformProgressItem[] = connectedTargets.map(
      (plat) => ({
        platform: toPlatformKey(plat),
        label: plat,
        state: "queued",
        detail:
          plat === "YouTube" && isShort && thumbnail
            ? "Queued (Short detected: thumbnail skipped for YouTube)"
            : thumbnail
            ? "Queued with thumbnail"
            : "Queued"
      })
    );

    setStageVariant("loading");
    setStageLabel(
      savedPost ? "Stage 2: Publishing" : "Stage 1 & 2: Saving & Publishing"
    );
    setStageTitle(`Uploading to ${label}`);
    setStageMessage(
      savedPost
        ? "Sending your saved post to the selected platform(s)..."
        : "Saving your post draft and media to the server..."
    );
    setStagePlatforms(initialNodes);
    setLastRetryFn(() => () => handleDirectUpload(targetPlatforms));
    setStageModalOpen(true);

    try {
      setPublishingTarget(label);

      let postToPublish = savedPost;

      // Step 1: Save draft & upload video + thumbnail + isShort flag if not yet saved
      if (!postToPublish) {
        const data = new FormData();
        data.append("title", title.trim());
        data.append("description", description);
        data.append("hashtags", hashtags);
        data.append("platforms", JSON.stringify(connectedTargets));
        data.append("scheduledAt", "");
        data.append("status", "Draft");
        // Inform backend whether video is a Short so YouTube skips thumbnail while IG & FB apply it
        data.append("isShort", String(isShort));
        data.append("video", video);

        // Attach thumbnail for all platforms; backend applies to IG & FB and skips YouTube if isShort=true
        if (thumbnail) {
          data.append("thumbnail", thumbnail);
        }

        postToPublish = await createPost(data);
        setSavedPost(postToPublish);
      }

      // Mark selected platform nodes as active while publishPost runs
      setStageLabel("Stage 2: Publishing");
      setStageMessage("Publishing media and applying platform thumbnail rules...");
      setStagePlatforms(
        connectedTargets.map((plat) => ({
          platform: toPlatformKey(plat),
          label: plat,
          state: "active",
          detail:
            plat === "YouTube" && isShort && thumbnail
              ? "Publishing Short (thumbnail skipped for YouTube)"
              : thumbnail
              ? "Publishing with thumbnail..."
              : "Publishing video..."
        }))
      );

      // Step 2: Publish saved post to selected platform(s)
      const result = await publishPost(postToPublish.id, connectedTargets);
      const rawResults = (result.results || {}) as Record<
        string,
        PlatformPublishEntry | undefined
      >;

      // Build final per-platform result nodes safely across all union shapes
      const finalNodes: PlatformProgressItem[] = connectedTargets.map(
        (plat) => {
          const key = toPlatformKey(plat);
          const platformRes = rawResults[key];
          const failed =
            Boolean(platformRes?.error) || platformRes?.success === false;

          return {
            platform: key,
            label: plat,
            state: failed ? "failed" : "success",
            detail: failed
              ? platformRes?.error || "Publishing failed on this platform."
              : plat === "YouTube" && isShort && thumbnail
              ? "Published as Short (thumbnail skipped for YouTube)"
              : thumbnail
              ? "Published with thumbnail applied"
              : "Published successfully",
            url: platformRes?.url
          };
        }
      );

      const anyFailed = finalNodes.some((n) => n.state === "failed");
      const allFailed = finalNodes.every((n) => n.state === "failed");

      setSavedPost({ ...postToPublish, status: allFailed ? "Failed" : "Published" });

      if (rawResults.youtube?.url) {
        setYoutubeUrl(rawResults.youtube.url);
      }
      if (rawResults.facebook?.url) {
        setFacebookUrl(rawResults.facebook.url);
      }

      const finalMsg =
        result.message || `Uploaded to ${label} successfully!`;
      setSuccessMessage(finalMsg);

      setStageVariant(allFailed ? "error" : anyFailed ? "warning" : "success");
      setStageLabel("Stage 3: Complete");
      setStageTitle(
        allFailed
          ? "Upload Encountered Errors"
          : anyFailed
          ? "Partial Upload Completed"
          : `Uploaded to ${label}`
      );
      setStageMessage(finalMsg);
      setStagePlatforms(finalNodes);
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : "Upload failed.";
      setError(errMsg);

      setStageVariant("error");
      setStageLabel("Stage 2: Error");
      setStageTitle("Upload Failed");
      setStageMessage(errMsg);
      setStagePlatforms(
        connectedTargets.map((plat) => ({
          platform: toPlatformKey(plat),
          label: plat,
          state: "failed",
          detail: errMsg
        }))
      );
    } finally {
      setPublishingTarget(null);
    }
  }

  // Validate draft and open SchedulePost with current form data, thumbnail, and isShort flag
  function handleGoToSchedule(preselectedPlatforms?: Platform[]) {
    setOpenMenu(null);
    setError("");

    if (!title.trim()) {
      const msg = "Please enter a video title before scheduling.";
      setError(msg);
      openValidationPopup("Missing Video Title", msg);
      return;
    }

    if (!video) {
      const msg = "Please select a video file before scheduling.";
      setError(msg);
      openValidationPopup("No Video Selected", msg);
      return;
    }

    const targets =
      preselectedPlatforms && preselectedPlatforms.length > 0
        ? preselectedPlatforms.filter((p) => isPlatformConnected(p))
        : (["YouTube", "Instagram", "Facebook"] as Platform[]).filter((p) =>
            isPlatformConnected(p)
          );

    if (preselectedPlatforms && targets.length === 0) {
      const msg = `Selected platform (${preselectedPlatforms.join(", ")}) is not connected.`;
      setError(msg);
      openValidationPopup("Account Not Connected", msg);
      return;
    }

    // Pass draft including isShort and thumbnail so scheduling honors the exact same rules
    onOpenSchedule?.({
      title: title.trim(),
      description,
      hashtags,
      video,
      thumbnail,
      isShort,
      platforms: targets
    } as ScheduleDraft);
  }

  // Build dropdown item list for Upload ▾ and Schedule ▾ (normalize null to undefined for TS)
  const platformOptions: {
    platform: Platform;
    label: string;
    accountLabel?: string;
    icon: ReactNode;
  }[] = [
    {
      platform: "YouTube",
      label: "YouTube",
      accountLabel: ytAccount?.account_name ?? undefined,
      icon: <Youtube size={16} color="#ff0033" />
    },
    {
      platform: "Instagram",
      label: "Instagram",
      accountLabel: igAccount?.account_name
        ? `@${igAccount.account_name}`
        : undefined,
      icon: <Instagram size={16} color="#e1306c" />
    },
    {
      platform: "Facebook",
      label: "Facebook",
      accountLabel: fbAccount?.account_name ?? undefined,
      icon: <Facebook size={16} color="#1877f2" />
    }
  ];

  return (
    <div className="page-content">
      {/* Return to Dashboard view */}
      <button className="back-button" onClick={onBack}>
        <ArrowLeft size={17} />
        Back to Dashboard
      </button>

      {/* Page heading */}
      <div className="form-heading">
        <h2>Create New Post</h2>
        <p>
          Add your video details and upload or schedule directly to YouTube,
          Instagram, and Facebook.
        </p>
      </div>

      {/* Top Connected Accounts & Quick-Connect Status Bar */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))",
          gap: "12px",
          marginBottom: "20px"
        }}
      >
        {/* YouTube connection status card */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "12px 16px",
            borderRadius: "10px",
            border: "1px solid #cbd5e1",
            background: "#ffffff"
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
            <Youtube size={22} color="#ff0033" />
            <div>
              <div style={{ fontSize: "13px", fontWeight: 600, color: "#0f172a" }}>
                YouTube:{" "}
                {ytAccount
                  ? ytAccount.account_name || "Connected Channel"
                  : "Not connected"}
              </div>
              {ytAccount && (
                <span
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "4px",
                    fontSize: "12px",
                    color: "#06b6d4",
                    fontWeight: 500
                  }}
                >
                  <CheckCircle size={12} /> Connected
                </span>
              )}
            </div>
          </div>

          {!ytAccount && (
            <button
              type="button"
              className="primary-button"
              style={{ padding: "6px 12px", fontSize: "13px" }}
              onClick={() => handleQuickConnect("youtube")}
              disabled={connectingPlatform !== null}
            >
              {connectingPlatform === "youtube" ? (
                <Loader2 size={14} />
              ) : (
                <>
                  Connect <ExternalLink size={13} />
                </>
              )}
            </button>
          )}
        </div>

        {/* Instagram connection status card */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "12px 16px",
            borderRadius: "10px",
            border: "1px solid #cbd5e1",
            background: "#ffffff"
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
            <Instagram size={22} color="#e1306c" />
            <div>
              <div style={{ fontSize: "13px", fontWeight: 600, color: "#0f172a" }}>
                Instagram:{" "}
                {igAccount
                  ? `@${igAccount.account_name || "Connected Account"}`
                  : "Not connected"}
              </div>
              {igAccount && (
                <span
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "4px",
                    fontSize: "12px",
                    color: "#06b6d4",
                    fontWeight: 500
                  }}
                >
                  <CheckCircle size={12} /> Connected
                </span>
              )}
            </div>
          </div>

          {!igAccount && (
            <button
              type="button"
              className="primary-button"
              style={{ padding: "6px 12px", fontSize: "13px" }}
              onClick={() => handleQuickConnect("instagram")}
              disabled={connectingPlatform !== null}
            >
              {connectingPlatform === "instagram" ? (
                <Loader2 size={14} />
              ) : (
                <>
                  Connect <ExternalLink size={13} />
                </>
              )}
            </button>
          )}
        </div>

        {/* Facebook connection status card */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "12px 16px",
            borderRadius: "10px",
            border: "1px solid #cbd5e1",
            background: "#ffffff"
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
            <Facebook size={22} color="#1877f2" />
            <div>
              <div style={{ fontSize: "13px", fontWeight: 600, color: "#0f172a" }}>
                Facebook:{" "}
                {fbAccount
                  ? fbAccount.account_name || "Connected Page"
                  : "Not connected"}
              </div>
              {fbAccount && (
                <span
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "4px",
                    fontSize: "12px",
                    color: "#06b6d4",
                    fontWeight: 500
                  }}
                >
                  <CheckCircle size={12} /> Connected
                </span>
              )}
            </div>
          </div>

          {!fbAccount && (
            <button
              type="button"
              className="primary-button"
              style={{ padding: "6px 12px", fontSize: "13px" }}
              onClick={() => handleQuickConnect("facebook")}
              disabled={connectingPlatform !== null}
            >
              {connectingPlatform === "facebook" ? (
                <Loader2 size={14} />
              ) : (
                <>
                  Connect <ExternalLink size={13} />
                </>
              )}
            </button>
          )}
        </div>
      </div>

      {/* Main Post Form + Sticky Live Video Preview */}
      <div className="create-layout">
        <form className="form-main" onSubmit={(event) => event.preventDefault()}>
          {/* Metadata card: title, description, hashtags */}
          <section className="form-card">
            <h3>Basic Information</h3>

            <div className="form-group">
              <label htmlFor="title">Video Title *</label>
              <input
                id="title"
                type="text"
                placeholder="Enter your video title"
                value={title}
                onChange={(event) => {
                  setTitle(event.target.value);
                  resetSavedState();
                }}
                maxLength={200}
              />
            </div>

            <div className="form-group">
              <label htmlFor="description">Description</label>
              <textarea
                id="description"
                rows={4}
                placeholder="Write your video description..."
                value={description}
                onChange={(event) => {
                  setDescription(event.target.value);
                  resetSavedState();
                }}
              />
            </div>

            <div className="form-group">
              <label htmlFor="hashtags">Hashtags</label>
              <input
                id="hashtags"
                type="text"
                placeholder="#shorts #reels #clipstoreel"
                value={hashtags}
                onChange={(event) => {
                  setHashtags(event.target.value);
                  resetSavedState();
                }}
              />
            </div>
          </section>

          {/* Media card: video file + thumbnail + smart Short thumbnail note */}
          <section className="form-card">
            <h3>Media Upload</h3>
            <div className="upload-grid">
              <VideoUploader
                file={video}
                onChange={(file) => {
                  handleVideoSelect(file);
                  resetSavedState();
                }}
              />
              <div>
                <ThumbnailUploader
                  file={thumbnail}
                  onChange={(file) => {
                    setThumbnail(file);
                    resetSavedState();
                  }}
                />
                {/* Inline smart-thumbnail indicator (no popup): clarifies Short bypass for YouTube */}
                {video && (
                  <div
                    style={{
                      marginTop: "10px",
                      padding: "9px 12px",
                      borderRadius: "8px",
                      fontSize: "11px",
                      lineHeight: 1.45,
                      backgroundColor: isShort ? "#ecfeff" : "#eff6ff",
                      border: isShort
                        ? "1px solid rgba(6, 182, 212, 0.4)"
                        : "1px solid #bfdbfe",
                      color: "#0f172a",
                      display: "flex",
                      alignItems: "flex-start",
                      gap: "7px"
                    }}
                  >
                    <Sparkles
                      size={14}
                      color={isShort ? "#06b6d4" : "#2563eb"}
                      style={{ flexShrink: 0, marginTop: "1px" }}
                    />
                    <span>
                      {isShort
                        ? "Short video detected: thumbnail applies to Instagram & Facebook only (skipped automatically for YouTube)."
                        : "Standard video: thumbnail applies to YouTube, Instagram, and Facebook."}
                    </span>
                  </div>
                )}
              </div>
            </div>
          </section>

          {/* Inline error banner */}
          {error && <div className="error-message">{error}</div>}

          {/* Inline success banner with external links */}
          {successMessage && (
            <div className="oauth-info">
              <CheckCircle size={19} />
              <p>
                {successMessage}
                {youtubeUrl && (
                  <a
                    href={youtubeUrl}
                    target="_blank"
                    rel="noreferrer"
                    style={{
                      fontWeight: 600,
                      textDecoration: "underline",
                      marginLeft: "8px",
                      color: "#2563eb"
                    }}
                  >
                    Watch on YouTube
                  </a>
                )}
                {facebookUrl && (
                  <a
                    href={facebookUrl}
                    target="_blank"
                    rel="noreferrer"
                    style={{
                      fontWeight: 600,
                      textDecoration: "underline",
                      marginLeft: "8px",
                      color: "#2563eb"
                    }}
                  >
                    View on Facebook
                  </a>
                )}
              </p>
            </div>
          )}

          {/* Action card: Two dropdown buttons ("Upload ▾" and "Schedule ▾") */}
          <section
            ref={actionBarRef}
            className="form-card"
            style={{ border: "1.5px solid #2563eb", position: "relative" }}
          >
            <h3>Ready to Publish{title.trim() ? `: ${title.trim()}` : ""}</h3>
            <p style={{ marginBottom: "16px", color: "#64748b", fontSize: "12px" }}>
              Select an action from <strong>Upload</strong> to publish immediately or{" "}
              <strong>Schedule</strong> to pick a date and time.
            </p>

            <div style={{ display: "flex", gap: "12px", flexWrap: "wrap" }}>
              {/* 1. UPLOAD DROPDOWN BUTTON */}
              <div style={{ position: "relative" }}>
                <button
                  type="button"
                  className="primary-button"
                  disabled={Boolean(publishingTarget)}
                  onClick={() =>
                    setOpenMenu((prev) => (prev === "upload" ? null : "upload"))
                  }
                >
                  <UploadCloud size={17} />
                  {publishingTarget ? publishingTarget : "Upload"}
                  <ChevronDown size={15} />
                </button>

                {openMenu === "upload" && (
                  <div
                    role="menu"
                    style={{
                      position: "absolute",
                      bottom: "calc(100% + 8px)",
                      left: 0,
                      minWidth: "245px",
                      backgroundColor: "#ffffff",
                      border: "1px solid #cbd5e1",
                      borderRadius: "10px",
                      boxShadow: "0 16px 32px rgba(15, 23, 42, 0.16)",
                      padding: "6px",
                      zIndex: 50
                    }}
                  >
                    {/* Upload to All connected platforms */}
                    <button
                      type="button"
                      onClick={() =>
                        handleDirectUpload(["YouTube", "Instagram", "Facebook"])
                      }
                      style={{
                        width: "100%",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: "8px",
                        padding: "10px 12px",
                        border: "none",
                        borderRadius: "7px",
                        backgroundColor: "#eff6ff",
                        color: "#2563eb",
                        fontSize: "12px",
                        fontWeight: 700,
                        textAlign: "left"
                      }}
                    >
                      <span style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                        <UploadCloud size={15} />
                        Upload to All
                      </span>
                      <span style={{ fontSize: "10px", fontWeight: 600 }}>YT · IG · FB</span>
                    </button>

                    <div
                      style={{
                        height: "1px",
                        backgroundColor: "#e2e8f0",
                        margin: "6px 0"
                      }}
                    />

                    {/* Per-platform upload options */}
                    {platformOptions.map((opt) => {
                      const connected = isPlatformConnected(opt.platform);
                      return (
                        <button
                          key={opt.platform}
                          type="button"
                          onClick={() => handleDirectUpload([opt.platform])}
                          style={{
                            width: "100%",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "space-between",
                            gap: "8px",
                            padding: "9px 12px",
                            border: "none",
                            borderRadius: "7px",
                            backgroundColor: "transparent",
                            color: connected ? "#0f172a" : "#94a3b8",
                            fontSize: "12px",
                            fontWeight: 500,
                            textAlign: "left"
                          }}
                        >
                          <span style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                            {opt.icon}
                            Upload to {opt.label}
                          </span>
                          <span
                            style={{
                              fontSize: "10px",
                              color: connected ? "#06b6d4" : "#94a3b8",
                              fontWeight: 600
                            }}
                          >
                            {connected
                              ? opt.accountLabel || "Connected"
                              : "Not connected"}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* 2. SCHEDULE DROPDOWN BUTTON */}
              <div style={{ position: "relative" }}>
                <button
                  type="button"
                  className="secondary-button"
                  disabled={Boolean(publishingTarget)}
                  onClick={() =>
                    setOpenMenu((prev) =>
                      prev === "schedule" ? null : "schedule"
                    )
                  }
                  style={{ borderColor: "#2563eb", color: "#2563eb" }}
                >
                  <Clock size={17} />
                  Schedule
                  <ChevronDown size={15} />
                </button>

                {openMenu === "schedule" && (
                  <div
                    role="menu"
                    style={{
                      position: "absolute",
                      bottom: "calc(100% + 8px)",
                      left: 0,
                      minWidth: "245px",
                      backgroundColor: "#ffffff",
                      border: "1px solid #cbd5e1",
                      borderRadius: "10px",
                      boxShadow: "0 16px 32px rgba(15, 23, 42, 0.16)",
                      padding: "6px",
                      zIndex: 50
                    }}
                  >
                    {/* Schedule to All connected platforms */}
                    <button
                      type="button"
                      onClick={() =>
                        handleGoToSchedule(["YouTube", "Instagram", "Facebook"])
                      }
                      style={{
                        width: "100%",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: "8px",
                        padding: "10px 12px",
                        border: "none",
                        borderRadius: "7px",
                        backgroundColor: "#ecfeff",
                        color: "#0f172a",
                        fontSize: "12px",
                        fontWeight: 700,
                        textAlign: "left"
                      }}
                    >
                      <span style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                        <Clock size={15} color="#06b6d4" />
                        Schedule to All
                      </span>
                      <span style={{ fontSize: "10px", color: "#06b6d4" }}>
                        YT · IG · FB
                      </span>
                    </button>

                    <div
                      style={{
                        height: "1px",
                        backgroundColor: "#e2e8f0",
                        margin: "6px 0"
                      }}
                    />

                    {/* Per-platform schedule options */}
                    {platformOptions.map((opt) => {
                      const connected = isPlatformConnected(opt.platform);
                      return (
                        <button
                          key={opt.platform}
                          type="button"
                          onClick={() => handleGoToSchedule([opt.platform])}
                          style={{
                            width: "100%",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "space-between",
                            gap: "8px",
                            padding: "9px 12px",
                            border: "none",
                            borderRadius: "7px",
                            backgroundColor: "transparent",
                            color: connected ? "#0f172a" : "#94a3b8",
                            fontSize: "12px",
                            fontWeight: 500,
                            textAlign: "left"
                          }}
                        >
                          <span style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                            {opt.icon}
                            Schedule to {opt.label}
                          </span>
                          <span
                            style={{
                              fontSize: "10px",
                              color: connected ? "#06b6d4" : "#94a3b8",
                              fontWeight: 600
                            }}
                          >
                            {connected
                              ? opt.accountLabel || "Connected"
                              : "Not connected"}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </section>
        </form>

        {/* Sticky right-column video & metadata preview */}
        <VideoPreview
          video={video}
          thumbnail={thumbnail}
          title={title}
          description={description}
          hashtags={hashtags}
          platforms={previewPlatforms}
        />
      </div>

      {/* Stage-by-stage StatusModal (no progress bars) */}
      <StatusModal
        open={stageModalOpen}
        variant={stageVariant}
        stageLabel={stageLabel}
        title={stageTitle}
        message={stageMessage}
        platforms={stagePlatforms}
        onRetry={lastRetryFn || undefined}
        onClose={() => setStageModalOpen(false)}
      />
    </div>
  );
}