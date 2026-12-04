// Node environment loader, file system stream/buffer access, and DNS resolution helper
import "dotenv/config";
import fs from "node:fs";
import dns from "node:dns";

// Prefer IPv4 first to avoid IPv6 connection stalls on Meta Graph endpoints
dns.setDefaultResultOrder("ipv4first");

// Meta Graph API version and base URL
const GRAPH_VERSION = process.env.META_GRAPH_VERSION || "v27.0";
const GRAPH_URL = `https://graph.facebook.com/${GRAPH_VERSION}`;

// Read required environment variables and throw a clear error if missing
function getEnv(primary, fallback) {
  const value = process.env[primary] || (fallback ? process.env[fallback] : "");
  if (!value) throw new Error(`Missing ${primary} in backend .env`);
  return value;
}

// Log raw Meta Graph response and build a concise error message with code/subcode
function formatMetaError(step, data) {
  const err = data?.error || {};
  console.error(`Instagram [${step}] full Meta response:`, JSON.stringify(data));
  const parts = [
    err.message || "Unknown Meta error",
    err.code !== undefined ? `code ${err.code}` : "",
    err.error_subcode !== undefined ? `subcode ${err.error_subcode}` : "",
    err.error_user_msg || ""
  ].filter(Boolean);
  return `${step}: ${parts.join(" | ")}`;
}

// Resolve a public HTTPS cover URL from either coverUrl or thumbnailFilePath
function resolveInstagramCoverUrl(coverUrl, thumbnailFilePath) {
  if (coverUrl && coverUrl.startsWith("https://")) {
    return coverUrl;
  }

  const baseUrl = (
    process.env.BACKEND_URL ||
    process.env.PUBLIC_BACKEND_URL ||
    ""
  ).replace(/\/$/, "");

  if (baseUrl.startsWith("https://") && thumbnailFilePath) {
    const fileName = thumbnailFilePath.split(/[/\\]/).pop();
    if (fileName) {
      return `${baseUrl}/uploads/${fileName}`;
    }
  }

  return "";
}

// 1. Build the Meta Unified Login URL (Instagram Login Compatible via config_id)
export function createInstagramAuthUrl(state, mode = "quick") {
  const params = new URLSearchParams({
    client_id: getEnv("META_APP_ID"),
    config_id: getEnv("META_CONFIG_ID"),
    redirect_uri: getEnv("META_REDIRECT_URI"),
    response_type: "code",
    override_default_response_type: "true",
    display: "popup",
    // "credentials" forces password re-authentication; "quick" re-requests permissions
    auth_type: mode === "credentials" ? "reauthenticate" : "rerequest",
    state
  });

  return `https://www.facebook.com/dialog/oauth?${params}`;
}

// 2. Exchange the one-time OAuth authorization code for an access token
export async function exchangeInstagramCode(code) {
  const params = new URLSearchParams({
    client_id: getEnv("META_APP_ID"),
    client_secret: getEnv("META_APP_SECRET"),
    redirect_uri: getEnv("META_REDIRECT_URI"),
    code
  });

  const response = await fetch(`${GRAPH_URL}/oauth/access_token?${params}`);
  const data = await response.json();

  if (!response.ok || !data.access_token) {
    throw new Error(formatMetaError("token_exchange", data));
  }

  return data;
}

// 3. Fetch the connected Instagram Professional account ID and username
export async function getInstagramBusinessAccount(accessToken) {
  const params = new URLSearchParams({
    fields: "id,username",
    access_token: accessToken
  });

  const response = await fetch(
    `${GRAPH_URL}/me/assigned_instagram_accounts?${params}`
  );
  const data = await response.json();

  if (!response.ok) {
    throw new Error(formatMetaError("get_account", data));
  }

  const account = data.data?.[0];

  // Tagged error lets server.js/App.tsx render the specific "No Account" popup
  if (!account) {
    const err = new Error(
      "No Professional (Business or Creator) Instagram account was found. Switch your Instagram account to Professional and try again."
    );
    err.code = "NO_INSTAGRAM_ACCOUNT";
    throw err;
  }

  return {
    id: account.id,
    username: account.username || "Instagram account"
  };
}

// 4. Upload a Reel to Instagram via resumable upload and attach cover_url when available
export async function uploadVideoToInstagram({
  accessToken,
  igAccountId,
  videoFilePath,
  coverUrl,
  thumbnailFilePath = null,
  title,
  description,
  hashtags = []
}) {
  if (!accessToken || !igAccountId) {
    throw new Error("Instagram is not connected. Please connect Instagram first.");
  }

  if (!videoFilePath || !fs.existsSync(videoFilePath)) {
    throw new Error(`Video file not found on disk: ${videoFilePath}`);
  }

  // Combine title, description, and hashtags into the Reel caption
  const caption = [title, description, hashtags.join(" ")]
    .filter(Boolean)
    .join("\n\n");

  const containerParams = {
    media_type: "REELS",
    upload_type: "resumable",
    caption,
    access_token: accessToken
  };

  // Apply custom cover thumbnail for Instagram Reels (including vertical/Short videos)
  const resolvedCover = resolveInstagramCoverUrl(coverUrl, thumbnailFilePath);
  if (resolvedCover) {
    containerParams.cover_url = resolvedCover;
  }

  // Step A: Create resumable Reel container on Instagram Graph API
  const createRes = await fetch(`${GRAPH_URL}/${igAccountId}/media`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(containerParams)
  });
  const createData = await createRes.json();

  if (!createRes.ok || !createData.id) {
    throw new Error(formatMetaError("create_container", createData));
  }

  const creationId = createData.id;
  const uploadUri =
    createData.uri ||
    `https://rupload.facebook.com/ig-api-upload/${GRAPH_VERSION}/${creationId}`;

  // Step B: Stream/send MP4 binary payload directly to Meta's upload server
  const fileBuffer = fs.readFileSync(videoFilePath);
  const uploadRes = await fetch(uploadUri, {
    method: "POST",
    headers: {
      Authorization: `OAuth ${accessToken}`,
      offset: "0",
      file_size: String(fileBuffer.length)
    },
    body: fileBuffer
  });
  const uploadData = await uploadRes.json().catch(() => ({}));

  if (!uploadRes.ok || uploadData.success === false) {
    throw new Error(formatMetaError("binary_upload", uploadData));
  }

  // Step C: Poll container processing status until FINISHED (up to 100 seconds)
  let finished = false;
  for (let i = 0; i < 20; i++) {
    await new Promise((r) => setTimeout(r, 5000));
    const statusRes = await fetch(
      `${GRAPH_URL}/${creationId}?fields=status_code,status&access_token=${accessToken}`
    );
    const statusData = await statusRes.json();
    console.log("Instagram processing status:", JSON.stringify(statusData));

    if (statusData.status_code === "FINISHED") {
      finished = true;
      break;
    }
    if (statusData.status_code === "ERROR" || statusData.status_code === "EXPIRED") {
      throw new Error(
        `Instagram video processing failed: ${statusData.status || statusData.status_code}`
      );
    }
  }

  if (!finished) {
    throw new Error("Instagram is still processing the video. Please try a smaller MP4.");
  }

  // Step D: Publish processed Reel container to the connected Instagram account
  const publishRes = await fetch(`${GRAPH_URL}/${igAccountId}/media_publish`, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      "User-Agent": "Mozilla/5.0"
    },
    body: new URLSearchParams({
      creation_id: creationId,
      access_token: accessToken
    })
  });
  const publishData = await publishRes.json();

  if (!publishRes.ok || !publishData.id) {
    throw new Error(formatMetaError("media_publish", publishData));
  }

  return {
    mediaId: publishData.id
  };
}