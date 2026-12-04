// Node built-in cryptography, environment loader, and file system modules
import crypto from "crypto";
import "dotenv/config";
import fs from "fs";

// Google OAuth 2.0 authorization and token endpoints
const GOOGLE_AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";

// 32-byte AES-256-GCM key loaded from environment hex string
const encryptionKey = Buffer.from(
  process.env.TOKEN_ENCRYPTION_KEY || "",
  "hex"
);

// Generate a random 64-character hex CSRF state token for OAuth requests
export function generateOAuthState() {
  return crypto.randomBytes(32).toString("hex");
}

// Compute SHA-256 hash of OAuth state so raw state values are not stored in plain text
export function hashOAuthState(state) {
  return crypto.createHash("sha256").update(state).digest("hex");
}

// Build Google OAuth consent URL with YouTube upload/read scopes and optional account hint
export function createYouTubeAuthUrl(state, mode = "quick", loginHint = "") {
  const params = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID,
    redirect_uri: process.env.GOOGLE_REDIRECT_URI,
    response_type: "code",
    access_type: "offline",
    scope: [
      "https://www.googleapis.com/auth/youtube.upload",
      "https://www.googleapis.com/auth/youtube.readonly",
      "https://www.googleapis.com/auth/userinfo.email"
    ].join(" "),
    // Always force account + Brand Account channel selection
    prompt: "select_account consent",
    state
  });

  // Pre-fill account email when provided
  if (loginHint) {
    params.set("login_hint", loginHint);
  }

  return `${GOOGLE_AUTH_URL}?${params.toString()}`;
}

// Exchange temporary Google authorization code for access and refresh tokens
export async function exchangeGoogleCode(code) {
  const response = await fetch(GOOGLE_TOKEN_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded"
    },
    body: new URLSearchParams({
      code,
      client_id: process.env.GOOGLE_CLIENT_ID,
      client_secret: process.env.GOOGLE_CLIENT_SECRET,
      redirect_uri: process.env.GOOGLE_REDIRECT_URI,
      grant_type: "authorization_code"
    })
  });

  const data = await response.json();

  if (!response.ok) {
    throw new Error(data.error_description || "Google authentication failed.");
  }

  return data;
}

// Encrypt a plain-text OAuth token using AES-256-GCM before saving to Supabase
export function encryptToken(token) {
  if (!token) return null;

  if (encryptionKey.length !== 32) {
    throw new Error("Invalid token encryption key.");
  }

  // Fresh 12-byte initialization vector per encryption
  const iv = crypto.randomBytes(12);

  const cipher = crypto.createCipheriv(
    "aes-256-gcm",
    encryptionKey,
    iv
  );

  const encrypted = Buffer.concat([
    cipher.update(token, "utf8"),
    cipher.final()
  ]);

  // Format: ivHex:authTagHex:encryptedHex
  return [
    iv.toString("hex"),
    cipher.getAuthTag().toString("hex"),
    encrypted.toString("hex")
  ].join(":");
}

// Placeholder profile helper kept for compatibility with server.js callback flow
export async function getGoogleUser() {
  return { email: null };
}

// Fetch the authenticated user's primary YouTube channel ID, title, and thumbnail
export async function getYouTubeChannel(accessToken) {
  const response = await fetch(
    "https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true",
    {
      headers: {
        Authorization: `Bearer ${accessToken}`
      }
    }
  );

  const data = await response.json();
  console.log("YouTube channels API response:", JSON.stringify(data));

  if (!response.ok) {
    throw new Error(
      data.error?.message || "Unable to retrieve YouTube channel."
    );
  }

  const channel = data.items?.[0];

  // Throw explicit error code so server.js can show the "No YouTube Channel Found" popup
  if (!channel || !channel.id) {
    const err = new Error("There is no YouTube channel on this Google account.");
    err.code = "NO_YOUTUBE_CHANNEL";
    throw err;
  }

  return {
    id: channel.id,
    name: channel.snippet?.title || "YouTube Channel",
    thumbnail: channel.snippet?.thumbnails?.default?.url || null
  };
}

// Decrypt an AES-256-GCM encrypted token string retrieved from Supabase
export function decryptToken(encryptedText) {
  if (!encryptedText) return null;

  const [ivHex, authTagHex, encryptedHex] = encryptedText.split(":");
  const decipher = crypto.createDecipheriv(
    "aes-256-gcm",
    encryptionKey,
    Buffer.from(ivHex, "hex")
  );
  decipher.setAuthTag(Buffer.from(authTagHex, "hex"));

  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(encryptedHex, "hex")),
    decipher.final()
  ]);

  return decrypted.toString("utf8");
}

// Refresh an expired Google access token using the stored refresh token
export async function refreshGoogleAccessToken(refreshToken) {
  const response = await fetch(GOOGLE_TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: process.env.GOOGLE_CLIENT_ID,
      client_secret: process.env.GOOGLE_CLIENT_SECRET,
      refresh_token: refreshToken,
      grant_type: "refresh_token"
    })
  });

  const data = await response.json();
  if (!response.ok || !data.access_token) {
    throw new Error(data.error_description || "Could not refresh YouTube login.");
  }

  return data.access_token;
}

// Upload or schedule a video on YouTube; skips custom thumbnail when isShort is true
export async function uploadVideoToYouTube({
  accessToken,
  videoFilePath,
  thumbnailFilePath,
  title,
  description,
  hashtags = [],
  publishAt = null,
  isShort = false
}) {
  // Combine description and space-separated hashtags
  const fullDescription = [description, hashtags.join(" ")]
    .filter(Boolean)
    .join("\n\n");

  const scheduledDate = publishAt ? new Date(publishAt) : null;
  const isScheduledFuture =
    Boolean(scheduledDate) &&
    !Number.isNaN(scheduledDate.getTime()) &&
    scheduledDate > new Date();

  // YouTube requires private privacyStatus when scheduling a future publishAt timestamp
  const status = {
    privacyStatus: isScheduledFuture ? "private" : "public"
  };

  if (isScheduledFuture) {
    status.publishAt = scheduledDate.toISOString();
  }

  const metadata = {
    snippet: {
      title,
      description: fullDescription,
      tags: hashtags.map((tag) => tag.replace("#", ""))
    },
    status
  };

  // Build multipart request body with JSON metadata and video binary blob
  const form = new FormData();
  form.append(
    "metadata",
    new Blob([JSON.stringify(metadata)], { type: "application/json" })
  );
  form.append("file", await fs.openAsBlob(videoFilePath, { type: "video/mp4" }));

  const response = await fetch(
    "https://www.googleapis.com/upload/youtube/v3/videos?uploadType=multipart&part=snippet,status",
    {
      method: "POST",
      headers: { Authorization: `Bearer ${accessToken}` },
      body: form
    }
  );

  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.error?.message || "YouTube video upload failed.");
  }

  // Apply custom thumbnail only for non-Short videos when a thumbnail file exists
  if (isShort) {
    console.log(
      `YouTube thumbnail skipped for Short video ${data.id} (still applies to Instagram & Facebook).`
    );
  } else if (thumbnailFilePath && fs.existsSync(thumbnailFilePath)) {
    try {
      const lowerPath = thumbnailFilePath.toLowerCase();
      const contentType = lowerPath.endsWith(".png")
        ? "image/png"
        : "image/jpeg";

      const thumbBuffer = fs.readFileSync(thumbnailFilePath);

      const thumbRes = await fetch(
        `https://www.googleapis.com/upload/youtube/v3/thumbnails/set?videoId=${data.id}&uploadType=media`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${accessToken}`,
            "Content-Type": contentType
          },
          body: thumbBuffer
        }
      );

      if (!thumbRes.ok) {
        const errText = await thumbRes.text();
        console.warn(
          `YouTube thumbnail skipped (normal for Shorts or unverified channels): ${thumbRes.status} ${errText}`
        );
      } else {
        console.log(`YouTube thumbnail applied for video ${data.id}`);
      }
    } catch (thumbErr) {
      // Non-fatal fallback so video upload never fails due to thumbnail issues
      console.warn("YouTube thumbnail upload skipped:", thumbErr.message);
    }
  }

  return {
    videoId: data.id,
    url: `https://www.youtube.com/watch?v=${data.id}`,
    scheduled: isScheduledFuture
  };
}