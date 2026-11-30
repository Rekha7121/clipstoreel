
import type { ContentPost } from "../types/content";

interface Props {
  posts: ContentPost[];
}

export default function AllVideos({ posts }: Props) {
  return (
    <div className="page-content">
      <div className="form-heading">
        <h2>All Videos</h2>
        <p>All videos uploaded to ClipStoreel.</p>
      </div>

      {posts.length === 0 ? (
        <div className="empty-state content-panel">
          <h3>No videos available</h3>
          <p>Uploaded videos will appear here.</p>
        </div>
      ) : (
        <div className="video-grid">
          {posts.map(post => (
            <div className="video-card" key={post.id}>
              <div className="video-card-media">
                {post.thumbnailUrl ? (
                  <img
                    src={post.thumbnailUrl}
                    alt={post.title}
                  />
                ) : (
                  <video
                    src={post.videoUrl}
                    controls
                    preload="metadata"
                  />
                )}
              </div>

              <div className="video-card-body">
                <h3>{post.title}</h3>

                <p>{post.videoName}</p>

                <div className="video-card-footer">
                  <span className={`status ${post.status.toLowerCase()}`}>
                    {post.status}
                  </span>

                  <span>{post.platforms.length} platforms</span>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
