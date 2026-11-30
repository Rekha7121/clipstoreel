
import { useState } from "react";
import { ArrowLeft, Save, CalendarClock } from "lucide-react";

import VideoUploader from "../components/VideoUploader";
import ThumbnailUploader from "../components/ThumbnailUploader";
import PlatformSelector from "../components/PlatformSelector";
import SchedulePicker from "../components/SchedulePicker";
import VideoPreview from "../components/VideoPreview";

import type { Platform } from "../types/content";

interface Props {
  onBack: () => void;
  onSave: (data: FormData) => Promise<void>;
}

export default function CreatePost({ onBack, onSave }: Props) {
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [hashtags, setHashtags] = useState("");
  const [platforms, setPlatforms] = useState<Platform[]>([]);
  const [scheduledAt, setScheduledAt] = useState("");
  const [video, setVideo] = useState<File | null>(null);
  const [thumbnail, setThumbnail] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function handleSubmit(status: "Draft" | "Scheduled") {
    setError("");

    if (!title.trim()) {
      setError("Please enter a video title.");
      return;
    }

    if (!video) {
      setError("Please upload a video.");
      return;
    }

    if (platforms.length === 0) {
      setError("Please select at least one social media platform.");
      return;
    }

    if (status === "Scheduled") {
      if (!scheduledAt || new Date(scheduledAt) <= new Date()) {
        setError("Please select a valid future publishing date and time.");
        return;
      }
    }

    const data = new FormData();

    data.append("title", title.trim());
    data.append("description", description);
    data.append("hashtags", hashtags);
    data.append("platforms", JSON.stringify(platforms));
    data.append("scheduledAt", scheduledAt);
    data.append("status", status);
    data.append("video", video);

    if (thumbnail) {
      data.append("thumbnail", thumbnail);
    }

    try {
      setSaving(true);
      await onSave(data);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to save post."
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="page-content">
      <button className="back-button" onClick={onBack}>
        <ArrowLeft size={17} />
        Back to Dashboard
      </button>

      <div className="form-heading">
        <h2>Create New Post</h2>
        <p>Upload your video and prepare it for social media publishing.</p>
      </div>

      <div className="create-layout">
        <form
          className="form-main"
          onSubmit={event => event.preventDefault()}
        >
          {error && (
            <div className="error-message">{error}</div>
          )}

          <section className="form-card">
            <h3>Basic Information</h3>

            <div className="form-group">
              <label htmlFor="title">Video Title *</label>

              <input
                id="title"
                type="text"
                placeholder="Enter your video title"
                value={title}
                onChange={event => setTitle(event.target.value)}
                maxLength={200}
              />
            </div>

            <div className="form-group">
              <label htmlFor="description">Description</label>

              <textarea
                id="description"
                rows={5}
                placeholder="Write your video description..."
                value={description}
                onChange={event => setDescription(event.target.value)}
              />
            </div>

            <div className="form-group">
              <label htmlFor="hashtags">Hashtags</label>

              <input
                id="hashtags"
                type="text"
                placeholder="#business #technology #india"
                value={hashtags}
                onChange={event => setHashtags(event.target.value)}
              />

              <span className="helper-text">
                Enter hashtags separated by spaces.
              </span>
            </div>
          </section>

          <section className="form-card">
            <h3>Media Upload</h3>

            <div className="upload-grid">
              <VideoUploader
                file={video}
                onChange={setVideo}
              />

              <ThumbnailUploader
                file={thumbnail}
                onChange={setThumbnail}
              />
            </div>
          </section>

          <section className="form-card">
            <h3>Publishing Platforms</h3>

            <PlatformSelector
              selected={platforms}
              onChange={setPlatforms}
            />
          </section>

          <section className="form-card">
            <h3>
              <CalendarClock
                size={19}
                style={{ verticalAlign: "middle", marginRight: 8 }}
              />
              Schedule Publishing
            </h3>

            <SchedulePicker
              value={scheduledAt}
              onChange={setScheduledAt}
            />
          </section>

          <div className="form-actions">
            <button
              type="button"
              className="secondary-button"
              disabled={saving}
              onClick={() => handleSubmit("Draft")}
            >
              <Save size={16} />
              Save Draft
            </button>

            <button
              type="button"
              className="primary-button"
              disabled={saving}
              onClick={() => handleSubmit("Scheduled")}
            >
              <CalendarClock size={16} />
              {saving ? "Saving..." : "Save Schedule"}
            </button>
          </div>
        </form>

        <VideoPreview
          video={video}
          thumbnail={thumbnail}
          title={title}
          description={description}
          hashtags={hashtags}
          platforms={platforms}
        />
      </div>
    </div>
  );
}
