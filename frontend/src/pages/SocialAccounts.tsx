
import { useEffect, useState } from "react";
import {
  Youtube,
  Instagram,
  Facebook,
  Linkedin,
  X,
  ShieldCheck,
  ExternalLink,
  CheckCircle,
  Loader2
} from "lucide-react";

import {
  getSocialAccounts,
  connectYouTube,
  disconnectYouTube,
  connectInstagram,
  disconnectInstagram
} from "../services/api";

import type { SocialAccount } from "../services/api";

const accounts = [
  {
    name: "YouTube",
    platform: "youtube",
    icon: Youtube,
    color: "#ff0000",
    provider: "Google",
    description: "Connect your YouTube channel using your Google account.",
    requirements: [
      "A Google account with a YouTube channel",
      "Permission to manage the YouTube channel",
      "Authorization through Google OAuth"
    ]
  },
  {
    name: "Instagram",
    platform: "instagram",
    icon: Instagram,
    color: "#d62976",
    provider: "Meta",
    description: "Connect your Instagram professional account.",
    requirements: [
      "An Instagram Business or Creator account",
      "A supported Meta account connection",
      "Authorization through Meta OAuth"
    ]
  },
  {
    name: "Facebook",
    platform: "facebook",
    icon: Facebook,
    color: "#1877f2",
    provider: "Meta",
    description: "Connect your Facebook Page.",
    requirements: [
      "A Facebook account",
      "A Facebook Page",
      "Permission to manage the Page"
    ]
  },
  {
    name: "LinkedIn",
    platform: "linkedin",
    icon: Linkedin,
    color: "#0a66c2",
    provider: "LinkedIn",
    description: "Connect your LinkedIn account.",
    requirements: [
      "A LinkedIn account",
      "Required publishing permissions",
      "Authorization through LinkedIn OAuth"
    ]
  }
];

export default function SocialAccounts() {
  const [selectedAccount, setSelectedAccount] =
    useState<(typeof accounts)[number] | null>(null);

  const [connectedAccounts, setConnectedAccounts] =
    useState<SocialAccount[]>([]);

  const [loading, setLoading] = useState(true);
  const [connecting, setConnecting] = useState(false);
  const [disconnecting, setDisconnecting] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function loadAccounts() {
    try {
      setLoading(true);
      const data = await getSocialAccounts();
      setConnectedAccounts(data);
    } catch (err) {
      console.error("Unable to load social accounts:", err);
      setError("Unable to load your connected accounts.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAccounts();

    const params = new URLSearchParams(window.location.search);
    const connectionStatus = params.get("social_connection");

    if (connectionStatus === "youtube_success") {
      setMessage("YouTube account connected successfully!");
    } else if (connectionStatus === "youtube_error") {
      setError("YouTube connection failed. Please try again.");
    } else if (connectionStatus === "instagram_success") {
      setMessage("Instagram account connected successfully!");
    } else if (connectionStatus === "instagram_error") {
      setError("Instagram connection failed. Please try again.");
    }

    if (connectionStatus) {
      params.delete("social_connection");

      const remainingQuery = params.toString();
      const newUrl =
        window.location.pathname +
        (remainingQuery ? `?${remainingQuery}` : "") +
        window.location.hash;

      window.history.replaceState({}, "", newUrl);
    }
  }, []);

  function getConnectedAccount(platform: string) {
    return connectedAccounts.find(
      (account) =>
        account.platform === platform && account.connected
    );
  }

  async function handleConnect() {
    if (!selectedAccount) return;

    setError("");
    setMessage("");

    const platform = selectedAccount.platform;

    if (platform !== "youtube" && platform !== "instagram") {
      setError(
        `${selectedAccount.name} integration is not available yet.`
      );
      return;
    }

    try {
      setConnecting(true);

      if (platform === "youtube") {
        await connectYouTube();
      } else {
        await connectInstagram();
      }
    } catch (err) {
      console.error(`${selectedAccount.name} connection error:`, err);

      setError(
        err instanceof Error
          ? err.message
          : `Unable to connect ${selectedAccount.name}.`
      );

      setConnecting(false);
    }
  }

  async function handleDisconnect(platform: string) {
    const accountName =
      platform === "youtube" ? "YouTube" : "Instagram";

    try {
      setDisconnecting(true);
      setError("");
      setMessage("");

      if (platform === "youtube") {
        await disconnectYouTube();
      } else if (platform === "instagram") {
        await disconnectInstagram();
      }

      await loadAccounts();

      setMessage(`${accountName} account disconnected successfully.`);
    } catch (err) {
      console.error(`${accountName} disconnect error:`, err);
      setError(
        `Unable to disconnect ${accountName}. Please try again.`
      );
    } finally {
      setDisconnecting(false);
    }
  }

  return (
    <div className="page-content">
      <div className="form-heading">
        <h2>Social Media Accounts</h2>
        <p>
          Manage your social media publishing connections.
        </p>
      </div>

      {message && (
        <div className="oauth-info">
          <CheckCircle size={19} />
          <p>{message}</p>
          <button
            className="modal-close"
            onClick={() => setMessage("")}
            aria-label="Dismiss message"
          >
            <X size={18} />
          </button>
        </div>
      )}

      {error && (
        <div className="oauth-info">
          <X size={19} />
          <p>{error}</p>
          <button
            className="modal-close"
            onClick={() => setError("")}
            aria-label="Dismiss error"
          >
            <X size={18} />
          </button>
        </div>
      )}

      <div className="account-grid">
        {accounts.map((account) => {
          const Icon = account.icon;
          const connectedAccount =
            getConnectedAccount(account.platform);

          return (
            <div className="account-card" key={account.name}>
              <div
                className="account-icon"
                style={{ color: account.color }}
              >
                <Icon size={32} />
              </div>

              <h3>{account.name}</h3>

              {connectedAccount ? (
                <>
                  <p>
                    {connectedAccount.account_name ||
                      "Connected account"}
                  </p>

                  {connectedAccount.account_email && (
                    <p>{connectedAccount.account_email}</p>
                  )}

                  <span className="status published">
                    <CheckCircle size={14} />
                    Connected
                  </span>

                  {(account.platform === "youtube" ||
                    account.platform === "instagram") && (
                    <button
                      className="secondary-button"
                      onClick={() =>
                        handleDisconnect(account.platform)
                      }
                      disabled={disconnecting}
                    >
                      {disconnecting
                        ? "Disconnecting..."
                        : "Disconnect Account"}
                    </button>
                  )}
                </>
              ) : (
                <>
                  <p>
                    Connect your {account.name} account
                    to publish content.
                  </p>

                  <span className="status draft">
                    {loading ? "Checking..." : "Not connected"}
                  </span>

                  <button
                    className="secondary-button"
                    onClick={() => {
                      setSelectedAccount(account);
                      setError("");
                      setMessage("");
                    }}
                    disabled={loading}
                  >
                    Connect Account
                  </button>
                </>
              )}
            </div>
          );
        })}
      </div>

      {selectedAccount && (
        <div
          className="social-modal-overlay"
          onClick={() => {
            if (!connecting) setSelectedAccount(null);
          }}
        >
          <div
            className="social-modal"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="social-modal-header">
              <div className="social-modal-title">
                {(() => {
                  const SelectedIcon = selectedAccount.icon;

                  return (
                    <SelectedIcon
                      size={30}
                      color={selectedAccount.color}
                    />
                  );
                })()}

                <div>
                  <h2>Connect {selectedAccount.name}</h2>
                  <p>Account authentication</p>
                </div>
              </div>

              <button
                className="modal-close"
                onClick={() => setSelectedAccount(null)}
                disabled={connecting}
                aria-label="Close dialog"
              >
                <X size={22} />
              </button>
            </div>

            <div className="social-modal-body">
              <p>{selectedAccount.description}</p>

              <h4>Before connecting, make sure you have:</h4>

              <ul>
                {selectedAccount.requirements.map(
                  (requirement) => (
                    <li key={requirement}>
                      <ShieldCheck size={17} />
                      <span>{requirement}</span>
                    </li>
                  )
                )}
              </ul>

              <div className="oauth-info">
                <ShieldCheck size={20} />
                <p>
                  ClipStoreel uses official{" "}
                  {selectedAccount.provider} authentication.
                  Your social media password is never collected
                  by ClipStoreel.
                </p>
              </div>

              <button
                className="secondary-button oauth-button"
                onClick={handleConnect}
                disabled={
                  connecting ||
                  (selectedAccount.platform !== "youtube" &&
                    selectedAccount.platform !== "instagram")
                }
              >
                {connecting ? (
                  <>
                    <Loader2 size={17} />
                    Connecting...
                  </>
                ) : (
                  <>
                    Continue with {selectedAccount.provider}
                    <ExternalLink size={16} />
                  </>
                )}
              </button>

              {selectedAccount.platform !== "youtube" &&
                selectedAccount.platform !== "instagram" && (
                  <p className="oauth-note">
                    {selectedAccount.name} integration will be
                    enabled in a future stage.
                  </p>
                )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
