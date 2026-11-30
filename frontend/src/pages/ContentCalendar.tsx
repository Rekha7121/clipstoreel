
import { CalendarDays } from "lucide-react";
import type { ContentPost } from "../types/content";

interface Props {
  posts: ContentPost[];
}

export default function ContentCalendar({ posts }: Props) {
  const scheduled = posts
    .filter(p => p.status === "Scheduled" && p.scheduledAt)
    .sort(
      (a, b) =>
        new Date(a.scheduledAt!).getTime() -
        new Date(b.scheduledAt!).getTime()
    );

  return (
    <div className="page-content">
      <div className="form-heading">
        <h2>Content Calendar</h2>
        <p>Review your upcoming content schedule.</p>
      </div>

      <div className="content-panel">
        {scheduled.length === 0 ? (
          <div className="empty-state">
            <CalendarDays size={40} />
            <h3>Your calendar is empty</h3>
            <p>Schedule a post to see it listed here.</p>
          </div>
        ) : (
          scheduled.map(post => (
            <div className="calendar-item" key={post.id}>
              <div className="calendar-date">
                <CalendarDays size={23} />
                <strong>
                  {new Date(post.scheduledAt!).toLocaleDateString()}
                </strong>
                <span>
                  {new Date(post.scheduledAt!).toLocaleTimeString([], {
                    hour: "2-digit",
                    minute: "2-digit"
                  })}
                </span>
              </div>

              <div className="post-details">
                <strong>{post.title}</strong>
                <span>{post.platforms.join(", ")}</span>
              </div>

              <span className="status scheduled">Scheduled</span>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
