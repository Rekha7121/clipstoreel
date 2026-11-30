
import { useEffect, useState } from "react";
import { supabase } from "./lib/supabase";

import Sidebar from "./components/Sidebar";
import Header from "./components/Header";

import Dashboard from "./pages/Dashboard";
import CreatePost from "./pages/CreatePost";
import AllVideos from "./pages/AllVideos";
import ContentCalendar from "./pages/ContentCalendar";
import ScheduledPosts from "./pages/ScheduledPosts";
import PublishedPosts from "./pages/PublishedPosts";
import SocialAccounts from "./pages/SocialAccounts";

import { getPosts, createPost ,checkBackendAuth } from "./services/api";
import type { ContentPost } from "./types/content";

export default function App() {
  const [activePage, setActivePage] = useState("Dashboard");
  const [posts, setPosts] = useState<ContentPost[]>([]);
  const [loading, setLoading] = useState(true);
  const [workspaceReady, setWorkspaceReady] = useState(false);
  const [error, setError] = useState("");
  const [authTestResult, setAuthTestResult] = useState("");
  const [authTesting, setAuthTesting] = useState(false);

  // Create or restore the anonymous workspace automatically
  useEffect(() => {
    let mounted = true;

    async function initializeWorkspace() {
      try {
        const { data, error: sessionError } =
          await supabase.auth.getSession();

        if (sessionError) throw sessionError;

        if (!data.session) {
          const { error: signInError } =
            await supabase.auth.signInAnonymously();

          if (signInError) throw signInError;
        }

        if (mounted) {
          setWorkspaceReady(true);
        }
      } catch (err) {
        console.error("Workspace initialization failed:", err);

        if (mounted) {
          setError(
            err instanceof Error
              ? err.message
              : "Unable to initialize your workspace."
          );
          setLoading(false);
        }
      }
    }

    initializeWorkspace();

    return () => {
      mounted = false;
    };
  }, []);

  // Load existing posts after workspace initialization
  useEffect(() => {
    if (!workspaceReady) return;

    let mounted = true;

    async function loadPosts() {
      try {
        setLoading(true);
        setError("");

        const data = await getPosts();

        if (mounted) {
          setPosts(data);
        }
      } catch (err) {
        if (mounted) {
          setError(
            err instanceof Error
              ? err.message
              : "Unable to load posts."
          );
        }
      } finally {
        if (mounted) {
          setLoading(false);
        }
      }
    }

    loadPosts();

    return () => {
      mounted = false;
    };
  }, [workspaceReady]);

  async function handleSave(formData: FormData) {
    const newPost = await createPost(formData);

    setPosts(previous => [newPost, ...previous]);
    setActivePage("Dashboard");
  }
async function testBackendAuthentication() {
  try {
    setAuthTesting(true);
    setAuthTestResult("Testing authentication...");

    const result = await checkBackendAuth();

    setAuthTestResult(
  `SUCCESS: Backend verified user ${result.userId}`
);

console.log("VERIFIED SUPABASE USER ID:", result.userId);
  } catch (error) {
    setAuthTestResult(
      `FAILED: ${
        error instanceof Error ? error.message : "Unknown error"
      }`
    );
  } finally {
    setAuthTesting(false);
  }
}
  function renderPage() {
    switch (activePage) {
      case "Dashboard":
        return (
          <Dashboard
            posts={posts}
            onCreate={() => setActivePage("Create Post")}
          />
        );

      case "Create Post":
        return (
          <CreatePost
            onBack={() => setActivePage("Dashboard")}
            onSave={handleSave}
          />
        );

      case "All Videos":
        return <AllVideos posts={posts} />;

      case "Content Calendar":
        return <ContentCalendar posts={posts} />;

      case "Scheduled Posts":
        return <ScheduledPosts posts={posts} />;

      case "Published Posts":
        return <PublishedPosts posts={posts} />;

      case "Social Accounts":
        return <SocialAccounts />;

      case "Settings":
        return (
          <div className="page-content">
            <div className="form-heading">
              <h2>Settings</h2>
              <p>Application settings will be available here.</p>
            </div>
          </div>
        );

      default:
        return (
          <Dashboard
            posts={posts}
            onCreate={() => setActivePage("Create Post")}
          />
        );
    }
  }

  if (!workspaceReady) {
    return (
      <div className="loading-state">
        {error || "Preparing your ClipStoreel workspace..."}
      </div>
    );
  }

  return (
    <div className="app-layout">
      <Sidebar
        activePage={activePage}
        setActivePage={setActivePage}
      />

      <main className="main-content">
        <Header
          title={activePage}
          onCreate={() => setActivePage("Create Post")}
        />
       <div style={{ padding: "12px 24px" }}>
  <button
    onClick={testBackendAuthentication}
    disabled={authTesting}
  >
    {authTesting ? "Testing..." : "Test Backend Authentication"}
  </button>

  {authTestResult && (
    <p style={{ marginTop: "8px" }}>
      {authTestResult}
    </p>
  )}
 </div>
        {loading ? (
          <div className="loading-state">
            Loading your content...
          </div>
        ) : (
          <>
            {error && (
              <div className="global-error">
                {error}
                <button onClick={() => window.location.reload()}>
                  Retry
                </button>
              </div>
            )}

            {renderPage()}
          </>
        )}
      </main>
    </div>
  );
}
