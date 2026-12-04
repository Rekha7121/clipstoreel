// Import React for component rendering and type definitions
import React from "react";
// Import crisp UI icons for status stages, platforms, and actions
import {
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Loader2,
  X,
  RotateCcw,
  ExternalLink,
  Youtube,
  Instagram,
  Facebook,
  Clock
} from "lucide-react";

// Supported platform identifiers in ClipStoreel
export type PlatformKey = "youtube" | "instagram" | "facebook";

// Lifecycle state for an individual platform inside a multi-platform upload or schedule run
export type PlatformStageState = "queued" | "active" | "success" | "failed" | "skipped";

// Per-platform status detail shown inside the modal
export interface PlatformProgressItem {
  platform: PlatformKey;          // Target social channel
  label: string;                 // Display name (e.g., "YouTube", "Instagram", "Facebook")
  state: PlatformStageState;     // Current node state (no progress bars used)
  detail?: string;               // Live step message or error/scheduled/published note
  url?: string;                  // Optional published link when succeeded
}

// High-level visual mode of the popup modal
export type StatusModalVariant = "loading" | "success" | "warning" | "error";

// Optional secondary or primary action button inside the modal
export interface ModalAction {
  label: string;
  onClick?: () => void;
  href?: string;
  variant?: "primary" | "secondary";
}

// Props accepted by the reusable StatusModal component
export interface StatusModalProps {
  open: boolean;                                 // Controls visibility of the popup
  variant: StatusModalVariant;                   // Visual tone (loading, success, warning, error)
  stageLabel?: string;                           // Optional stage tag (e.g., "Stage 1: Validation")
  title: string;                                 // Primary popup heading
  message: string;                               // Clear explanation of what is happening
  platforms?: PlatformProgressItem[];            // Optional per-platform node list (no bars)
  scheduledFor?: string;                         // Optional formatted schedule time summary
  primaryAction?: ModalAction;                   // Optional main action button or link
  secondaryAction?: ModalAction;                 // Optional secondary action button
  onRetry?: () => void;                          // Optional retry callback for error/warning states
  onClose: () => void;                           // Closes the modal
}

// Render the brand icon for a given platform using Phase 1 brand colors
function renderPlatformIcon(platform: PlatformKey) {
  if (platform === "youtube") {
    return <Youtube size={16} color="#ff0033" />;
  }
  if (platform === "instagram") {
    return <Instagram size={16} color="#e1306c" />;
  }
  return <Facebook size={16} color="#1877f2" />;
}

// Render a non-bar status indicator (spinner, check node, warning node, or waiting dot)
function renderNodeBadge(state: PlatformStageState) {
  switch (state) {
    case "active":
      return (
        <span
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: "5px",
            fontSize: "11px",
            fontWeight: 600,
            color: "#2563eb",
            backgroundColor: "#eff6ff",
            border: "1px solid #bfdbfe",
            padding: "4px 9px",
            borderRadius: "999px"
          }}
        >
          <Loader2 size={12} style={{ animation: "spin 1s linear infinite" }} />
          In Progress
        </span>
      );
    case "success":
      return (
        <span
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: "5px",
            fontSize: "11px",
            fontWeight: 600,
            color: "#15803d",
            backgroundColor: "#dcfce7",
            border: "1px solid #bbf7d0",
            padding: "4px 9px",
            borderRadius: "999px"
          }}
        >
          <CheckCircle2 size={12} />
          Done
        </span>
      );
    case "failed":
      return (
        <span
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: "5px",
            fontSize: "11px",
            fontWeight: 600,
            color: "#b91c1c",
            backgroundColor: "#fee2e2",
            border: "1px solid #fecaca",
            padding: "4px 9px",
            borderRadius: "999px"
          }}
        >
          <XCircle size={12} />
          Failed
        </span>
      );
    case "skipped":
      return (
        <span
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: "5px",
            fontSize: "11px",
            fontWeight: 600,
            color: "#64748b",
            backgroundColor: "#f1f5f9",
            border: "1px solid #e2e8f0",
            padding: "4px 9px",
            borderRadius: "999px"
          }}
        >
          Skipped
        </span>
      );
    case "queued":
    default:
      return (
        <span
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: "6px",
            fontSize: "11px",
            fontWeight: 500,
            color: "#64748b",
            backgroundColor: "#f8fafc",
            border: "1px solid #cbd5e1",
            padding: "4px 9px",
            borderRadius: "999px"
          }}
        >
          {/* Small circular dot node instead of a bar */}
          <span
            style={{
              width: "7px",
              height: "7px",
              borderRadius: "50%",
              backgroundColor: "#06b6d4",
              display: "inline-block"
            }}
          />
          Queued
        </span>
      );
  }
}

// Render the top modal icon badge according to the active variant
function renderHeaderIcon(variant: StatusModalVariant) {
  if (variant === "loading") {
    return (
      <div
        style={{
          width: "40px",
          height: "40px",
          borderRadius: "10px",
          backgroundColor: "#eff6ff",
          border: "1px solid rgba(6, 182, 212, 0.35)",
          color: "#2563eb",
          display: "grid",
          placeItems: "center",
          flexShrink: 0
        }}
      >
        <Loader2 size={20} style={{ animation: "spin 1s linear infinite" }} />
      </div>
    );
  }

  if (variant === "success") {
    return (
      <div
        style={{
          width: "40px",
          height: "40px",
          borderRadius: "10px",
          backgroundColor: "#ecfeff",
          border: "1px solid rgba(6, 182, 212, 0.4)",
          color: "#06b6d4",
          display: "grid",
          placeItems: "center",
          flexShrink: 0
        }}
      >
        <CheckCircle2 size={20} />
      </div>
    );
  }

  if (variant === "warning") {
    return (
      <div
        style={{
          width: "40px",
          height: "40px",
          borderRadius: "10px",
          backgroundColor: "#fef3c7",
          border: "1px solid #fde68a",
          color: "#b45309",
          display: "grid",
          placeItems: "center",
          flexShrink: 0
        }}
      >
        <AlertTriangle size={20} />
      </div>
    );
  }

  return (
    <div
      style={{
        width: "40px",
        height: "40px",
        borderRadius: "10px",
        backgroundColor: "#fee2e2",
        border: "1px solid #fecaca",
        color: "#b91c1c",
        display: "grid",
        placeItems: "center",
        flexShrink: 0
      }}
    >
      <XCircle size={20} />
    </div>
  );
}

// Reusable stage popup modal styled with Soft Mist & Cobalt Blue (zero bar indicators)
export default function StatusModal({
  open,
  variant,
  stageLabel,
  title,
  message,
  platforms,
  scheduledFor,
  primaryAction,
  secondaryAction,
  onRetry,
  onClose
}: StatusModalProps) {
  // Do not mount anything when modal is closed
  if (!open) return null;

  // Prevent closing via backdrop/close button while an active operation is running
  const isBusy = variant === "loading";

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="status-modal-title"
      style={{
        position: "fixed",
        inset: 0,
        backgroundColor: "rgba(15, 23, 42, 0.58)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: "16px",
        zIndex: 10000
      }}
    >
      {/* Keyframe rule for spinner icon animation */}
      <style>{`@keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }`}</style>

      <div
        style={{
          width: "100%",
          maxWidth: "490px",
          backgroundColor: "#ffffff",
          color: "#0f172a",
          border: "1px solid #cbd5e1",
          borderRadius: "14px",
          boxShadow: "0 24px 48px rgba(15, 23, 42, 0.25)",
          overflow: "hidden"
        }}
      >
        {/* Top header with status icon, stage pill, title, and close control */}
        <div
          style={{
            display: "flex",
            alignItems: "flex-start",
            justifyContent: "space-between",
            gap: "12px",
            padding: "20px 22px",
            borderBottom: "1px solid #e2e8f0",
            backgroundColor: "#f8fafc"
          }}
        >
          <div style={{ display: "flex", alignItems: "flex-start", gap: "12px" }}>
            {renderHeaderIcon(variant)}
            <div>
              {stageLabel && (
                <span
                  style={{
                    display: "inline-block",
                    fontSize: "10px",
                    fontWeight: 700,
                    letterSpacing: "0.04em",
                    textTransform: "uppercase",
                    color: "#2563eb",
                    backgroundColor: "#eff6ff",
                    border: "1px solid rgba(6, 182, 212, 0.35)",
                    padding: "2px 8px",
                    borderRadius: "999px",
                    marginBottom: "6px"
                  }}
                >
                  {stageLabel}
                </span>
              )}
              <h3
                id="status-modal-title"
                style={{
                  margin: 0,
                  fontSize: "17px",
                  fontWeight: 700,
                  color: "#0f172a"
                }}
              >
                {title}
              </h3>
            </div>
          </div>

          {/* Close button is disabled while background upload/connection is actively running */}
          <button
            type="button"
            aria-label="Close popup"
            disabled={isBusy}
            onClick={onClose}
            style={{
              background: "transparent",
              border: "none",
              color: "#64748b",
              padding: "4px",
              borderRadius: "6px",
              opacity: isBusy ? 0.35 : 1,
              cursor: isBusy ? "not-allowed" : "pointer"
            }}
          >
            <X size={18} />
          </button>
        </div>

        {/* Body content: summary message, optional schedule time, and platform node cards */}
        <div style={{ padding: "20px 22px" }}>
          <p
            style={{
              margin: 0,
              fontSize: "13px",
              lineHeight: 1.6,
              color: "#64748b"
            }}
          >
            {message}
          </p>

          {/* Optional schedule timestamp badge */}
          {scheduledFor && (
            <div
              style={{
                marginTop: "14px",
                padding: "10px 12px",
                borderRadius: "9px",
                backgroundColor: "#ecfeff",
                border: "1px solid rgba(6, 182, 212, 0.35)",
                color: "#0f172a",
                fontSize: "12px",
                display: "flex",
                alignItems: "center",
                gap: "8px"
              }}
            >
              <Clock size={15} color="#06b6d4" />
              <span>
                <strong>Scheduled For:</strong> {scheduledFor}
              </span>
            </div>
          )}

          {/* Multi-platform node cards (uses pills & nodes instead of any bar) */}
          {platforms && platforms.length > 0 && (
            <div
              style={{
                marginTop: "16px",
                display: "flex",
                flexDirection: "column",
                gap: "10px"
              }}
            >
              {platforms.map((item) => (
                <div
                  key={item.platform}
                  style={{
                    padding: "12px 14px",
                    borderRadius: "10px",
                    border:
                      item.state === "active"
                        ? "1px solid #2563eb"
                        : "1px solid #cbd5e1",
                    backgroundColor:
                      item.state === "active" ? "#eff6ff" : "#ffffff",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: "12px"
                  }}
                >
                  {/* Left: platform icon, name, and live stage detail */}
                  <div
                    style={{
                      display: "flex",
                      alignItems: "flex-start",
                      gap: "10px",
                      minWidth: 0
                    }}
                  >
                    <div
                      style={{
                        width: "32px",
                        height: "32px",
                        borderRadius: "8px",
                        backgroundColor: "#f8fafc",
                        border: "1px solid #e2e8f0",
                        display: "grid",
                        placeItems: "center",
                        flexShrink: 0
                      }}
                    >
                      {renderPlatformIcon(item.platform)}
                    </div>
                    <div style={{ minWidth: 0 }}>
                      <div
                        style={{
                          fontSize: "13px",
                          fontWeight: 600,
                          color: "#0f172a"
                        }}
                      >
                        {item.label}
                      </div>
                      {item.detail && (
                        <div
                          style={{
                            fontSize: "11px",
                            color: "#64748b",
                            marginTop: "3px",
                            lineHeight: 1.4
                          }}
                        >
                          {item.detail}
                        </div>
                      )}
                      {item.url && (
                        <a
                          href={item.url}
                          target="_blank"
                          rel="noreferrer"
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: "4px",
                            fontSize: "11px",
                            fontWeight: 600,
                            color: "#2563eb",
                            marginTop: "4px",
                            textDecoration: "none"
                          }}
                        >
                          View Post <ExternalLink size={11} />
                        </a>
                      )}
                    </div>
                  </div>

                  {/* Right: non-bar status node badge */}
                  <div style={{ flexShrink: 0 }}>{renderNodeBadge(item.state)}</div>
                </div>
              ))}
            </div>
          )}

          {/* Footer actions: Retry, Secondary action, Primary action, or Close */}
          <div
            style={{
              marginTop: "22px",
              display: "flex",
              justifyContent: "flex-end",
              flexWrap: "wrap",
              gap: "10px"
            }}
          >
            {/* Retry button for error or validation warning states */}
            {onRetry && !isBusy && (
              <button
                type="button"
                onClick={onRetry}
                style={{
                  backgroundColor: "#eff6ff",
                  color: "#2563eb",
                  border: "1px solid #bfdbfe",
                  padding: "9px 14px",
                  borderRadius: "8px",
                  fontSize: "13px",
                  fontWeight: 600,
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "6px",
                  cursor: "pointer"
                }}
              >
                <RotateCcw size={14} />
                Retry
              </button>
            )}

            {/* Optional secondary action button */}
            {secondaryAction && !isBusy && (
              <button
                type="button"
                onClick={secondaryAction.onClick}
                style={{
                  backgroundColor: "#f8fafc",
                  color: "#0f172a",
                  border: "1px solid #cbd5e1",
                  padding: "9px 15px",
                  borderRadius: "8px",
                  fontSize: "13px",
                  fontWeight: 500,
                  cursor: "pointer"
                }}
              >
                {secondaryAction.label}
              </button>
            )}

            {/* Optional primary link or button */}
            {primaryAction && !isBusy && primaryAction.href && (
              <a
                href={primaryAction.href}
                target="_blank"
                rel="noreferrer"
                style={{
                  backgroundColor: "#2563eb",
                  color: "#ffffff",
                  padding: "9px 15px",
                  borderRadius: "8px",
                  fontSize: "13px",
                  fontWeight: 600,
                  textDecoration: "none",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "6px"
                }}
              >
                {primaryAction.label}
              </a>
            )}

            {primaryAction && !isBusy && !primaryAction.href && primaryAction.onClick && (
              <button
                type="button"
                onClick={primaryAction.onClick}
                style={{
                  backgroundColor: "#2563eb",
                  color: "#ffffff",
                  border: "none",
                  padding: "9px 15px",
                  borderRadius: "8px",
                  fontSize: "13px",
                  fontWeight: 600,
                  cursor: "pointer"
                }}
              >
                {primaryAction.label}
              </button>
            )}

            {/* Default Close button when not actively running */}
            {!isBusy && (
              <button
                type="button"
                onClick={onClose}
                style={{
                  backgroundColor: primaryAction ? "#f8fafc" : "#2563eb",
                  color: primaryAction ? "#0f172a" : "#ffffff",
                  border: primaryAction ? "1px solid #cbd5e1" : "none",
                  padding: "9px 16px",
                  borderRadius: "8px",
                  fontSize: "13px",
                  fontWeight: 600,
                  cursor: "pointer"
                }}
              >
                Close
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}