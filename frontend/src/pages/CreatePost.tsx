import { useEffect, useState } from "react";
import {
  ArrowLeft,
  UploadCloud,
  Youtube,
  Instagram,
  Facebook,
  CheckCircle,
  ExternalLink,
  Loader2,
  Clock
} from "lucide-react";

import VideoUploader from "../components/VideoUploader";
import ThumbnailUploader from "../components/ThumbnailUploader";
import VideoPreview from "../components/VideoPreview";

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

interface Props {
  onBack: () => void;
  onSave?: (data: FormData) => Promise<void>;
  socialAccounts?: SocialAccount[];
  onRefreshAccounts?: () => Promise<SocialAccount[]>;
  onShowOAuthPopup?: (popup: OAuthPopupState | null) => void;
  onOpenSchedule?: (draft: ScheduleDraft) => void;
}

export default function CreatePost({
  onBack,
  socialAccounts,
  onShowOAuthPopup,
  onOpenSchedule
}: Props) {
  // Post form fields
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [hashtags, setHashtags] = useState("");
  const [video, setVideo] = useState<File | null>(null);
  const [showShortPopup, setShowShortPopup] = useState(false);
  const [thumbnail, setThumbnail] = useState<File | null>(null);

  // Connected social accounts state (synced with App.tsx)
  const [accounts, setAccounts] = useState<SocialAccount[]>(socialAccounts || []);
  const [connectingPlatform, setConnectingPlatform] = useState<string | null>(null);

  // Publishing & feedback state
  const [savedPost, setSavedPost] = useState<ContentPost | null>(null);
  const [previewPlatforms, setPreviewPlatforms] = useState<Platform[]>([
    "YouTube",
    "Instagram",
    "Facebook"
  ]);
  const [publishingTarget, setPublishingTarget] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState("");
  const [youtubeUrl, setYoutubeUrl] = useState("");
  const [facebookUrl, setFacebookUrl] = useState("");
  const [error, setError] = useState("");

  // Detect YouTube Shorts (vertical/square and <= 3 minutes) when a video is selected
  function handleVideoSelect(file: File | null) {
    setVideo(file);
    setShowShortPopup(false);
    if (!file) return;

    const tempUrl = URL.createObjectURL(file);
    const videoEl = document.createElement("video");
    videoEl.preload = "metadata";

    videoEl.onloadedmetadata = () => {
      URL.revokeObjectURL(tempUrl);

      const isVerticalOrSquare = videoEl.videoHeight >= videoEl.videoWidth;
      const isShortDuration = videoEl.duration <= 180; // YouTube Shorts: up to 3 minutes

      if (isVerticalOrSquare && isShortDuration) {
        setShowShortPopup(true);
      }
    };

    videoEl.onerror = () => {
      URL.revokeObjectURL(tempUrl);
    };

    videoEl.src = tempUrl;
  }

  // Keep local accounts in sync whenever App.tsx refreshes them after OAuth
  useEffect(() => {
    if (socialAccounts) {
      setAccounts(socialAccounts);
      setConnectingPlatform(null);
    }
  }, [socialAccounts]);

  // Fallback fetch on mount if socialAccounts prop was not passed
  useEffect(() => {
    if (!socialAccounts) {
      getSocialAccounts()
        .then((data) => setAccounts(data))
        .catch(() => {});
    }
  }, [socialAccounts]);

  // Find connected YouTube, Instagram, and Facebook accounts
  const ytAccount = accounts.find(
    (a) => a.platform === "youtube" && a.connected
  );
  const igAccount = accounts.find(
    (a) => a.platform === "instagram" && a.connected
  );
  const fbAccount = accounts.find(
    (a) => a.platform === "facebook" && a.connected
  );

  // Quick-connect handler for the top status bar buttons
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

  // Clear saved post reference whenever user edits form fields or media
  function resetSavedState() {
    if (savedPost) {
      setSavedPost(null);
      setYoutubeUrl("");
      setFacebookUrl("");
    }
  }

  // Save draft post (if not already saved) and publish directly to selected platforms
  async function handleDirectUpload(targetPlatforms: Platform[]) {
    setError("");
    setSuccessMessage("");

    if (!title.trim()) {
      setError("Please enter a video title.");
      return;
    }

    if (!video) {
      setError("Please select a video file first.");
      return;
    }

    const label = targetPlatforms.join(" & ");
    setPreviewPlatforms(targetPlatforms);

    try {
      setPublishingTarget(label);

      let postToPublish = savedPost;

      // Step 1: Save post & upload video/thumbnail to backend if not already saved
      if (!postToPublish) {
        const data = new FormData();
        data.append("title", title.trim());
        data.append("description", description);
        data.append("hashtags", hashtags);
        data.append("platforms", JSON.stringify(targetPlatforms));
        data.append("scheduledAt", "");
        data.append("status", "Draft");
        data.append("video", video);

        if (thumbnail) {
          data.append("thumbnail", thumbnail);
        }

        postToPublish = await createPost(data);
        setSavedPost(postToPublish);
      }

      // Step 2: Publish the saved post to the selected platform(s)
      const result = await publishPost(postToPublish.id, targetPlatforms);

      setSavedPost({ ...postToPublish, status: "Published" });
      setSuccessMessage(
        result.message || `Uploaded to ${label} successfully!`
      );

      if (result.results?.youtube?.url) {
        setYoutubeUrl(result.results.youtube.url);
      }
      if (result.results?.facebook?.url) {
        setFacebookUrl(result.results.facebook.url);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed.");
    } finally {
      setPublishingTarget(null);
    }
  }

  // Validate form and open the Schedule Post page with the current video draft
  function handleGoToSchedule() {
    setError("");
    if (!title.trim()) {
      setError("Please enter a video title before scheduling.");
      return;
    }
    if (!video) {
      setError("Please select a video file before scheduling.");
      return;
    }
    onOpenSchedule?.({
      title: title.trim(),
      description,
      hashtags,
      video,
      thumbnail
    });
  }

  return (
    <div className="page-content">
      <button className="back-button" onClick={onBack}>
        <ArrowLeft size={17} />
        Back to Dashboard
      </button>

      <div className="form-heading">
        <h2>Create New Post</h2>
        <p>
          Add your video details and upload directly to YouTube, Instagram, and
          Facebook.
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
        {/* YouTube Status / Connect Card */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "12px 16px",
            borderRadius: "10px",
            border: "1px solid #e2e8f0",
            background: "#ffffff"
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
            <Youtube size={22} color="#ff0000" />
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
                    color: "#16a34a"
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

        {/* Instagram Status / Connect Card */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "12px 16px",
            borderRadius: "10px",
            border: "1px solid #e2e8f0",
            background: "#ffffff"
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
            <Instagram size={22} color="#d62976" />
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
                    color: "#16a34a"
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

        {/* Facebook Status / Connect Card */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "12px 16px",
            borderRadius: "10px",
            border: "1px solid #e2e8f0",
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
                    color: "#16a34a"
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

      {/* Main Post Form + Live Video Preview */}
      <div className="create-layout">
        <form className="form-main" onSubmit={(event) => event.preventDefault()}>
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
              <ThumbnailUploader
                file={thumbnail}
                onChange={(file) => {
                  setThumbnail(file);
                  resetSavedState();
                }}
              />
            </div>
          </section>

          {error && <div className="error-message">{error}</div>}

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
                      marginLeft: "8px"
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
                      marginLeft: "8px"
                    }}
                  >
                    View on Facebook
                  </a>
                )}
              </p>
            </div>
          )}

          {/* Direct Publish & Schedule Controls */}
          <section className="form-card" style={{ border: "2px solid #4f46e5" }}>
            <h3>Ready to Publish{title.trim() ? `: ${title.trim()}` : ""}</h3>
            <p style={{ marginBottom: "14px", color: "#475569" }}>
              Choose where to upload your video right now, or schedule it for later:
            </p>

            <div style={{ display: "flex", gap: "10px", flexWrap: "wrap" }}>
              <button
                type="button"
                className="primary-button"
                disabled={Boolean(publishingTarget)}
                onClick={() =>
                  handleDirectUpload(["YouTube", "Instagram", "Facebook"])
                }
              >
                <UploadCloud size={17} />
                {publishingTarget === "YouTube & Instagram & Facebook"
                  ? "Uploading to All..."
                  : "Upload to All Platforms"}
              </button>

              <button
                type="button"
                className="secondary-button"
                disabled={Boolean(publishingTarget)}
                onClick={() => handleDirectUpload(["YouTube"])}
              >
                <Youtube size={17} color="#ff0000" />
                {publishingTarget === "YouTube"
                  ? "Uploading to YouTube..."
                  : `Upload to YouTube${ytAccount?.account_name ? ` (${ytAccount.account_name})` : ""}`}
              </button>

              <button
                type="button"
                className="secondary-button"
                disabled={Boolean(publishingTarget)}
                onClick={() => handleDirectUpload(["Instagram"])}
              >
                <Instagram size={17} color="#d62976" />
                {publishingTarget === "Instagram"
                  ? "Uploading to Instagram..."
                  : `Upload to Instagram${igAccount?.account_name ? ` (@${igAccount.account_name})` : ""}`}
              </button>

              <button
                type="button"
                className="secondary-button"
                disabled={Boolean(publishingTarget)}
                onClick={() => handleDirectUpload(["Facebook"])}
              >
                <Facebook size={17} color="#1877f2" />
                {publishingTarget === "Facebook"
                  ? "Uploading to Facebook..."
                  : `Upload to Facebook${fbAccount?.account_name ? ` (${fbAccount.account_name})` : ""}`}
              </button>

              <button
                type="button"
                className="secondary-button"
                disabled={Boolean(publishingTarget)}
                onClick={handleGoToSchedule}
                style={{ borderColor: "#4f46e5", color: "#4f46e5" }}
              >
                <Clock size={17} />
                Schedule Post
              </button>
            </div>
          </section>
        </form>

        <VideoPreview
          video={video}
          thumbnail={thumbnail}
          title={title}
          description={description}
          hashtags={hashtags}
          platforms={previewPlatforms}
        />
      </div>

      {/* YouTube Short Detection Popup */}
      {showShortPopup && (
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
              maxWidth: "420px",
              width: "100%",
              padding: "24px",
              boxShadow: "0 20px 40px rgba(0, 0, 0, 0.25)"
            }}
          >
            <h3 style={{ margin: "0 0 10px 0", fontSize: "18px", fontWeight: 600 }}>
              YouTube Short Detected
            </h3>
            <p style={{ margin: "0 0 20px 0", fontSize: "14px", color: "#4b5563" }}>
              This video will be uploaded as a <strong>YouTube Short</strong>. Custom thumbnails
              are not supported for YouTube Shorts (YouTube will pick a frame automatically), but
              any thumbnail you add will still apply to Instagram Reels.
            </p>
            <div style={{ display: "flex", justifyContent: "flex-end" }}>
              <button
                type="button"
                className="primary-button"
                onClick={() => setShowShortPopup(false)}
              >
                Got it
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}