import { Calendar, Clock } from "lucide-react";
import type { ContentPost } from "../types/content";

interface Props {
  posts: ContentPost[];
}

export default function ScheduledPosts({ posts }: Props) {
  const scheduled = posts.filter((post) => post.status === "Scheduled");

  return (
    <div className="page-content">
      <div className="form-heading">
        <h2>Scheduled Posts</h2>
        <p>Videos queued for automatic upload to YouTube and Instagram.</p>
      </div>

      {scheduled.length === 0 ? (
        <div className="form-card">
          <p style={{ margin: 0, color: "#64748b" }}>
            No scheduled posts yet. Create a post and click{" "}
            <strong>Schedule Post</strong> to queue one.
          </p>
        </div>
      ) : (
        <div className="account-grid">
          {scheduled.map((post) => (
            <div className="account-card" key={post.id} style={{ textAlign: "left" }}>
              <h3 style={{ marginBottom: "6px" }}>{post.title}</h3>
              <p style={{ fontSize: "13px", color: "#475569", marginBottom: "8px" }}>
                Platforms: {(post.platforms || []).join(", ") || "—"}
              </p>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "6px",
                  fontSize: "13px",
                  color: "#4f46e5",
                  fontWeight: 500
                }}
              >
                <Calendar size={14} />
                <Clock size={14} />
                <span>
                  {post.scheduledAt
                    ? new Date(post.scheduledAt).toLocaleString()
                    : "Pending time"}
                </span>
              </div>
              <span className="status draft" style={{ marginTop: "10px" }}>
                Scheduled
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}