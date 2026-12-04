import fs from "fs";
import path from "path";

const META_API_VERSION = process.env.META_API_VERSION || "v27.0";
const GRAPH_BASE = `https://graph.facebook.com/${META_API_VERSION}`;
const GRAPH_VIDEO_BASE = `https://graph-video.facebook.com/${META_API_VERSION}`;
const RUPLOAD_BASE = `https://rupload.facebook.com/video-upload/${META_API_VERSION}`;

function getFacebookConfig() {
  const appId = process.env.META_APP_ID;
  const appSecret = process.env.META_APP_SECRET;
  const configId = process.env.FACEBOOK_CONFIG_ID;
  const backendUrl = (process.env.BACKEND_URL || "").replace(/\/$/, "");
  const redirectUri =
    process.env.FACEBOOK_REDIRECT_URI ||
    (backendUrl ? `${backendUrl}/api/social/facebook/callback` : "");

  if (!appId || !appSecret || !configId || !redirectUri) {
    throw new Error(
      "Missing Facebook OAuth environment variables (META_APP_ID, META_APP_SECRET, FACEBOOK_CONFIG_ID, FACEBOOK_REDIRECT_URI)."
    );
  }

  return { appId, appSecret, configId, redirectUri };
}

export function createFacebookAuthUrl(state, mode = "quick") {
  const { appId, configId, redirectUri } = getFacebookConfig();

  const params = new URLSearchParams({
    client_id: appId,
    redirect_uri: redirectUri,
    config_id: configId,
    response_type: "code",
    override_default_response_type: "true",
    state
  });

  if (mode === "credentials") {
    params.set("auth_type", "rerequest");
  }

  return `https://www.facebook.com/${META_API_VERSION}/dialog/oauth?${params.toString()}`;
}

export async function exchangeFacebookCode(code) {
  const { appId, appSecret, redirectUri } = getFacebookConfig();

  // 1. Exchange authorization code for short-lived User Access Token
  const tokenParams = new URLSearchParams({
    client_id: appId,
    client_secret: appSecret,
    redirect_uri: redirectUri,
    code
  });

  const tokenRes = await fetch(
    `${GRAPH_BASE}/oauth/access_token?${tokenParams.toString()}`
  );
  const tokenData = await tokenRes.json();

  if (!tokenRes.ok || tokenData.error || !tokenData.access_token) {
    throw new Error(
      tokenData?.error?.message || "Failed to exchange Facebook authorization code."
    );
  }

  // 2. Upgrade to a long-lived User Access Token so Page tokens do not expire
  const longParams = new URLSearchParams({
    grant_type: "fb_exchange_token",
    client_id: appId,
    client_secret: appSecret,
    fb_exchange_token: tokenData.access_token
  });

  const longRes = await fetch(
    `${GRAPH_BASE}/oauth/access_token?${longParams.toString()}`
  );
  const longData = await longRes.json();

  if (longRes.ok && longData?.access_token) {
    return longData;
  }

  // Fallback to initial token if long-lived exchange is skipped
  return tokenData;
}

export async function getFacebookPage(userAccessToken) {
  const params = new URLSearchParams({
    fields: "id,name,access_token",
    access_token: userAccessToken
  });

  const res = await fetch(`${GRAPH_BASE}/me/accounts?${params.toString()}`);
  const data = await res.json();

  if (!res.ok || data.error) {
    throw new Error(
      data?.error?.message || "Unable to fetch your Facebook Pages."
    );
  }

  const pages = Array.isArray(data.data) ? data.data : [];
  const page = pages.find((p) => p.id && p.access_token);

  if (!page) {
    const err = new Error(
      "No Facebook Page was found for this account. Create or select a Facebook Page where you have posting access, then reconnect."
    );
    err.code = "NO_FACEBOOK_PAGE";
    throw err;
  }

  return {
    id: page.id,
    name: page.name || "Facebook Page",
    accessToken: page.access_token
  };
}

function buildCaption(title, description, hashtags = []) {
  const cleanTags = (Array.isArray(hashtags) ? hashtags : [])
    .map((tag) => String(tag || "").trim())
    .filter(Boolean)
    .map((tag) => (tag.startsWith("#") ? tag : `#${tag}`))
    .join(" ");

  return [title?.trim(), description?.trim(), cleanTags]
    .filter(Boolean)
    .join("\n\n");
}

async function uploadAsFacebookReel({ pageAccessToken, pageId, videoFilePath, caption }) {
  const fileBuffer = fs.readFileSync(videoFilePath);
  const fileSize = fileBuffer.length;

  // Step 1: Initialize Reels upload session
  const startRes = await fetch(`${GRAPH_BASE}/${pageId}/video_reels`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      upload_phase: "start",
      access_token: pageAccessToken
    })
  });
  const startData = await startRes.json();

  if (!startRes.ok || startData.error || !startData.video_id) {
    throw new Error(
      startData?.error?.message || "Failed to initialize Facebook Reel upload."
    );
  }

  const videoId = startData.video_id;

  // Step 2: Upload raw binary video to rupload.facebook.com
  const uploadRes = await fetch(`${RUPLOAD_BASE}/${videoId}`, {
    method: "POST",
    headers: {
      Authorization: `OAuth ${pageAccessToken}`,
      offset: "0",
      file_size: String(fileSize)
    },
    body: fileBuffer
  });
  const uploadData = await uploadRes.json();

  if (!uploadRes.ok || uploadData.error || uploadData.success === false) {
    throw new Error(
      uploadData?.error?.message ||
        uploadData?.debug_info?.message ||
        "Failed to upload video bytes to Facebook Reels."
    );
  }

  // Step 3: Publish the Reel
  const finishParams = new URLSearchParams({
    access_token: pageAccessToken,
    video_id: videoId,
    upload_phase: "finish",
    video_state: "PUBLISHED",
    description: caption
  });

  const finishRes = await fetch(
    `${GRAPH_BASE}/${pageId}/video_reels?${finishParams.toString()}`,
    { method: "POST" }
  );
  const finishData = await finishRes.json();

  if (!finishRes.ok || finishData.error || finishData.success === false) {
    throw new Error(
      finishData?.error?.message || "Failed to publish Facebook Reel."
    );
  }

  return {
    id: videoId,
    type: "reel",
    url: `https://www.facebook.com/reel/${videoId}`
  };
}

async function uploadAsFacebookPageVideo({
  pageAccessToken,
  pageId,
  videoFilePath,
  title,
  caption
}) {
  const fileBuffer = fs.readFileSync(videoFilePath);
  const fileName = path.basename(videoFilePath) || "video.mp4";

  const formData = new FormData();
  formData.append("access_token", pageAccessToken);
  if (title?.trim()) formData.append("title", title.trim());
  if (caption) formData.append("description", caption);
  formData.append(
    "source",
    new Blob([fileBuffer], { type: "video/mp4" }),
    fileName
  );

  const res = await fetch(`${GRAPH_VIDEO_BASE}/${pageId}/videos`, {
    method: "POST",
    body: formData
  });
  const data = await res.json();

  if (!res.ok || data.error || !data.id) {
    throw new Error(
      data?.error?.message || "Failed to upload video to Facebook Page."
    );
  }

  return {
    id: data.id,
    type: "video",
    url: `https://www.facebook.com/${pageId}/videos/${data.id}`
  };
}

export async function uploadVideoToFacebook({
  pageAccessToken,
  pageId,
  videoFilePath,
  title,
  description,
  hashtags = []
}) {
  if (!fs.existsSync(videoFilePath)) {
    throw new Error("Video file not found on server for Facebook upload.");
  }

  const caption = buildCaption(title, description, hashtags);

  // Try publishing as a Facebook Reel first; fall back to standard Page Video
  // if the video does not meet Reels format/duration requirements.
  try {
    return await uploadAsFacebookReel({
      pageAccessToken,
      pageId,
      videoFilePath,
      caption
    });
  } catch (reelErr) {
    console.warn(
      "Facebook Reel upload fell back to standard Page Video:",
      reelErr.message
    );
    return await uploadAsFacebookPageVideo({
      pageAccessToken,
      pageId,
      videoFilePath,
      title,
      caption
    });
  }
}