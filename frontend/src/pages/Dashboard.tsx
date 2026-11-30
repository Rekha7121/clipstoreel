
import {
  Video,
  CalendarDays,
  CheckCircle,
  FileText,
  Plus
} from "lucide-react";

import StatCard from "../components/StatCard";
import type { ContentPost } from "../types/content";

interface Props {
  posts: ContentPost[];
  onCreate: () => void;
}

export default function Dashboard({ posts, onCreate }: Props) {
  const scheduled = posts.filter(p => p.status === "Scheduled");
  const published = posts.filter(p => p.status === "Published");
  const drafts = posts.filter(p => p.status === "Draft");

  return (
    <div className="page-content">
      <div className="welcome-section">
        <div>
          <h2>Welcome to ClipStoreel!</h2>
          <p>Manage all your social media video content.</p>
        </div>

        <button className="primary-button" onClick={onCreate}>
          <Plus size={18} />
          Create New Post
        </button>
      </div>

      <div className="stats-grid">
        <StatCard
          title="Total Videos"
          value={posts.length}
          description="All uploaded content"
          icon={Video}
        />

        <StatCard
          title="Scheduled"
          value={scheduled.length}
          description="Waiting for publishing"
          icon={CalendarDays}
        />

        <StatCard
          title="Published"
          value={published.length}
          description="Successfully published"
          icon={CheckCircle}
        />

        <StatCard
          title="Drafts"
          value={drafts.length}
          description="Saved for later"
          icon={FileText}
        />
      </div>

      <section className="content-panel">
        <div className="panel-heading">
          <div>
            <h3>Recent Content</h3>
            <p>Your latest video uploads.</p>
          </div>

          <button className="text-button" onClick={onCreate}>
            + Add Content
          </button>
        </div>

        {posts.length === 0 ? (
          <div className="empty-state">
            <div className="empty-icon">
              <Video size={30} />
            </div>

            <h3>No content uploaded yet</h3>

            <p>
              Start by uploading a video, entering its title,
              description and hashtags, and selecting your platforms.
            </p>

            <button className="primary-button" onClick={onCreate}>
              <Plus size={17} />
              Create Your First Post
            </button>
          </div>
        ) : (
          posts.slice(0, 8).map(post => (
            <div className="post-row" key={post.id}>
              <div className="post-file-icon">
                <Video size={21} />
              </div>

              <div className="post-details">
                <strong>{post.title}</strong>
                <span>
                  {post.platforms.join(", ")} · {post.videoName}
                </span>
              </div>

              <span className={`status ${post.status.toLowerCase()}`}>
                {post.status}
              </span>
            </div>
          ))
        )}
      </section>
    </div>
  );
}
