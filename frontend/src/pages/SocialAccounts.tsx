import { useEffect, useRef, useState } from "react";
import {
  Youtube,
  Instagram,
  Facebook,
  RefreshCw,
  X,
  ShieldCheck,
  ExternalLink,
  CheckCircle,
  Loader2,
  ArrowRight,
  AlertCircle
} from "lucide-react";

import {
  getSocialAccounts,
  connectYouTube,
  disconnectYouTube,
  connectInstagram,
  disconnectInstagram,
  connectFacebook,
  disconnectFacebook
} from "../services/api";

import type { SocialAccount } from "../services/api";
import type { OAuthPopupState } from "../App";

interface Props {
  onGoToCreatePost?: () => void;
  socialAccounts?: SocialAccount[];
  onRefreshAccounts?: () => Promise<SocialAccount[]>;
  onShowOAuthPopup?: (popup: OAuthPopupState | null) => void;
}

// Supported social platforms and their modal descriptions
const PLATFORMS = [
  {
    name: "YouTube",
    platform: "youtube",
    icon: Youtube,
    color: "#ff0000",
    provider: "Google",
    shortDesc: "Upload Shorts & videos directly to your YouTube channel.",
    popupNote:
      "Sign in with Google and allow ClipStoreel to upload videos to your channel."
  },
  {
    name: "Instagram",
    platform: "instagram",
    icon: Instagram,
    color: "#d62976",
    provider: "Instagram",
    shortDesc:
      "Publish Reels directly to your Instagram Business or Creator account.",
    popupNote:
      "Sign in with Instagram and allow ClipStoreel to publish Reels to your account."
  },
  {
    name: "Facebook",
    platform: "facebook",
    icon: Facebook,
    color: "#1877f2",
    provider: "Facebook",
    shortDesc: "Publish Reels & videos directly to your Facebook Page.",
    popupNote:
      "Sign in with Facebook and select the Facebook Page where ClipStoreel can publish videos."
  }
];

function getPlatformLabel(platform: string) {
  if (platform === "youtube") return "YouTube";
  if (platform === "instagram") return "Instagram";
  if (platform === "facebook") return "Facebook";
  return platform;
}

export default function SocialAccounts({
  onGoToCreatePost,
  socialAccounts,
  onRefreshAccounts,
  onShowOAuthPopup
}: Props) {
  // Modal state for the "Continue with Google / Instagram / Facebook" confirmation dialog
  const [selectedPlatform, setSelectedPlatform] =
    useState<(typeof PLATFORMS)[number] | null>(null);

  // Fallback local modal if App.tsx's global popup handler is not provided
  const [showNoChannelModal, setShowNoChannelModal] = useState(false);

  // Connected accounts and UI loading/feedback states
  const [connectedAccounts, setConnectedAccounts] = useState<SocialAccount[]>(
    socialAccounts || []
  );
  const [loading, setLoading] = useState(!socialAccounts);
  const [connecting, setConnecting] = useState(false);
  const [disconnectingPlatform, setDisconnectingPlatform] = useState<
    string | null
  >(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  // Tracks timeout used to detect if the OAuth launch gets stuck
  const stuckTimerRef = useRef<number | null>(null);

  const [otherEmail, setOtherEmail] = useState("");

  function clearStuckTimer() {
    if (stuckTimerRef.current !== null) {
      window.clearTimeout(stuckTimerRef.current);
      stuckTimerRef.current = null;
    }
  }

  // Helper to show a clear popup via App.tsx (or fall back to inline error)
  function showPopupIssue(popup: OAuthPopupState) {
    if (onShowOAuthPopup) {
      onShowOAuthPopup(popup);
    } else {
      setError(`${popup.title}: ${popup.message}`);
    }
  }

  // Reload connected accounts from backend (and sync with App.tsx if provided)
  async function loadAccounts(showSpinner = false) {
    try {
      if (showSpinner) setLoading(true);
      const data = onRefreshAccounts
        ? await onRefreshAccounts()
        : await getSocialAccounts();
      setConnectedAccounts(data);
      return data;
    } catch {
      setError("Unable to load your connected accounts.");
      return [];
    } finally {
      if (showSpinner) setLoading(false);
    }
  }

  // Keep local state in sync whenever App.tsx updates socialAccounts
  useEffect(() => {
    if (socialAccounts) {
      setConnectedAccounts(socialAccounts);
      setLoading(false);
      setConnecting(false);
      setSelectedPlatform(null);
      clearStuckTimer();
    }
  }, [socialAccounts]);

  // On mount, fetch accounts if not passed by App.tsx and handle any leftover URL params
  useEffect(() => {
    let active = true;
    let redirectTimer: number | undefined;

    const params = new URLSearchParams(window.location.search);
    const status = params.get("social_connection");
    const reason = params.get("reason") || "";

    if (status) {
      params.delete("social_connection");
      params.delete("reason");
      const query = params.toString();
      window.history.replaceState(
        {},
        "",
        window.location.pathname + (query ? `?${query}` : "") + window.location.hash
      );
    }

    if (!socialAccounts || status) {
      loadAccounts(!socialAccounts).then((accountsList) => {
        if (!active) return;

        const hasAny = accountsList.some((a) => a.connected);

        if (status === "youtube_success") {
          setMessage("YouTube connected successfully! Redirecting to Create Post...");
          if (onGoToCreatePost && hasAny) {
            redirectTimer = window.setTimeout(() => onGoToCreatePost(), 500);
          }
        } else if (
          status === "youtube_no_channel" ||
          (status === "youtube_error" &&
            reason.toLowerCase().includes("no youtube channel"))
        ) {
          if (onShowOAuthPopup) {
            onShowOAuthPopup({
              title: "No YouTube Channel Found",
              message:
                reason ||
                "There is no YouTube channel on this Google account. Create a channel first, then connect again.",
              actionLabel: "Create YouTube Channel",
              actionUrl: "https://www.youtube.com/create_channel"
            });
          } else {
            setShowNoChannelModal(true);
          }
        } else if (status === "youtube_error") {
          showPopupIssue({
            title: "YouTube Connection Issue",
            message: reason || "YouTube connection stopped before finishing. Please try again."
          });
        } else if (status === "instagram_success") {
          setMessage("Instagram connected successfully! Redirecting to Create Post...");
          if (onGoToCreatePost && hasAny) {
            redirectTimer = window.setTimeout(() => onGoToCreatePost(), 500);
          }
        } else if (status === "instagram_no_account") {
          showPopupIssue({
            title: "No Instagram Professional Account Found",
            message:
              reason ||
              "No Professional (Business or Creator) Instagram account was found. Switch your account to Professional and try again."
          });
        } else if (status === "instagram_error") {
          showPopupIssue({
            title: "Instagram Connection Issue",
            message:
              reason ||
              "Instagram connection stopped before finishing. Please try again."
          });
        } else if (status === "facebook_success") {
          setMessage("Facebook connected successfully! Redirecting to Create Post...");
          if (onGoToCreatePost && hasAny) {
            redirectTimer = window.setTimeout(() => onGoToCreatePost(), 500);
          }
        } else if (status === "facebook_no_page") {
          showPopupIssue({
            title: "No Facebook Page Found",
            message:
              reason ||
              "No Facebook Page was found for this account. Create a Facebook Page first, then reconnect.",
            actionLabel: "Create Facebook Page",
            actionUrl: "https://www.facebook.com/pages/create"
          });
        } else if (status === "facebook_error") {
          showPopupIssue({
            title: "Facebook Connection Issue",
            message:
              reason ||
              "Facebook connection stopped before finishing. Please try again."
          });
        }
      });
    }

    return () => {
      active = false;
      clearStuckTimer();
      if (redirectTimer) window.clearTimeout(redirectTimer);
    };
  }, []);

  // Helper to check if a specific platform is connected
  function getConnectedAccount(platform: string) {
    return connectedAccounts.find((a) => a.platform === platform && a.connected);
  }

  const hasAnyConnected = connectedAccounts.some((a) => a.connected);

  // Start the OAuth flow for YouTube, Instagram, or Facebook (quick or email/password mode)
  async function handleStartOAuth(
    platform: string,
    mode: "quick" | "credentials" = "quick"
  ) {
    if (connecting) return;
    setError("");
    setMessage("");

    const label = getPlatformLabel(platform);

    try {
      setConnecting(true);

      // Safety guard: if the page hasn't redirected or finished within 20s, alert the user
      clearStuckTimer();
      stuckTimerRef.current = window.setTimeout(() => {
        setConnecting(false);
        setSelectedPlatform(null);
        showPopupIssue({
          title: `${label} Connection Timed Out`,
          message: `The ${label} login flow appears stuck or was blocked by your browser. Please allow popups/redirects and try again.`
        });
      }, 20000);

      if (platform === "youtube") {
        await connectYouTube(mode);
      } else if (platform === "instagram") {
        await connectInstagram(mode);
      } else if (platform === "facebook") {
        await connectFacebook(mode);
      }
    } catch (err) {
      clearStuckTimer();
      setConnecting(false);
      setSelectedPlatform(null);

      showPopupIssue({
        title: `${label} Connection Issue`,
        message:
          err instanceof Error
            ? err.message
            : `Unable to start ${label} connection. Please try again.`
      });
    }
  }

  // Disconnect an existing platform and refresh shared state
  async function handleDisconnect(platform: string) {
    if (disconnectingPlatform) return;
    const label = getPlatformLabel(platform);
    try {
      setDisconnectingPlatform(platform);
      setError("");
      setMessage("");

      if (platform === "youtube") {
        await disconnectYouTube();
      } else if (platform === "instagram") {
        await disconnectInstagram();
      } else if (platform === "facebook") {
        await disconnectFacebook();
      }

      await loadAccounts(false);
      setMessage(`${label} disconnected.`);
    } catch {
      setError(`Unable to disconnect ${label}.`);
    } finally {
      setDisconnectingPlatform(null);
    }
  }

  return (
    <div className="page-content">
      {/* Page Header + Direct shortcut to Create Post once any platform is connected */}
      <div
        className="form-heading"
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: "12px"
        }}
      >
        <div>
          <h2>Connect Your Accounts</h2>
          <p>
            Step 1: Connect YouTube, Instagram, and Facebook. Step 2: Create &amp;
            upload your video.
          </p>
        </div>

        {hasAnyConnected && onGoToCreatePost && (
          <button className="primary-button" onClick={onGoToCreatePost}>
            Go to Create Post
            <ArrowRight size={17} />
          </button>
        )}
      </div>

      {/* Inline Success Banner */}
      {message && (
        <div className="oauth-info">
          <CheckCircle size={19} />
          <p>{message}</p>
          <button className="modal-close" onClick={() => setMessage("")}>
            <X size={18} />
          </button>
        </div>
      )}

      {/* Inline Error Banner */}
      {error && (
        <div className="error-message" style={{ margin: "0 0 18px" }}>
          {error}
        </div>
      )}

      {/* Platform Connection Cards */}
      <div className="account-grid">
        {PLATFORMS.map((item) => {
          const Icon = item.icon;
          const connected = getConnectedAccount(item.platform);

          return (
            <div className="account-card" key={item.platform}>
              <div className="account-icon" style={{ color: item.color }}>
                <Icon size={32} />
              </div>

              <h3>{item.name}</h3>

              {connected ? (
                <>
                  <p style={{ color: "#1e293b", fontWeight: 600, fontSize: "13px" }}>
                    {item.platform === "youtube"
                      ? `Channel: ${connected.account_name || "YouTube Channel"}`
                      : item.platform === "facebook"
                      ? `Page: ${connected.account_name || "Facebook Page"}`
                      : `@${connected.account_name || "Instagram"}`}
                  </p>

                  <span className="status published">
                    <CheckCircle size={14} /> Connected
                  </span>

                  <div style={{ display: "flex", gap: "8px", marginTop: "8px" }}>
                    <button
                      className="secondary-button"
                      onClick={() => setSelectedPlatform(item)}
                      disabled={connecting}
                    >
                      <RefreshCw size={15} /> Reconnect
                    </button>
                    <button
                      className="secondary-button"
                      onClick={() => handleDisconnect(item.platform)}
                      disabled={disconnectingPlatform === item.platform}
                    >
                      {disconnectingPlatform === item.platform
                        ? "Removing..."
                        : "Disconnect"}
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <p>{item.shortDesc}</p>
                  <span className="status draft">
                    {loading ? "Checking..." : "Not connected"}
                  </span>
                  <button
                    className="primary-button"
                    onClick={() => setSelectedPlatform(item)}
                    disabled={loading}
                  >
                    Connect {item.name}
                  </button>
                </>
              )}
            </div>
          );
        })}
      </div>

      {/* Confirmation Popup with Quick Continue */}
      {selectedPlatform && (
        <div
          className="social-modal-overlay"
          onClick={() => !connecting && setSelectedPlatform(null)}
        >
          <div className="social-modal" onClick={(e) => e.stopPropagation()}>
            <div className="social-modal-header">
              <div className="social-modal-title">
                <selectedPlatform.icon size={26} color={selectedPlatform.color} />
                <div>
                  <h2>Connect {selectedPlatform.name}</h2>
                  <p>Official {selectedPlatform.provider} Login</p>
                </div>
              </div>
              <button
                className="modal-close"
                onClick={() => setSelectedPlatform(null)}
                disabled={connecting}
              >
                <X size={20} />
              </button>
            </div>

            <div className="social-modal-body">
              <p style={{ marginTop: 0 }}>{selectedPlatform.popupNote}</p>

              <div className="oauth-info">
                <ShieldCheck size={20} />
                <p>Secure connection. ClipStoreel never sees your password.</p>
              </div>

              {/* Continue with currently signed-in account */}
              <button
                type="button"
                className="primary-button oauth-button"
                onClick={() => handleStartOAuth(selectedPlatform.platform, "quick")}
                disabled={connecting}
              >
                {connecting ? (
                  <>
                    <Loader2 size={17} /> Opening {selectedPlatform.provider}...
                  </>
                ) : (
                  <>
                    Continue with {selectedPlatform.provider}
                    <ExternalLink size={16} />
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Fallback No YouTube Channel Popup (used only if App.tsx modal is not passed) */}
      {showNoChannelModal && (
        <div
          className="social-modal-overlay"
          onClick={() => setShowNoChannelModal(false)}
        >
          <div className="social-modal" onClick={(e) => e.stopPropagation()}>
            <div className="social-modal-header">
              <div className="social-modal-title">
                <AlertCircle size={26} color="#dc2626" />
                <div>
                  <h2>There is no YouTube channel</h2>
                  <p>YouTube was not connected</p>
                </div>
              </div>
              <button
                className="modal-close"
                onClick={() => setShowNoChannelModal(false)}
              >
                <X size={20} />
              </button>
            </div>

            <div className="social-modal-body">
              <p style={{ marginTop: 0 }}>
                There is no YouTube channel on this Google account, so YouTube
                was not connected. Create a channel first, then connect again.
              </p>

              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  gap: "10px",
                  marginTop: "18px"
                }}
              >
                <a
                  href="https://www.youtube.com/create_channel"
                  target="_blank"
                  rel="noreferrer"
                  className="primary-button"
                  style={{ textDecoration: "none", width: "100%" }}
                >
                  <Youtube size={17} />
                  Create YouTube Channel
                  <ExternalLink size={15} />
                </a>

                <button
                  type="button"
                  className="secondary-button"
                  style={{ width: "100%" }}
                  onClick={() => setShowNoChannelModal(false)}
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}