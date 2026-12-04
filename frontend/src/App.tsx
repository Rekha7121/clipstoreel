// Core React hooks for component state, lifecycle side effects, and memoized callbacks
import { useCallback, useEffect, useState } from "react";
// Supabase authentication session type
import type { Session } from "@supabase/supabase-js";
// Configured Supabase client instance
import { supabase } from "./lib/supabase";

// Persistent shell components and reusable stage popup modal
import Sidebar from "./components/Sidebar";
import Header from "./components/Header";
import StatusModal from "./components/StatusModal";

// Application route / view pages
import Auth from "./pages/Auth";
import Dashboard from "./pages/Dashboard";
import CreatePost from "./pages/CreatePost";
import SchedulePost from "./pages/SchedulePost";
import type { ScheduleDraft } from "./pages/SchedulePost";
import AllVideos from "./pages/AllVideos";
import ContentCalendar from "./pages/ContentCalendar";
import ScheduledPosts from "./pages/ScheduledPosts";
import PublishedPosts from "./pages/PublishedPosts";
import SocialAccounts from "./pages/SocialAccounts";

// Backend API helpers and TypeScript domain models
import { getPosts, createPost, getSocialAccounts } from "./services/api";
import type { ContentPost } from "./types/content";
import type { SocialAccount } from "./services/api";

// Shape for the global OAuth status, warning, or error popup modal
export interface OAuthPopupState {
  title: string;
  message: string;
  actionLabel?: string;
  actionUrl?: string;
}

// Root application component managing auth, navigation, workspace data, and stage popups
export default function App() {
  // Active Supabase user session (null when logged out)
  const [session, setSession] = useState<Session | null>(null);
  // True while verifying initial session state from Supabase
  const [authChecking, setAuthChecking] = useState(true);

  // Active navigation route; defaults to "Social Accounts" until an account is connected
  const [activePage, setActivePage] = useState("Social Accounts");

  // Workspace collections: user's posts and connected YouTube/Instagram/Facebook accounts
  const [posts, setPosts] = useState<ContentPost[]>([]);
  const [socialAccounts, setSocialAccounts] = useState<SocialAccount[]>([]);
  // True while loading initial workspace data after sign-in
  const [loading, setLoading] = useState(true);
  // Top-level workspace error banner message
  const [error, setError] = useState("");

  // State for the OAuth feedback modal (missing channel/page or connection error)
  const [oauthPopup, setOauthPopup] = useState<OAuthPopupState | null>(null);

  // Temporary draft payload carried from Create Post into Schedule Post
  const [scheduleDraft, setScheduleDraft] = useState<ScheduleDraft | null>(null);

  // 1. Hydrate initial Supabase session and subscribe to sign-in / sign-out / token-refresh events
  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setAuthChecking(false);
    });

    const {
      data: { subscription }
    } = supabase.auth.onAuthStateChange((_event, newSession) => {
      setSession(newSession);
    });

    // Clean up auth listener when App unmounts
    return () => subscription.unsubscribe();
  }, []);

  // Fetch latest connected social accounts from the backend API and sync state
  const refreshAccounts = useCallback(async () => {
    try {
      const updated = await getSocialAccounts();
      setSocialAccounts(updated);
      return updated;
    } catch {
      return [];
    }
  }, []);

  // Process OAuth callback status codes from either popup postMessage or full-page query params
  const handleOAuthOutcome = useCallback(
    async (socialConnection: string, reason = "") => {
      // Any platform connected successfully -> refresh accounts, clear popup, go to Create Post
      if (
        socialConnection === "instagram_success" ||
        socialConnection === "youtube_success" ||
        socialConnection === "facebook_success"
      ) {
        await refreshAccounts();
        setOauthPopup(null);
        setActivePage("Create Post");
        return;
      }

      // Google login succeeded, but no YouTube channel exists on the account
      if (socialConnection === "youtube_no_channel") {
        setOauthPopup({
          title: "No YouTube Channel Found",
          message:
            reason ||
            "This Google account does not have a YouTube channel yet. Create a channel first, then connect YouTube again.",
          actionLabel: "Create YouTube Channel",
          actionUrl: "https://www.youtube.com/create_channel"
        });
        return;
      }

      // Instagram login succeeded, but account is not a Professional Business/Creator account
      if (socialConnection === "instagram_no_account") {
        setOauthPopup({
          title: "No Instagram Professional Account Found",
          message:
            reason ||
            "No Professional (Business or Creator) Instagram account was found for this login. Switch your account to Professional and try again."
        });
        return;
      }

      // Facebook login succeeded, but user has no managed Facebook Page
      if (socialConnection === "facebook_no_page") {
        setOauthPopup({
          title: "No Facebook Page Found",
          message:
            reason ||
            "No Facebook Page was found for this account. Create or select a Facebook Page where you have posting access, then reconnect.",
          actionLabel: "Create Facebook Page",
          actionUrl: "https://www.facebook.com/pages/create"
        });
        return;
      }

      // Instagram OAuth failed or was cancelled by the user
      if (socialConnection === "instagram_error") {
        setOauthPopup({
          title: "Instagram Connection Issue",
          message:
            reason ||
            "Instagram connection stopped before finishing. If you are logged into Facebook in this browser, try logging out of Facebook or using an Incognito window."
        });
        return;
      }

      // Facebook OAuth failed or was cancelled by the user
      if (socialConnection === "facebook_error") {
        setOauthPopup({
          title: "Facebook Connection Issue",
          message:
            reason ||
            "Facebook connection stopped before finishing. Please try connecting again."
        });
        return;
      }

      // YouTube OAuth failed or was cancelled by the user
      if (socialConnection === "youtube_error") {
        setOauthPopup({
          title: "YouTube Connection Issue",
          message:
            reason ||
            "YouTube connection stopped before finishing. Please try connecting again."
        });
      }
    },
    [refreshAccounts]
  );

  // 2. Listen for postMessage events dispatched by OAuth popup windows back to the main app
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.data?.type === "OAUTH_RESULT" && event.data?.socialConnection) {
        handleOAuthOutcome(
          String(event.data.socialConnection),
          String(event.data.reason || "")
        );
      }
    };

    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [handleOAuthOutcome]);

  // Extract stable user ID so workspace effect only re-runs when the authenticated user changes
  const userId = session?.user?.id;

  // 3. Load posts and connected accounts after login, and handle redirect-based OAuth callbacks
  useEffect(() => {
    if (!userId) return;

    // Guard flag to prevent state updates after unmount
    let mounted = true;

    async function loadUserWorkspace() {
      try {
        setLoading(true);
        setError("");

        // Fetch user posts and social account connections in parallel
        const [postsData, accountsData] = await Promise.all([
          getPosts(),
          getSocialAccounts()
        ]);

        if (!mounted) return;

        setPosts(postsData);
        setSocialAccounts(accountsData);

        // Inspect URL query string in case OAuth redirected the full browser window
        const params = new URLSearchParams(window.location.search);
        const oauthStatus = params.get("social_connection") || "";
        const oauthReason = params.get("reason") || "";

        if (oauthStatus) {
          // Strip OAuth query parameters so refreshing the page does not re-open the modal
          window.history.replaceState({}, "", window.location.pathname);
          await handleOAuthOutcome(oauthStatus, oauthReason);
          return;
        }

        // Open Create Post when at least one social account is connected; otherwise guide to Social Accounts
        const hasConnected = accountsData.some((acc) => acc.connected);
        setActivePage(hasConnected ? "Create Post" : "Social Accounts");
      } catch (err) {
        if (mounted) {
          setError(
            err instanceof Error ? err.message : "Unable to load your workspace."
          );
          setActivePage("Social Accounts");
        }
      } finally {
        if (mounted) setLoading(false);
      }
    }

    loadUserWorkspace();

    return () => {
      mounted = false;
    };
  }, [userId, handleOAuthOutcome]);

  // Switch active page and refresh connected accounts when visiting account-aware views
  async function handleNavigate(page: string) {
    setActivePage(page);
    if (page === "Create Post" || page === "Social Accounts") {
      await refreshAccounts();
    }
  }

  // Sign out of Supabase and reset all local workspace state
  async function handleLogout() {
    await supabase.auth.signOut();
    setPosts([]);
    setSocialAccounts([]);
    setScheduleDraft(null);
    setError("");
    setOauthPopup(null);
    setLoading(true);
    setActivePage("Social Accounts");
  }

  // Submit new post FormData to backend, prepend created post to state, and return to Dashboard
  async function handleSave(formData: FormData) {
    try {
      const newPost = await createPost(formData);
      setPosts((previous) => [newPost, ...previous]);
      setActivePage("Dashboard");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to save post.");
    }
  }

  // Render the view matching the currently selected navigation item
  function renderPage() {
    switch (activePage) {
      case "Dashboard":
        return (
          <Dashboard
            posts={posts}
            onCreate={() => handleNavigate("Create Post")}
          />
        );
      case "Create Post":
        return (
          <CreatePost
            onBack={() => handleNavigate("Dashboard")}
            onSave={handleSave}
            socialAccounts={socialAccounts}
            onRefreshAccounts={refreshAccounts}
            onShowOAuthPopup={setOauthPopup}
            onOpenSchedule={(draft) => {
              setScheduleDraft(draft);
              setActivePage("Schedule Post");
            }}
          />
        );
      case "Schedule Post":
        return (
          <SchedulePost
            draft={scheduleDraft}
            onBack={() => setActivePage("Create Post")}
            onScheduled={(newPost) => {
              setPosts((previous) => [newPost, ...previous]);
              setScheduleDraft(null);
              setActivePage("Scheduled Posts");
            }}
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
        return (
          <SocialAccounts
            onGoToCreatePost={() => handleNavigate("Create Post")}
            socialAccounts={socialAccounts}
            onRefreshAccounts={refreshAccounts}
            onShowOAuthPopup={setOauthPopup}
          />
        );
      case "Settings":
        return (
          <div className="page-content">
            <div className="form-heading">
              <h2>Settings</h2>
              <p>Logged in as: {session?.user?.email}</p>
            </div>
          </div>
        );
      default:
        return (
          <SocialAccounts
            onGoToCreatePost={() => handleNavigate("Create Post")}
            socialAccounts={socialAccounts}
            onRefreshAccounts={refreshAccounts}
            onShowOAuthPopup={setOauthPopup}
          />
        );
    }
  }

  // Block rendering until initial Supabase session lookup completes
  if (authChecking) {
    return <div className="loading-state">Checking login session...</div>;
  }

  // Display authentication screen when no active session exists
  if (!session) {
    return <Auth onLogin={() => {}} />;
  }

  return (
    <div className="app-layout">
      {/* Persistent left sidebar with navigation and account info */}
      <Sidebar
        activePage={activePage}
        setActivePage={handleNavigate}
        userEmail={session.user.email}
        onLogout={handleLogout}
      />

      {/* Main workspace area containing top header and active page view */}
      <main className="main-content">
        <Header
          title={activePage}
          onCreate={() => handleNavigate("Create Post")}
        />

        {loading ? (
          <div className="loading-state">Loading your workspace...</div>
        ) : (
          <>
            {/* Global error banner with page reload option */}
            {error && (
              <div className="global-error">
                {error}
                <button onClick={() => window.location.reload()}>Retry</button>
              </div>
            )}
            {/* Active route view */}
            {renderPage()}
          </>
        )}
      </main>

      {/* Reusable Stage Popup Modal for OAuth status & account guidance */}
      <StatusModal
        open={Boolean(oauthPopup)}
        variant="warning"
        stageLabel="Account Connection"
        title={oauthPopup?.title || ""}
        message={oauthPopup?.message || ""}
        primaryAction={
          oauthPopup?.actionUrl && oauthPopup?.actionLabel
            ? {
                label: oauthPopup.actionLabel,
                href: oauthPopup.actionUrl
              }
            : undefined
        }
        onClose={() => setOauthPopup(null)}
      />
    </div>
  );
}