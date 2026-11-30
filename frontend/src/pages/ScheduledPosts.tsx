
import type { ContentPost } from "../types/content";
import { CalendarDays } from "lucide-react";

interface Props {
  posts: ContentPost[];
}

export default function ScheduledPosts({ posts }: Props) {
  const scheduled = posts.filter(p => p.status === "Scheduled");

  return (
    <div className="page-content">
      <div className="form-heading">
        <h2>Scheduled Posts</h2>
        <p>View your upcoming publishing schedule.</p>
      </div>

      <section className="content-panel">
        {scheduled.length === 0 ? (
          <div className="empty-state">
            <CalendarDays size={40} />
            <h3>No scheduled posts</h3>
            <p>Your scheduled videos will appear here.</p>
          </div>
        ) : (
          scheduled.map(post => (
            <div className="post-row" key={post.id}>
              <CalendarDays size={24} />

              <div className="post-details">
                <strong>{post.title}</strong>
                <span>{post.platforms.join(", ")}</span>
                <span>
                  {post.scheduledAt
                    ? new Date(post.scheduledAt).toLocaleString()
                    : ""}
                </span>
              </div>

              <span className="status scheduled">Scheduled</span>
            </div>
          ))
        )}
      </section>
    </div>
  );
}
