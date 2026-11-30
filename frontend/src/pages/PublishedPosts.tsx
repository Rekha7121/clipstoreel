
import { CheckCircle } from "lucide-react";
import type { ContentPost } from "../types/content";

interface Props {
  posts: ContentPost[];
}

export default function PublishedPosts({ posts }: Props) {
  const published = posts.filter(p => p.status === "Published");

  return (
    <div className="page-content">
      <div className="form-heading">
        <h2>Published Posts</h2>
        <p>View your successfully published videos.</p>
      </div>

      <section className="content-panel">
        {published.length === 0 ? (
          <div className="empty-state">
            <CheckCircle size={40} />
            <h3>No published videos yet</h3>
            <p>Successfully published posts will appear here.</p>
          </div>
        ) : (
          published.map(post => (
            <div className="post-row" key={post.id}>
              <CheckCircle color="green" size={24} />

              <div className="post-details">
                <strong>{post.title}</strong>
                <span>{post.platforms.join(", ")}</span>
              </div>

              <span className="status published">Published</span>
            </div>
          ))
        )}
      </section>
    </div>
  );
}
