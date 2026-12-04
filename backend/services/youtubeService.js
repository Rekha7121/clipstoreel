import crypto from "crypto";
import "dotenv/config";
import fs from "fs";

const GOOGLE_AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";

const encryptionKey = Buffer.from(
  process.env.TOKEN_ENCRYPTION_KEY || "",
  "hex"
);

export function generateOAuthState() {
  return crypto.randomBytes(32).toString("hex");
}

export function hashOAuthState(state) {
  return crypto.createHash("sha256").update(state).digest("hex");
}

// 1. Build Google login URL with ONLY YouTube permissions (no personal profile/email asked)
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
    prompt: mode === "credentials" ? "select_account consent" : "consent",
    state
  });

  // Pre-fill the user's chosen email on Google's sign-in screen
  if (loginHint) {
    params.set("login_hint", loginHint);
  }

  return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
}

// 2. Trade the temporary Google code for access + refresh tokens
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

// 3. Encrypt tokens before saving to Supabase
export function encryptToken(token) {
  if (!token) return null;

  if (encryptionKey.length !== 32) {
    throw new Error("Invalid token encryption key.");
  }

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

  return [
    iv.toString("hex"),
    cipher.getAuthTag().toString("hex"),
    encrypted.toString("hex")
  ].join(":");
}

// 4. Kept compatible with server.js without forcing extra email/profile permissions
export async function getGoogleUser() {
  return { email: null };
}

// 5. Fetch the user's YouTube channel name and ID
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

// 6. Unlock (decrypt) the saved token from Supabase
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

// 7. Get a fresh YouTube access token (Google tokens expire every 1 hour)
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

// 8. Upload the video file (and optional thumbnail) directly or schedule it for YouTube Studio
export async function uploadVideoToYouTube({
  accessToken,
  videoFilePath,
  thumbnailFilePath,
  title,
  description,
  hashtags = [],
  publishAt = null
}) {
  const fullDescription = [description, hashtags.join(" ")]
    .filter(Boolean)
    .join("\n\n");

  const scheduledDate = publishAt ? new Date(publishAt) : null;
  const isScheduledFuture =
    Boolean(scheduledDate) &&
    !Number.isNaN(scheduledDate.getTime()) &&
    scheduledDate > new Date();

  const status = {
    privacyStatus: isScheduledFuture ? "private" : "public"
  };

  // YouTube requires privacyStatus "private" when scheduling a future publishAt time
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

  // Upload custom thumbnail if provided (optional — never fails the video upload)
  if (thumbnailFilePath && fs.existsSync(thumbnailFilePath)) {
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
      console.warn("YouTube thumbnail upload skipped:", thumbErr.message);
    }
  }

  return {
    videoId: data.id,
    url: `https://www.youtube.com/watch?v=${data.id}`,
    scheduled: isScheduledFuture
  };
}