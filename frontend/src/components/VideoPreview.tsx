
import { useEffect, useState } from "react";
import { Video } from "lucide-react";
import type { Platform } from "../types/content";

interface Props {
  video: File | null;
  thumbnail: File | null;
  title: string;
  description: string;
  hashtags: string;
  platforms: Platform[];
}

export default function VideoPreview({
  video,
  thumbnail,
  title,
  description,
  hashtags,
  platforms
}: Props) {
  const [videoUrl, setVideoUrl] = useState("");
  const [thumbnailUrl, setThumbnailUrl] = useState("");

  useEffect(() => {
    if (!video) {
      setVideoUrl("");
      return;
    }

    const url = URL.createObjectURL(video);
    setVideoUrl(url);

    return () => URL.revokeObjectURL(url);
  }, [video]);

  useEffect(() => {
    if (!thumbnail) {
      setThumbnailUrl("");
      return;
    }

    const url = URL.createObjectURL(thumbnail);
    setThumbnailUrl(url);

    return () => URL.revokeObjectURL(url);
  }, [thumbnail]);

  return (
    <aside className="preview-panel">
      <h3>Content Preview</h3>

      <div className="preview-video">
        {videoUrl ? (
          <video
            src={videoUrl}
            controls
            poster={thumbnailUrl || undefined}
          />
        ) : (
          <div className="preview-placeholder">
            <Video size={35} />
            <span>Your video preview appears here</span>
          </div>
        )}
      </div>

      <h4>{title || "Your video title"}</h4>

      <p>
        {description || "Your video description will appear here."}
      </p>

      {hashtags && (
        <div className="preview-hashtags">{hashtags}</div>
      )}

      <div className="preview-platforms">
        <strong>Selected Platforms</strong>

        {platforms.length
          ? platforms.join(", ")
          : "No platforms selected"}
      </div>
    </aside>
  );
}
