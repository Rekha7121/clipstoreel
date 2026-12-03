import express from "express";
import cors from "cors";
import multer from "multer";
import fs from "fs";
import path from "path";
import crypto from "crypto";
import { fileURLToPath } from "url";
import "dotenv/config";

import { supabase } from "./utils/supabase.js";
import { supabaseAdmin } from "./utils/supabaseAdmin.js";

import {
  generateOAuthState,
  hashOAuthState,
  createYouTubeAuthUrl,
  exchangeGoogleCode,
  encryptToken,
  decryptToken,
  refreshGoogleAccessToken,
  uploadVideoToYouTube,
  getGoogleUser,
  getYouTubeChannel
} from "./services/youtubeService.js";

import {
  createInstagramAuthUrl,
  exchangeInstagramCode,
  getInstagramBusinessAccount,
  uploadVideoToInstagram
} from "./services/instagramService.js";

// ==========================================
// APPLICATION SETUP
// ==========================================

const app = express();
const PORT = Number(process.env.PORT || 4000);
const FRONTEND_URL = (process.env.FRONTEND_URL || "http://localhost:5173").replace(/\/$/, "");

// Resolve __dirname in ES Modules
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Ensure local uploads directory exists
const uploadsDir = path.join(__dirname, "uploads");
fs.mkdirSync(uploadsDir, { recursive: true });

app.use(cors());
app.use(express.json());

// Serve uploaded videos & thumbnails statically
app.use("/uploads", express.static(uploadsDir));

// ==========================================
// OAUTH CALLBACK RESPONSE HELPER
// ==========================================
// Handles BOTH popup windows and full-page redirects:
// - If opened in a popup, notifies the parent app via postMessage and closes the popup.
// - If opened in a normal tab, redirects directly back to the ClipStoreel frontend.
function sendOAuthResult(res, { socialConnection, reason = "" }) {
  const params = new URLSearchParams({
    social_connection: socialConnection
  });

  if (reason) {
    params.set("reason", reason);
  }

  const redirectUrl = `${FRONTEND_URL}/?${params.toString()}`;

  return res.send(`
    <!doctype html>
    <html lang="en">
      <head>
        <meta charset="utf-8" />
        <title>Returning to ClipStoreel...</title>
      </head>
      <body style="font-family: sans-serif; text-align: center; padding: 40px;">
        <p>Returning to ClipStoreel...</p>
        <script>
          (function () {
            const payload = {
              type: "OAUTH_RESULT",
              socialConnection: ${JSON.stringify(socialConnection)},
              reason: ${JSON.stringify(reason)}
            };

            if (window.opener && !window.opener.closed) {
              try {
                window.opener.postMessage(payload, "*");
                window.close();
                return;
              } catch (e) {
                // Fallback to direct redirect if postMessage is blocked
              }
            }

            window.location.replace(${JSON.stringify(redirectUrl)});
          })();
        </script>
      </body>
    </html>
  `);
}

// ==========================================
// FILE UPLOAD CONFIGURATION (MULTER)
// ==========================================

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, uploadsDir);
  },
  filename: (req, file, cb) => {
    const extension = path.extname(file.originalname);
    const safeName = `${Date.now()}-${crypto.randomUUID()}${extension}`;
    cb(null, safeName);
  }
});

const upload = multer({
  storage,
  limits: {
    fileSize: 500 * 1024 * 1024 // 500 MB max
  },
  fileFilter: (req, file, cb) => {
    if (file.fieldname === "video" && !file.mimetype.startsWith("video/")) {
      return cb(new Error("Please upload a valid video file."));
    }

    if (file.fieldname === "thumbnail" && !file.mimetype.startsWith("image/")) {
      return cb(new Error("Please upload a valid image file."));
    }

    cb(null, true);
  }
});

// ==========================================
// AUTHENTICATION MIDDLEWARE (SUPABASE JWT)
// ==========================================

async function verifySupabaseUser(req, res, next) {
  try {
    const authorization = req.headers.authorization || "";

    if (!authorization.startsWith("Bearer ")) {
      return res.status(401).json({
        success: false,
        message: "Authentication token is missing."
      });
    }

    const accessToken = authorization.slice(7);
    const { data, error } = await supabase.auth.getUser(accessToken);

    if (error || !data?.user) {
      return res.status(401).json({
        success: false,
        message: "Invalid or expired authentication token."
      });
    }

    req.user = data.user;
    next();
  } catch (error) {
    console.error("Authentication verification failed:", error);
    return res.status(401).json({
      success: false,
      message: "Unable to verify user authentication."
    });
  }
}

// ==========================================
// HEALTH CHECK ROUTES
// ==========================================

app.get("/api/health", (req, res) => {
  res.json({
    success: true,
    message: "ClipStoreel backend is running",
    port: PORT
  });
});

app.get("/api/auth-check", verifySupabaseUser, (req, res) => {
  res.json({
    success: true,
    message: "Supabase user authentication verified.",
    userId: req.user.id
  });
});

app.get("/api/supabase-health", async (req, res) => {
  try {
    const { error } = await supabase.from("posts").select("id").limit(1);
    if (error) throw error;

    res.json({
      success: true,
      message: "ClipStoreel is connected to Supabase!"
    });
  } catch (error) {
    console.error("Supabase health error:", error.message);
    res.status(500).json({
      success: false,
      message: "Supabase database connection failed."
    });
  }
});

// ==========================================
// MULTI-USER POSTS API
// ==========================================

// Convert database post row into frontend-friendly shape
function formatPost(post) {
  return {
    id: post.id,
    title: post.title,
    description: post.description || "",
    hashtags: Array.isArray(post.hashtags)
      ? post.hashtags.join(" ")
      : post.hashtags || "",
    platforms: post.platforms || [],
    videoName: post.video_name || "",
    videoUrl: post.video_url || "",
    thumbnailName: post.thumbnail_name || "",
    thumbnailUrl: post.thumbnail_url || "",
    scheduledAt: post.scheduled_at,
    status: post.status,
    createdAt: post.created_at
  };
}

// Get all posts belonging to the logged-in user
app.get("/api/posts", verifySupabaseUser, async (req, res) => {
  try {
    const { data, error } = await supabaseAdmin
      .from("posts")
      .select("*")
      .eq("user_id", req.user.id)
      .order("created_at", { ascending: false });

    if (error) throw error;

    res.json({
      success: true,
      posts: (data || []).map(formatPost)
    });
  } catch (error) {
    console.error("Get posts error:", error);
    res.status(500).json({
      success: false,
      message: "Unable to load your posts."
    });
  }
});

// Create a new post (Draft or Scheduled) for the logged-in user
app.post(
  "/api/posts",
  verifySupabaseUser,
  upload.fields([
    { name: "video", maxCount: 1 },
    { name: "thumbnail", maxCount: 1 }
  ]),
  async (req, res) => {
    try {
      const { title, description, hashtags, platforms, scheduledAt, status } = req.body;
      const video = req.files?.video?.[0];
      const thumbnail = req.files?.thumbnail?.[0];

      if (!title?.trim()) {
        return res.status(400).json({
          success: false,
          message: "Video title is required."
        });
      }

      if (!video) {
        return res.status(400).json({
          success: false,
          message: "Please upload a video."
        });
      }

      let parsedPlatforms = [];
      try {
        parsedPlatforms = JSON.parse(platforms || "[]");
      } catch {
        return res.status(400).json({
          success: false,
          message: "Invalid platform selection."
        });
      }

      const allowedPlatforms = ["YouTube", "Instagram", "Facebook", "LinkedIn"];
      if (
        !Array.isArray(parsedPlatforms) ||
        parsedPlatforms.length === 0 ||
        parsedPlatforms.some((platform) => !allowedPlatforms.includes(platform))
      ) {
        return res.status(400).json({
          success: false,
          message: "Select at least one valid platform."
        });
      }

      const postStatus = status === "Draft" ? "Draft" : "Scheduled";
      if (postStatus === "Scheduled") {
        const date = new Date(scheduledAt);
        if (!scheduledAt || Number.isNaN(date.getTime()) || date <= new Date()) {
          return res.status(400).json({
            success: false,
            message: "Choose a valid future scheduling date and time."
          });
        }
      }

      const parsedHashtags = Array.isArray(hashtags)
        ? hashtags
        : String(hashtags || "")
            .split(/\s+/)
            .filter(Boolean);

      // Default to local uploads path (used for direct Draft uploads)
      let videoUrl = `/uploads/${video.filename}`;
      let thumbnailUrl = thumbnail ? `/uploads/${thumbnail.filename}` : "";

      // For Scheduled posts, upload to Supabase Storage so Instagram gets a public HTTPS URL
      if (postStatus === "Scheduled") {
        const uploadedVideo = await uploadFileToSupabaseStorage(video.path, "videos");
        videoUrl = uploadedVideo.publicUrl;

        if (thumbnail?.path) {
          const uploadedThumb = await uploadFileToSupabaseStorage(
            thumbnail.path,
            "thumbnails"
          );
          thumbnailUrl = uploadedThumb.publicUrl;
        }
      }

      const postRecord = {
        id: crypto.randomUUID(),
        user_id: req.user.id, // Always derived from verified Supabase token
        title: title.trim(),
        description: description || "",
        hashtags: parsedHashtags,
        platforms: parsedPlatforms,
        video_name: video.originalname,
        video_url: videoUrl,
        thumbnail_name: thumbnail?.originalname || "",
        thumbnail_url: thumbnailUrl,
        scheduled_at: postStatus === "Scheduled" ? scheduledAt : null,
        status: postStatus
      };

      const { data, error } = await supabaseAdmin
        .from("posts")
        .insert(postRecord)
        .select()
        .single();

      if (error) throw error;

      res.status(201).json({
        success: true,
        message: "Post saved successfully.",
        post: formatPost(data)
      });
    } catch (error) {
      console.error("Post creation error:", error);
      res.status(500).json({
        success: false,
        message: "Unable to save post."
      });
    }
  }
);
// Delete a post owned by the logged-in user and clean up local media files
app.delete("/api/posts/:id", verifySupabaseUser, async (req, res) => {
  try {
    const { data: post, error: findError } = await supabaseAdmin
      .from("posts")
      .select("id, video_url, thumbnail_url")
      .eq("id", req.params.id)
      .eq("user_id", req.user.id)
      .maybeSingle();

    if (findError) throw findError;

    if (!post) {
      return res.status(404).json({
        success: false,
        message: "Post not found."
      });
    }

    const { error: deleteError } = await supabaseAdmin
      .from("posts")
      .delete()
      .eq("id", req.params.id)
      .eq("user_id", req.user.id);

    if (deleteError) throw deleteError;

    for (const url of [post.video_url, post.thumbnail_url]) {
      if (url?.startsWith("/uploads/")) {
        const filename = path.basename(url);
        const filePath = path.join(uploadsDir, filename);
        if (fs.existsSync(filePath)) {
          fs.unlinkSync(filePath);
        }
      }
    }

    res.json({
      success: true,
      message: "Post deleted successfully."
    });
  } catch (error) {
    console.error("Post deletion error:", error);
    res.status(500).json({
      success: false,
      message: "Unable to delete post."
    });
  }
});

// ==========================================
// INSTAGRAM CONNECTION ROUTES
// ==========================================

// Start Instagram Unified Login OAuth flow
app.post("/api/social/instagram/connect", verifySupabaseUser, async (req, res) => {
  try {
    const userId = req.user.id;
    const state = generateOAuthState();
    const stateHash = hashOAuthState(state);

    // Save short-lived CSRF state tied to the logged-in user
    const { error } = await supabaseAdmin.from("social_oauth_states").insert({
      state_hash: stateHash,
      user_id: userId,
      expires_at: new Date(Date.now() + 10 * 60 * 1000).toISOString()
    });

    if (error) throw error;

    const mode = req.body?.mode === "credentials" ? "credentials" : "quick";
    const authUrl = createInstagramAuthUrl(state, mode);
    res.json({ success: true, authUrl });
  } catch (error) {
    console.error("Instagram connect error:", error);
    res.status(500).json({
      success: false,
      message: error.message || "Unable to start Instagram connection."
    });
  }
});

// Instagram OAuth callback — always returns to the frontend tool with clear status/reason
app.get("/api/social/instagram/callback", async (req, res) => {
  try {
    const { code, state, error: oauthError, error_description: errorDescription } = req.query;

    if (oauthError) {
      throw new Error(
        errorDescription || "Instagram authorization was cancelled or denied."
      );
    }

    if (!code || !state || typeof state !== "string") {
      throw new Error("Missing Instagram authorization code or state.");
    }

    const stateHash = hashOAuthState(state);

    // Consume the one-time OAuth state and verify it has not expired
    const { data: savedState, error: stateError } = await supabaseAdmin
      .from("social_oauth_states")
      .delete()
      .eq("state_hash", stateHash)
      .gt("expires_at", new Date().toISOString())
      .select("user_id")
      .maybeSingle();

    if (stateError) throw stateError;

    if (!savedState) {
      throw new Error("Invalid or expired Instagram connection request. Please try again.");
    }

    // Exchange code for token and fetch assigned Instagram Professional account
    const tokenData = await exchangeInstagramCode(code);
    const instagramAccount = await getInstagramBusinessAccount(tokenData.access_token);
    const encryptedToken = encryptToken(tokenData.access_token);

    const expiresAt = tokenData.expires_in
      ? new Date(Date.now() + tokenData.expires_in * 1000).toISOString()
      : null;

    // Save or update the user's Instagram connection in Supabase
    const { error: saveError } = await supabaseAdmin
      .from("social_accounts")
      .upsert(
        {
          user_id: savedState.user_id,
          platform: "instagram",
          account_id: instagramAccount.id,
          account_name: instagramAccount.username,
          account_email: null,
          access_token_encrypted: encryptedToken,
          refresh_token_encrypted: null,
          token_expires_at: expiresAt,
          scopes: [],
          connected: true,
          updated_at: new Date().toISOString()
        },
        { onConflict: "user_id,platform" }
      );

    if (saveError) throw saveError;

    return sendOAuthResult(res, {
      socialConnection: "instagram_success"
    });
  } catch (error) {
    console.error("Instagram callback error:", error);

    // Detect missing Professional Instagram account specifically
    if (
      error.code === "NO_INSTAGRAM_ACCOUNT" ||
      (error.message || "").toLowerCase().includes("no assigned instagram account") ||
      (error.message || "").toLowerCase().includes("no professional")
    ) {
      return sendOAuthResult(res, {
        socialConnection: "instagram_no_account",
        reason:
          error.message ||
          "No Professional (Business or Creator) Instagram account was found."
      });
    }

    return sendOAuthResult(res, {
      socialConnection: "instagram_error",
      reason: error.message || "Instagram connection failed. Please try again."
    });
  }
});

// Disconnect Instagram for the logged-in user
app.delete("/api/social/instagram/disconnect", verifySupabaseUser, async (req, res) => {
  try {
    const { error } = await supabaseAdmin
      .from("social_accounts")
      .delete()
      .eq("user_id", req.user.id)
      .eq("platform", "instagram");

    if (error) throw error;

    res.json({
      success: true,
      message: "Instagram disconnected successfully."
    });
  } catch (error) {
    console.error("Instagram disconnect error:", error);
    res.status(500).json({
      success: false,
      message: "Unable to disconnect Instagram."
    });
  }
});

// ==========================================
// YOUTUBE CONNECTION ROUTES
// ==========================================

// Start YouTube OAuth flow
app.post("/api/social/youtube/connect", verifySupabaseUser, async (req, res) => {
  try {
    const state = generateOAuthState();
    const stateHash = hashOAuthState(state);
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();

    const { error } = await supabaseAdmin.from("social_oauth_states").insert({
      state_hash: stateHash,
      user_id: req.user.id,
      expires_at: expiresAt
    });

    if (error) throw error;

    const mode = req.body?.mode === "credentials" ? "credentials" : "quick";
    const authUrl = createYouTubeAuthUrl(state, mode);
    res.json({ success: true, authUrl });
  } catch (error) {
    console.error("YouTube connection start error:", error);
    res.status(500).json({
      success: false,
      message: "Unable to start YouTube connection."
    });
  }
});

// Google/YouTube OAuth callback — always returns to the frontend tool with clear status/reason
app.get("/api/social/youtube/callback", async (req, res) => {
  try {
    const { code, state, error: googleError } = req.query;

    if (googleError) {
      return sendOAuthResult(res, {
        socialConnection: "youtube_error",
        reason: "YouTube authorization was cancelled or denied."
      });
    }

    if (!code || !state) {
      return sendOAuthResult(res, {
        socialConnection: "youtube_error",
        reason: "Missing YouTube authorization code or state."
      });
    }

    const stateHash = hashOAuthState(String(state));

    // Consume the one-time OAuth state
    const { data: stateRecord, error: stateError } = await supabaseAdmin
      .from("social_oauth_states")
      .delete()
      .eq("state_hash", stateHash)
      .gt("expires_at", new Date().toISOString())
      .select("user_id")
      .maybeSingle();

    if (stateError || !stateRecord) {
      return sendOAuthResult(res, {
        socialConnection: "youtube_error",
        reason: "Invalid or expired YouTube connection request. Please try again."
      });
    }

    // Exchange code for tokens and fetch Google profile + YouTube channel
    const tokens = await exchangeGoogleCode(String(code));
    const googleUser = await getGoogleUser(tokens.access_token);
    const channel = await getYouTubeChannel(tokens.access_token);

    // Preserve existing refresh token if Google didn't issue a new one
    let refreshToken = tokens.refresh_token || null;
    if (!refreshToken) {
      const { data: existingAccount } = await supabaseAdmin
        .from("social_accounts")
        .select("refresh_token_encrypted")
        .eq("user_id", stateRecord.user_id)
        .eq("platform", "youtube")
        .maybeSingle();

      if (existingAccount?.refresh_token_encrypted) {
        refreshToken = existingAccount.refresh_token_encrypted;
      }
    } else {
      refreshToken = encryptToken(refreshToken);
    }

    if (!refreshToken) {
      throw new Error(
        "Google did not provide a refresh token. Please reconnect YouTube."
      );
    }

    const { error: saveError } = await supabaseAdmin
      .from("social_accounts")
      .upsert(
        {
          user_id: stateRecord.user_id,
          platform: "youtube",
          account_id: channel.id,
          account_name: channel.name,
          account_email: googleUser.email || null,
          access_token_encrypted: encryptToken(tokens.access_token),
          refresh_token_encrypted: refreshToken,
          token_expires_at: tokens.expires_in
            ? new Date(Date.now() + tokens.expires_in * 1000).toISOString()
            : null,
          scopes: tokens.scope ? tokens.scope.split(" ") : [],
          connected: true,
          updated_at: new Date().toISOString()
        },
        { onConflict: "user_id,platform" }
      );

    if (saveError) throw saveError;

    return sendOAuthResult(res, {
      socialConnection: "youtube_success"
    });
  } catch (error) {
    console.error("YouTube OAuth callback error:", error);

    if (
      error.code === "NO_YOUTUBE_CHANNEL" ||
      (error.message || "").toLowerCase().includes("no youtube channel")
    ) {
      return sendOAuthResult(res, {
        socialConnection: "youtube_no_channel",
        reason:
          "This Google account does not have a YouTube channel yet. Please create one first, then reconnect."
      });
    }

    return sendOAuthResult(res, {
      socialConnection: "youtube_error",
      reason: error.message || "YouTube connection failed. Please try again."
    });
  }
});

// ==========================================
// GET LOGGED-IN USER'S SOCIAL ACCOUNTS
// ==========================================

app.get("/api/social/accounts", verifySupabaseUser, async (req, res) => {
  try {
    const { data, error } = await supabaseAdmin
      .from("social_accounts")
      .select(
        "id, platform, account_id, account_name, account_email, connected, created_at, updated_at"
      )
      .eq("user_id", req.user.id);

    if (error) throw error;

    res.json({
      success: true,
      accounts: data || []
    });
  } catch (error) {
    console.error("Social accounts fetch error:", error);
    res.status(500).json({
      success: false,
      message: "Unable to load connected accounts."
    });
  }
});

// ==========================================
// DISCONNECT YOUTUBE
// ==========================================

app.delete("/api/social/youtube/disconnect", verifySupabaseUser, async (req, res) => {
  try {
    const { error } = await supabaseAdmin
      .from("social_accounts")
      .delete()
      .eq("user_id", req.user.id)
      .eq("platform", "youtube");

    if (error) throw error;

    res.json({
      success: true,
      message: "YouTube disconnected successfully."
    });
  } catch (error) {
    console.error("YouTube disconnect error:", error);
    res.status(500).json({
      success: false,
      message: "Unable to disconnect YouTube."
    });
  }
});

// ==========================================
// PUBLISH SAVED VIDEO TO YOUTUBE & INSTAGRAM
// ==========================================

// ==========================================
// REUSABLE PUBLISH HELPER (DIRECT + SCHEDULED)
// ==========================================

async function publishPostToPlatforms(post, userId, targetPlatforms = null) {
  const { data: accounts, error: accError } = await supabaseAdmin
    .from("social_accounts")
    .select("*")
    .eq("user_id", userId)
    .eq("connected", true);

  if (accError) throw accError;

  const rawPlatforms = targetPlatforms || post.platforms || [];
  const platformsToPublish = Array.isArray(rawPlatforms)
    ? rawPlatforms
    : JSON.parse(rawPlatforms || "[]");

  const videoFilePath = path.join(uploadsDir, path.basename(post.video_url));
  const thumbnailFilePath = post.thumbnail_url
    ? path.join(uploadsDir, path.basename(post.thumbnail_url))
    : null;

  const results = {};
  const errors = {};

  // 1. Upload to YouTube
  if (platformsToPublish.includes("YouTube")) {
    try {
      const ytAccount = accounts?.find((a) => a.platform === "youtube");
      if (!ytAccount) {
        throw new Error("YouTube is not connected. Please connect YouTube first.");
      }

      const refreshToken = decryptToken(ytAccount.refresh_token_encrypted);
      const freshAccessToken = await refreshGoogleAccessToken(refreshToken);

      results.youtube = await uploadVideoToYouTube({
        accessToken: freshAccessToken,
        videoFilePath,
        thumbnailFilePath,
        title: post.title,
        description: post.description,
        hashtags: post.hashtags || []
      });
      console.log("YouTube upload succeeded:", results.youtube.url);
    } catch (ytErr) {
      console.error("YouTube publish error:", ytErr.message);
      errors.youtube = ytErr.message;
    }
  }

  // 2. Upload to Instagram
  if (platformsToPublish.includes("Instagram")) {
    try {
      const igAccount = accounts?.find((a) => a.platform === "instagram");
      if (!igAccount) {
        throw new Error("Instagram is not connected. Please connect Instagram first.");
      }

      const igAccessToken = decryptToken(igAccount.access_token_encrypted);

      const publicBaseUrl = (
        process.env.BACKEND_URL ||
        process.env.PUBLIC_BACKEND_URL ||
        ""
      ).replace(/\/$/, "");

      // Fixed: Always use Supabase https:// thumbnail directly, even without ngrok
      let coverUrl = "";
      if (post.thumbnail_url) {
        if (post.thumbnail_url.startsWith("https://")) {
          coverUrl = post.thumbnail_url;
        } else if (publicBaseUrl.startsWith("https://")) {
          coverUrl = `${publicBaseUrl}${post.thumbnail_url.startsWith("/") ? "" : "/"}${post.thumbnail_url}`;
        }
      }

      results.instagram = await uploadVideoToInstagram({
        accessToken: igAccessToken,
        igAccountId: igAccount.account_id,
        videoFilePath,
        coverUrl,
        title: post.title,
        description: post.description,
        hashtags: post.hashtags || []
      });
      console.log("Instagram upload succeeded:", results.instagram);
    } catch (igErr) {
      console.error("Instagram publish error:", igErr.message);
      errors.instagram = igErr.message;
    }
  }

  if (Object.keys(results).length === 0) {
    const combined = Object.entries(errors)
      .map(([p, msg]) => `${p}: ${msg}`)
      .join(" | ");
    throw new Error(combined || "Video upload failed.");
  }

  await supabaseAdmin
    .from("posts")
    .update({ status: "Published" })
    .eq("id", post.id)
    .eq("user_id", userId);

  const warning =
    Object.keys(errors).length > 0
      ? ` (Failed on ${Object.entries(errors)
          .map(([p, m]) => `${p}: ${m}`)
          .join(", ")})`
      : "";

  return {
    message: `Uploaded to ${Object.keys(results).join(" & ")}!${warning}`,
    results,
    errors
  };
}
// Upload a local file to Supabase Storage and return its public HTTPS URL
async function uploadFileToSupabaseStorage(localFilePath, folder = "videos") {
  const fileBuffer = fs.readFileSync(localFilePath);
  const ext = path.extname(localFilePath) || ".mp4";
  const storagePath = `${folder}/${Date.now()}-${Math.random().toString(36).slice(2)}${ext}`;

  const contentType =
    ext === ".jpg" || ext === ".jpeg"
      ? "image/jpeg"
      : ext === ".png"
      ? "image/png"
      : "video/mp4";

  const { error } = await supabaseAdmin.storage
    .from("scheduled-videos")
    .upload(storagePath, fileBuffer, { contentType, upsert: false });

  if (error) {
    throw new Error(`Supabase Storage upload failed: ${error.message}`);
  }

  const { data } = supabaseAdmin.storage
    .from("scheduled-videos")
    .getPublicUrl(storagePath);

  return { publicUrl: data.publicUrl, storagePath };
}

// Delete a file from Supabase Storage after it has been published
async function deleteFromSupabaseStorage(publicUrl) {
  if (!publicUrl || !publicUrl.includes("/scheduled-videos/")) return;
  const storagePath = publicUrl.split("/scheduled-videos/")[1];
  if (!storagePath) return;

  await supabaseAdmin.storage.from("scheduled-videos").remove([storagePath]);
}
// Direct publish endpoint (unchanged behavior)
app.post("/api/posts/:id/publish", verifySupabaseUser, async (req, res) => {
  try {
    const { data: post, error: postError } = await supabaseAdmin
      .from("posts")
      .select("*")
      .eq("id", req.params.id)
      .eq("user_id", req.user.id)
      .maybeSingle();

    if (postError || !post) {
      return res.status(404).json({
        success: false,
        message: "Video post not found."
      });
    }

    const output = await publishPostToPlatforms(
      post,
      req.user.id,
      req.body.platforms || null
    );

    res.json({ success: true, ...output });
  } catch (error) {
    console.error("Publish error:", error);
    res.status(400).json({
      success: false,
      message: error.message || "Failed to upload video."
    });
  }
});

// ==========================================
// BACKGROUND SCHEDULER (CHECKS EVERY 30 SECONDS)
// ==========================================

let schedulerRunning = false;

async function processScheduledPosts() {
  if (schedulerRunning) return;
  schedulerRunning = true;

  try {
    const nowIso = new Date().toISOString();

    // Find all Scheduled posts whose scheduled_at time has arrived
    const { data: duePosts, error } = await supabaseAdmin
      .from("posts")
      .select("*")
      .eq("status", "Scheduled")
      .lte("scheduled_at", nowIso);

    if (error || !duePosts?.length) return;

    for (const post of duePosts) {
      // Lock the post so it isn't picked up twice on the next tick
      await supabaseAdmin
        .from("posts")
        .update({ status: "Publishing" })
        .eq("id", post.id)
        .eq("status", "Scheduled");

      let tempVideoPath = null;
      let tempThumbPath = null;

      try {
        const platforms = Array.isArray(post.platforms)
          ? post.platforms
          : JSON.parse(post.platforms || "[]");

        // Download scheduled video from Supabase Storage to uploadsDir so YouTube & Instagram can read it
        if (typeof post.video_url === "string" && post.video_url.startsWith("https://")) {
          const videoRes = await fetch(post.video_url);
          if (!videoRes.ok) {
            throw new Error(`Failed to download scheduled video from Supabase (${videoRes.status})`);
          }
          const videoBuffer = Buffer.from(await videoRes.arrayBuffer());
          tempVideoPath = path.join(uploadsDir, path.basename(post.video_url));
          fs.writeFileSync(tempVideoPath, videoBuffer);
        }

        // Download scheduled thumbnail from Supabase Storage if present
        if (typeof post.thumbnail_url === "string" && post.thumbnail_url.startsWith("https://")) {
          const thumbRes = await fetch(post.thumbnail_url);
          if (thumbRes.ok) {
            const thumbBuffer = Buffer.from(await thumbRes.arrayBuffer());
            tempThumbPath = path.join(uploadsDir, path.basename(post.thumbnail_url));
            fs.writeFileSync(tempThumbPath, thumbBuffer);
          }
        }

        console.log(`Auto-publishing scheduled post: ${post.title} (${post.id}) ->`, platforms);
        await publishPostToPlatforms(post, post.user_id, platforms);
        // SEARCH FOR: await publishPostToPlatforms(post, post.user_id, platforms);
        console.log(`Auto-publishing scheduled post: ${post.title} (${post.id}) ->`, platforms);
        await publishPostToPlatforms(post, post.user_id, platforms);
        // Update status from "Publishing" to "Published" in Supabase
          await supabaseAdmin
             .from("posts")
             .update({ status: "Published" })
             .eq("id", post.id);

        // Update status from "Publishing" to "Published" in Supabase
        await supabaseAdmin
          .from("posts")
          .update({ status: "Published" })
          .eq("id", post.id);

        // Delete video & thumbnail from Supabase Storage after publishing
        await deleteFromSupabaseStorage(post.video_url);
        await deleteFromSupabaseStorage(post.thumbnail_url);

        // Delete video & thumbnail from Supabase Storage after publishing
        await deleteFromSupabaseStorage(post.video_url);
        await deleteFromSupabaseStorage(post.thumbnail_url);
      } catch (err) {
        console.error(`Scheduled publish failed for ${post.id}:`, err.message);
        await supabaseAdmin
          .from("posts")
          .update({ status: "Failed" })
          .eq("id", post.id);
      } finally {
        // Clean up temporary local files
        if (tempVideoPath && fs.existsSync(tempVideoPath)) {
          fs.unlinkSync(tempVideoPath);
        }
        if (tempThumbPath && fs.existsSync(tempThumbPath)) {
          fs.unlinkSync(tempThumbPath);
        }
      }
    }
  } catch (err) {
    console.error("Scheduler check error:", err.message);
  } finally {
    schedulerRunning = false;
  }
}

// Start the scheduler right before app.listen(...)
setInterval(processScheduledPosts, 30 * 1000);

// ==========================================
// GLOBAL ERROR HANDLER
// ==========================================

app.use((error, req, res, next) => {
  console.error("Backend error:", error);

  if (error instanceof multer.MulterError) {
    return res.status(400).json({
      success: false,
      message:
        error.code === "LIMIT_FILE_SIZE"
          ? "File exceeds the 500 MB upload limit."
          : error.message
    });
  }

  res.status(400).json({
    success: false,
    message: error.message || "Request failed."
  });
});

// ==========================================
// START SERVER
// ==========================================

app.listen(PORT, () => {
  console.log("--------------------------------");
  console.log("ClipStoreel Backend Started");
  console.log(`http://localhost:${PORT}`);
  console.log("--------------------------------");
});