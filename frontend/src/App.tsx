import { useCallback, useEffect, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "./lib/supabase";

import Sidebar from "./components/Sidebar";
import Header from "./components/Header";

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

import { getPosts, createPost, getSocialAccounts } from "./services/api";
import type { ContentPost } from "./types/content";
import type { SocialAccount } from "./services/api";

// Structure for the global OAuth status/error popup modal
export interface OAuthPopupState {
  title: string;
  message: string;
  actionLabel?: string;
  actionUrl?: string;
}

export default function App() {
  // Supabase authentication session state
  const [session, setSession] = useState<Session | null>(null);
  const [authChecking, setAuthChecking] = useState(true);

  // Active page navigation (defaults to Social Accounts until at least one platform is connected)
  const [activePage, setActivePage] = useState("Social Accounts");

  // Workspace data: user's saved posts and connected YouTube/Instagram/Facebook accounts
  const [posts, setPosts] = useState<ContentPost[]>([]);
  const [socialAccounts, setSocialAccounts] = useState<SocialAccount[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // Global modal for OAuth errors or missing YouTube channel / Instagram account / Facebook Page
  const [oauthPopup, setOauthPopup] = useState<OAuthPopupState | null>(null);

  // Holds the current video draft when navigating from Create Post -> Schedule Post
  const [scheduleDraft, setScheduleDraft] = useState<ScheduleDraft | null>(null);

  // 1. Check initial Supabase login session and subscribe to login/logout changes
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

    return () => subscription.unsubscribe();
  }, []);

  // Reload connected social accounts from the backend and update shared state
  const refreshAccounts = useCallback(async () => {
    try {
      const updated = await getSocialAccounts();
      setSocialAccounts(updated);
      return updated;
    } catch {
      return [];
    }
  }, []);

  // Central handler for all OAuth callback outcomes (from popup postMessage OR URL query params)
  const handleOAuthOutcome = useCallback(
    async (socialConnection: string, reason = "") => {
      // Connected successfully -> refresh accounts and jump directly to Create Post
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

      // Google account has no YouTube channel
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

      // Instagram login has no Professional (Business or Creator) account
      if (socialConnection === "instagram_no_account") {
        setOauthPopup({
          title: "No Instagram Professional Account Found",
          message:
            reason ||
            "No Professional (Business or Creator) Instagram account was found for this login. Switch your account to Professional and try again."
        });
        return;
      }

      // Facebook login has no managed Facebook Page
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

      // General Instagram OAuth error or cancelled flow
      if (socialConnection === "instagram_error") {
        setOauthPopup({
          title: "Instagram Connection Issue",
          message:
            reason ||
            "Instagram connection stopped before finishing. If you are logged into Facebook in this browser, try logging out of Facebook or using an Incognito window."
        });
        return;
      }

      // General Facebook OAuth error or cancelled flow
      if (socialConnection === "facebook_error") {
        setOauthPopup({
          title: "Facebook Connection Issue",
          message:
            reason ||
            "Facebook connection stopped before finishing. Please try connecting again."
        });
        return;
      }

      // General YouTube OAuth error or cancelled flow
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

  // 2. Listen for OAuth results sent from popup windows via window.postMessage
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

  // 3. After login, load user's posts and connected accounts, and process any OAuth redirect params
  const userId = session?.user?.id;

  useEffect(() => {
    if (!userId) return;

    let mounted = true;

    async function loadUserWorkspace() {
      try {
        setLoading(true);
        setError("");

        const [postsData, accountsData] = await Promise.all([
          getPosts(),
          getSocialAccounts()
        ]);

        if (!mounted) return;

        setPosts(postsData);
        setSocialAccounts(accountsData);

        // Check if the user just returned from a full-page OAuth redirect
        const params = new URLSearchParams(window.location.search);
        const oauthStatus = params.get("social_connection") || "";
        const oauthReason = params.get("reason") || "";

        if (oauthStatus) {
          // Remove OAuth query params so a manual refresh doesn't re-trigger the modal
          window.history.replaceState({}, "", window.location.pathname);
          await handleOAuthOutcome(oauthStatus, oauthReason);
          return;
        }

        // Route directly to Create Post if any account is connected; otherwise stay on Social Accounts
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

  // Navigate between pages and refresh connected accounts when entering account-dependent pages
  async function handleNavigate(page: string) {
    setActivePage(page);
    if (page === "Create Post" || page === "Social Accounts") {
      await refreshAccounts();
    }
  }

  // Sign out and reset all local workspace state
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

  // Save a newly created post and prepend it to local state
  async function handleSave(formData: FormData) {
    try {
      const newPost = await createPost(formData);
      setPosts((previous) => [newPost, ...previous]);
      setActivePage("Dashboard");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to save post.");
    }
  }

  // Render the active page based on navigation state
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

  // Wait for initial Supabase session check before rendering
  if (authChecking) {
    return <div className="loading-state">Checking login session...</div>;
  }

  // Show Login / Signup page if user is not authenticated
  if (!session) {
    return <Auth onLogin={() => {}} />;
  }

  return (
    <div className="app-layout">
      <Sidebar
        activePage={activePage}
        setActivePage={handleNavigate}
        userEmail={session.user.email}
        onLogout={handleLogout}
      />

      <main className="main-content">
        <Header
          title={activePage}
          onCreate={() => handleNavigate("Create Post")}
        />

        {loading ? (
          <div className="loading-state">Loading your workspace...</div>
        ) : (
          <>
            {error && (
              <div className="global-error">
                {error}
                <button onClick={() => window.location.reload()}>Retry</button>
              </div>
            )}
            {renderPage()}
          </>
        )}
      </main>

      {/* Global OAuth Status / Error Popup Modal */}
      {oauthPopup && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            backgroundColor: "rgba(0, 0, 0, 0.55)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 9999,
            padding: "16px"
          }}
        >
          <div
            style={{
              backgroundColor: "#ffffff",
              color: "#111827",
              borderRadius: "12px",
              maxWidth: "440px",
              width: "100%",
              padding: "24px",
              boxShadow: "0 20px 40px rgba(0, 0, 0, 0.25)"
            }}
          >
            <h3 style={{ margin: "0 0 10px 0", fontSize: "18px", fontWeight: 600 }}>
              {oauthPopup.title}
            </h3>
            <p
              style={{
                margin: "0 0 20px 0",
                fontSize: "14px",
                lineHeight: 1.5,
                color: "#4b5563"
              }}
            >
              {oauthPopup.message}
            </p>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: "10px" }}>
              {oauthPopup.actionUrl && oauthPopup.actionLabel && (
                <a
                  href={oauthPopup.actionUrl}
                  target="_blank"
                  rel="noreferrer"
                  style={{
                    backgroundColor: "#2563eb",
                    color: "#ffffff",
                    padding: "8px 14px",
                    borderRadius: "8px",
                    fontSize: "14px",
                    fontWeight: 500,
                    textDecoration: "none"
                  }}
                >
                  {oauthPopup.actionLabel}
                </a>
              )}
              <button
                type="button"
                onClick={() => setOauthPopup(null)}
                style={{
                  backgroundColor: "#e5e7eb",
                  color: "#111827",
                  border: "none",
                  padding: "8px 16px",
                  borderRadius: "8px",
                  fontSize: "14px",
                  fontWeight: 500,
                  cursor: "pointer"
                }}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}