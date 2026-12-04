// Express web server & middleware imports
import express from "express";
import cors from "cors";
import multer from "multer";
import fs from "fs";
import path from "path";
import crypto from "crypto";
import { fileURLToPath } from "url";
import "dotenv/config";

// Supabase client (auth token check) and admin client (DB & Storage operations)
import { supabase } from "./utils/supabase.js";
import { supabaseAdmin } from "./utils/supabaseAdmin.js";

// YouTube OAuth, token encryption/refresh, and video upload service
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

// Instagram OAuth and Reels publishing service
import {
  createInstagramAuthUrl,
  exchangeInstagramCode,
  getInstagramBusinessAccount,
  uploadVideoToInstagram
} from "./services/instagramService.js";

// Facebook Page OAuth and video publishing service
import {
  createFacebookAuthUrl,
  exchangeFacebookCode,
  getFacebookPage,
  uploadVideoToFacebook
} from "./services/facebookService.js";

// ==========================================
// APPLICATION SETUP
// ==========================================

const app = express();
const PORT = Number(process.env.PORT || 4000);
// Normalize frontend origin (strip trailing slash) for OAuth redirects
const FRONTEND_URL = (process.env.FRONTEND_URL || "http://localhost:5173").replace(/\/$/, "");

// Resolve __dirname in ES module scope
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Ensure local temporary uploads folder exists
const uploadsDir = path.join(__dirname, "uploads");
fs.mkdirSync(uploadsDir, { recursive: true });

// Enable CORS and JSON body parsing
app.use(cors());
app.use(express.json());

// Serve locally stored videos and thumbnails
app.use("/uploads", express.static(uploadsDir));

// ==========================================
// FILE PATH & REMOTE MEDIA HELPERS
// ==========================================

// Extract clean filename from either a local path or an HTTPS URL
function getSafeFileName(fileUrl) {
  if (!fileUrl) return "";
  try {
    if (fileUrl.startsWith("http://") || fileUrl.startsWith("https://")) {
      return path.basename(new URL(fileUrl).pathname);
    }
  } catch {
    // Fall back to path.basename if URL parsing fails
  }
  return path.basename(fileUrl);
}

// Safely delete a file from disk if it exists
function safeUnlink(filePath) {
  if (filePath && fs.existsSync(filePath)) {
    fs.unlinkSync(filePath);
  }
}

// Download remote Supabase Storage media into local uploads folder for publishing
async function downloadRemoteFileToUploads(fileUrl, required = true) {
  if (typeof fileUrl !== "string" || !fileUrl.startsWith("https://")) {
    return null;
  }

  const res = await fetch(fileUrl);
  if (!res.ok) {
    if (required) {
      throw new Error(`Failed to download scheduled media from Supabase (${res.status})`);
    }
    return null;
  }

  const buffer = Buffer.from(await res.arrayBuffer());
  const localPath = path.join(uploadsDir, getSafeFileName(fileUrl));
  fs.writeFileSync(localPath, buffer);
  return localPath;
}

// Parse boolean Short flag from request body or DB record
function parseIsShortFlag(value) {
  return value === true || String(value).toLowerCase() === "true";
}

// ==========================================
// OAUTH CALLBACK RESPONSE HELPER
// ==========================================
// Sends OAuth result back to popup opener via postMessage, or redirects full-page tabs to FRONTEND_URL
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

// Store uploaded video and thumbnail files on disk with unique UUID names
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

// Enforce 500 MB limit and validate video/image MIME types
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

// Verify Bearer JWT token with Supabase Auth and attach req.user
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

// Basic server liveness probe
app.get("/api/health", (req, res) => {
  res.json({
    success: true,
    message: "ClipStoreel backend is running",
    port: PORT
  });
});

// Authenticated token verification check
app.get("/api/auth-check", verifySupabaseUser, (req, res) => {
  res.json({
    success: true,
    message: "Supabase user authentication verified.",
    userId: req.user.id
  });
});

// Database connectivity check against posts table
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

// Normalize database post row into frontend-expected fields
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
    isShort: parseIsShortFlag(post.is_short),
    scheduledAt: post.scheduled_at,
    status: post.status,
    createdAt: post.created_at
  };
}

// Fetch all posts belonging to the authenticated user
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

// Create a Draft or Scheduled post for the authenticated user
app.post(
  "/api/posts",
  verifySupabaseUser,
  upload.fields([
    { name: "video", maxCount: 1 },
    { name: "thumbnail", maxCount: 1 }
  ]),
  async (req, res) => {
    const video = req.files?.video?.[0];
    const thumbnail = req.files?.thumbnail?.[0];
    // Draft files stay on disk until direct publish completes
    let keepLocalFiles = false;

    try {
      const {
        title,
        description,
        hashtags,
        platforms,
        scheduledAt,
        status,
        isShort
      } = req.body;

      const shortVideo = parseIsShortFlag(isShort);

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

      const hasYouTube = parsedPlatforms.includes("YouTube");
      const supabaseScheduledPlatforms = parsedPlatforms.filter((p) => p !== "YouTube");

      // Default URLs for local Draft posts
      let videoUrl = `/uploads/${video.filename}`;
      let thumbnailUrl = thumbnail ? `/uploads/${thumbnail.filename}` : "";
      let youtubeScheduledResult = null;

      if (postStatus === "Scheduled") {
        // 1. Schedule YouTube directly via publishAt; skip custom thumbnail when shortVideo is true
        if (hasYouTube) {
          const { data: ytAccount, error: ytAccError } = await supabaseAdmin
            .from("social_accounts")
            .select("*")
            .eq("user_id", req.user.id)
            .eq("platform", "youtube")
            .eq("connected", true)
            .maybeSingle();

          if (ytAccError || !ytAccount) {
            return res.status(400).json({
              success: false,
              message: "YouTube is not connected. Please connect YouTube first."
            });
          }

          const refreshToken = decryptToken(ytAccount.refresh_token_encrypted);
          const freshAccessToken = await refreshGoogleAccessToken(refreshToken);

          // Skip YouTube thumbnail for Shorts while keeping thumbnail available for IG/FB
          const ytThumbnailPath = shortVideo ? null : thumbnail?.path || null;

          youtubeScheduledResult = await uploadVideoToYouTube({
            accessToken: freshAccessToken,
            videoFilePath: video.path,
            thumbnailFilePath: ytThumbnailPath,
            title: title.trim(),
            description: description || "",
            hashtags: parsedHashtags,
            publishAt: scheduledAt
          });

          videoUrl = youtubeScheduledResult.url;
          if (supabaseScheduledPlatforms.length === 0) {
            thumbnailUrl = "";
          }
        }

        // 2. Upload video and thumbnail (for IG & FB) to Supabase Storage for scheduled execution
        if (supabaseScheduledPlatforms.length > 0) {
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
      }

      const storedPlatforms =
        postStatus === "Scheduled" && hasYouTube
          ? supabaseScheduledPlatforms
          : parsedPlatforms;

      const storedStatus =
        postStatus === "Scheduled" && hasYouTube && supabaseScheduledPlatforms.length === 0
          ? "Published"
          : postStatus;

      const postRecord = {
        id: crypto.randomUUID(),
        user_id: req.user.id,
        title: title.trim(),
        description: description || "",
        hashtags: parsedHashtags,
        platforms: storedPlatforms,
        video_name: video.originalname,
        video_url: videoUrl,
        thumbnail_name: thumbnail?.originalname || "",
        thumbnail_url: thumbnailUrl,
        is_short: shortVideo,
        scheduled_at:
          postStatus === "Scheduled" && supabaseScheduledPlatforms.length > 0
            ? scheduledAt
            : null,
        status: storedStatus
      };

      // Insert post row; if is_short column is not yet migrated in DB, retry without is_short
      let { data, error } = await supabaseAdmin
        .from("posts")
        .insert(postRecord)
        .select()
        .single();

      if (error && String(error.message || "").includes("is_short")) {
        const { is_short: _omitted, ...fallbackRecord } = postRecord;
        const retryResult = await supabaseAdmin
          .from("posts")
          .insert(fallbackRecord)
          .select()
          .single();
        data = retryResult.data;
        error = retryResult.error;
      }

      if (error) throw error;

      if (postStatus === "Draft") {
        keepLocalFiles = true;
      }

      const responseMessage =
        postStatus === "Scheduled" && hasYouTube
          ? supabaseScheduledPlatforms.length > 0
            ? `Scheduled on YouTube Studio and queued in Supabase for ${supabaseScheduledPlatforms.join(" & ")}.`
            : "Scheduled directly in YouTube Studio."
          : "Post saved successfully.";

      res.status(201).json({
        success: true,
        message: responseMessage,
        youtubeUrl: youtubeScheduledResult?.url || "",
        post: formatPost({ ...data, is_short: shortVideo })
      });
    } catch (error) {
      console.error("Post creation error:", error);
      res.status(500).json({
        success: false,
        message: error.message || "Unable to save post."
      });
    } finally {
      if (!keepLocalFiles) {
        safeUnlink(video?.path);
        safeUnlink(thumbnail?.path);
      }
    }
  }
);

// Delete a post owned by the authenticated user and clean up local/Supabase media files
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
        safeUnlink(path.join(uploadsDir, path.basename(url)));
      } else if (url?.startsWith("https://")) {
        await deleteFromSupabaseStorage(url);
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

// Initiate Instagram OAuth flow with one-time CSRF state
app.post("/api/social/instagram/connect", verifySupabaseUser, async (req, res) => {
  try {
    const userId = req.user.id;
    const state = generateOAuthState();
    const stateHash = hashOAuthState(state);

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

// Handle Instagram OAuth callback and persist connected account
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

    const tokenData = await exchangeInstagramCode(code);
    const instagramAccount = await getInstagramBusinessAccount(tokenData.access_token);
    const encryptedToken = encryptToken(tokenData.access_token);

    const expiresAt = tokenData.expires_in
      ? new Date(Date.now() + tokenData.expires_in * 1000).toISOString()
      : null;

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

// Disconnect Instagram account for current user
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
// FACEBOOK PAGE CONNECTION ROUTES
// ==========================================

// Initiate Facebook OAuth flow
app.post("/api/social/facebook/connect", verifySupabaseUser, async (req, res) => {
  try {
    const state = generateOAuthState();
    const stateHash = hashOAuthState(state);

    const { error } = await supabaseAdmin.from("social_oauth_states").insert({
      state_hash: stateHash,
      user_id: req.user.id,
      expires_at: new Date(Date.now() + 10 * 60 * 1000).toISOString()
    });

    if (error) throw error;

    const mode = req.body?.mode === "credentials" ? "credentials" : "quick";
    const authUrl = createFacebookAuthUrl(state, mode);
    res.json({ success: true, authUrl });
  } catch (error) {
    console.error("Facebook connect error:", error);
    res.status(500).json({
      success: false,
      message: error.message || "Unable to start Facebook connection."
    });
  }
});

// Handle Facebook OAuth callback and save Page access token
app.get("/api/social/facebook/callback", async (req, res) => {
  try {
    const { code, state, error: oauthError, error_description: errorDescription } = req.query;

    if (oauthError) {
      throw new Error(
        errorDescription || "Facebook authorization was cancelled or denied."
      );
    }

    if (!code || !state || typeof state !== "string") {
      throw new Error("Missing Facebook authorization code or state.");
    }

    const stateHash = hashOAuthState(state);

    const { data: savedState, error: stateError } = await supabaseAdmin
      .from("social_oauth_states")
      .delete()
      .eq("state_hash", stateHash)
      .gt("expires_at", new Date().toISOString())
      .select("user_id")
      .maybeSingle();

    if (stateError) throw stateError;

    if (!savedState) {
      throw new Error("Invalid or expired Facebook connection request. Please try again.");
    }

    const tokenData = await exchangeFacebookCode(String(code));
    const fbPage = await getFacebookPage(tokenData.access_token);
    const encryptedPageToken = encryptToken(fbPage.accessToken);

    const { error: saveError } = await supabaseAdmin
      .from("social_accounts")
      .upsert(
        {
          user_id: savedState.user_id,
          platform: "facebook",
          account_id: fbPage.id,
          account_name: fbPage.name,
          account_email: null,
          access_token_encrypted: encryptedPageToken,
          refresh_token_encrypted: null,
          token_expires_at: null,
          scopes: ["pages_show_list", "pages_read_engagement", "pages_manage_posts"],
          connected: true,
          updated_at: new Date().toISOString()
        },
        { onConflict: "user_id,platform" }
      );

    if (saveError) throw saveError;

    return sendOAuthResult(res, {
      socialConnection: "facebook_success"
    });
  } catch (error) {
    console.error("Facebook callback error:", error);

    if (error.code === "NO_FACEBOOK_PAGE") {
      return sendOAuthResult(res, {
        socialConnection: "facebook_no_page",
        reason: error.message
      });
    }

    return sendOAuthResult(res, {
      socialConnection: "facebook_error",
      reason: error.message || "Facebook connection failed. Please try again."
    });
  }
});

// Disconnect Facebook Page for current user
app.delete("/api/social/facebook/disconnect", verifySupabaseUser, async (req, res) => {
  try {
    const { error } = await supabaseAdmin
      .from("social_accounts")
      .delete()
      .eq("user_id", req.user.id)
      .eq("platform", "facebook");

    if (error) throw error;

    res.json({
      success: true,
      message: "Facebook disconnected successfully."
    });
  } catch (error) {
    console.error("Facebook disconnect error:", error);
    res.status(500).json({
      success: false,
      message: "Unable to disconnect Facebook."
    });
  }
});

// ==========================================
// YOUTUBE CONNECTION ROUTES
// ==========================================

// Initiate Google/YouTube OAuth flow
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

// Handle Google/YouTube OAuth callback and save channel credentials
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

    const tokens = await exchangeGoogleCode(String(code));
    const googleUser = await getGoogleUser(tokens.access_token);
    const channel = await getYouTubeChannel(tokens.access_token);

    // Keep prior refresh token if Google omits refresh_token on re-auth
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

// Return connected social account metadata (excluding encrypted tokens)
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

// Remove YouTube account connection for current user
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
// REUSABLE PUBLISH HELPER (DIRECT + SCHEDULED)
// ==========================================

// Publish a post across target platforms with platform-specific thumbnail handling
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

  const shortVideo = parseIsShortFlag(post.is_short ?? post.isShort);
  const videoFilePath = path.join(uploadsDir, getSafeFileName(post.video_url));
  const rawThumbnailFilePath = post.thumbnail_url
    ? path.join(uploadsDir, getSafeFileName(post.thumbnail_url))
    : null;

  const publicBaseUrl = (
    process.env.BACKEND_URL ||
    process.env.PUBLIC_BACKEND_URL ||
    ""
  ).replace(/\/$/, "");

  // Resolve public cover URL for Instagram and Facebook thumbnails
  let coverUrl = "";
  if (post.thumbnail_url) {
    if (post.thumbnail_url.startsWith("https://")) {
      coverUrl = post.thumbnail_url;
    } else if (publicBaseUrl.startsWith("https://")) {
      coverUrl = `${publicBaseUrl}${post.thumbnail_url.startsWith("/") ? "" : "/"}${post.thumbnail_url}`;
    }
  }

  const results = {};
  const errors = {};

  // 1. Upload to YouTube (skip custom thumbnail if video is a Short)
  if (platformsToPublish.includes("YouTube")) {
    try {
      const ytAccount = accounts?.find((a) => a.platform === "youtube");
      if (!ytAccount) {
        throw new Error("YouTube is not connected. Please connect YouTube first.");
      }

      const refreshToken = decryptToken(ytAccount.refresh_token_encrypted);
      const freshAccessToken = await refreshGoogleAccessToken(refreshToken);
      const ytThumbnailFilePath = shortVideo ? null : rawThumbnailFilePath;

      results.youtube = await uploadVideoToYouTube({
        accessToken: freshAccessToken,
        videoFilePath,
        thumbnailFilePath: ytThumbnailFilePath,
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

  // 2. Upload to Instagram (always apply thumbnail/coverUrl when provided, including Shorts/Reels)
  if (platformsToPublish.includes("Instagram")) {
    try {
      const igAccount = accounts?.find((a) => a.platform === "instagram");
      if (!igAccount) {
        throw new Error("Instagram is not connected. Please connect Instagram first.");
      }

      const igAccessToken = decryptToken(igAccount.access_token_encrypted);

      results.instagram = await uploadVideoToInstagram({
        accessToken: igAccessToken,
        igAccountId: igAccount.account_id,
        videoFilePath,
        coverUrl,
        thumbnailFilePath: rawThumbnailFilePath,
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

  // 3. Upload to Facebook Page (always apply thumbnail/coverUrl when provided, including Shorts/Reels)
  if (platformsToPublish.includes("Facebook")) {
    try {
      const fbAccount = accounts?.find((a) => a.platform === "facebook");
      if (!fbAccount) {
        throw new Error("Facebook is not connected. Please connect a Facebook Page first.");
      }

      const fbPageToken = decryptToken(fbAccount.access_token_encrypted);

      results.facebook = await uploadVideoToFacebook({
        pageAccessToken: fbPageToken,
        pageId: fbAccount.account_id,
        videoFilePath,
        thumbnailFilePath: rawThumbnailFilePath,
        coverUrl,
        title: post.title,
        description: post.description,
        hashtags: post.hashtags || []
      });
      console.log("Facebook upload succeeded:", results.facebook);
    } catch (fbErr) {
      console.error("Facebook publish error:", fbErr.message);
      errors.facebook = fbErr.message;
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

// Upload a local video or thumbnail file to Supabase Storage and return public HTTPS URL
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

// Delete a file from Supabase Storage after publishing or post deletion
async function deleteFromSupabaseStorage(publicUrl) {
  if (!publicUrl || !publicUrl.includes("/scheduled-videos/")) return;
  const storagePath = publicUrl.split("/scheduled-videos/")[1];
  if (!storagePath) return;

  await supabaseAdmin.storage.from("scheduled-videos").remove([storagePath]);
}

// Direct publish endpoint for a saved post
app.post("/api/posts/:id/publish", verifySupabaseUser, async (req, res) => {
  let tempVideoPath = null;
  let tempThumbPath = null;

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

    tempVideoPath = await downloadRemoteFileToUploads(post.video_url, true);
    tempThumbPath = await downloadRemoteFileToUploads(post.thumbnail_url, false);

    const output = await publishPostToPlatforms(
      post,
      req.user.id,
      req.body.platforms || null
    );

    if (post.video_url?.startsWith("https://")) {
      await deleteFromSupabaseStorage(post.video_url);
      await deleteFromSupabaseStorage(post.thumbnail_url);
    }

    res.json({ success: true, ...output });
  } catch (error) {
    console.error("Publish error:", error);
    res.status(400).json({
      success: false,
      message: error.message || "Failed to upload video."
    });
  } finally {
    safeUnlink(tempVideoPath);
    safeUnlink(tempThumbPath);
  }
});

// ==========================================
// BACKGROUND SCHEDULER (CHECKS EVERY 60 SECONDS)
// ==========================================

// Guard flag preventing overlapping cron ticks in-process
let schedulerRunning = false;

// Claim and publish due scheduled posts from Supabase
async function processScheduledPosts() {
  if (schedulerRunning) return;
  schedulerRunning = true;

  try {
    const nowIso = new Date().toISOString();

    const { data: duePosts, error } = await supabaseAdmin
      .from("posts")
      .select("*")
      .eq("status", "Scheduled")
      .lte("scheduled_at", nowIso)
      .order("scheduled_at", { ascending: true });

    if (error || !duePosts?.length) return;

    for (const post of duePosts) {
      // Atomically transition post to "Publishing" so concurrent workers skip it
      const { data: claimedPost, error: claimError } = await supabaseAdmin
        .from("posts")
        .update({ status: "Publishing" })
        .eq("id", post.id)
        .eq("status", "Scheduled")
        .select()
        .maybeSingle();

      if (claimError) {
        console.error(`Failed to claim scheduled post ${post.id}:`, claimError.message);
        continue;
      }

      if (!claimedPost) {
        continue;
      }

      let tempVideoPath = null;
      let tempThumbPath = null;

      try {
        const platforms = Array.isArray(post.platforms)
          ? post.platforms
          : JSON.parse(post.platforms || "[]");

        tempVideoPath = await downloadRemoteFileToUploads(post.video_url, true);
        tempThumbPath = await downloadRemoteFileToUploads(post.thumbnail_url, false);

        console.log(`Auto-publishing scheduled post: ${post.title} (${post.id}) ->`, platforms);
        const publishOutput = await publishPostToPlatforms(post, post.user_id, platforms);
        console.log(`Scheduled publish result (${post.id}):`, publishOutput.message, publishOutput.errors);

        await deleteFromSupabaseStorage(post.video_url);
        await deleteFromSupabaseStorage(post.thumbnail_url);
      } catch (err) {
        console.error(`Scheduled publish failed for ${post.id}:`, err.message);
        await supabaseAdmin
          .from("posts")
          .update({ status: "Failed" })
          .eq("id", post.id);
      } finally {
        safeUnlink(tempVideoPath);
        safeUnlink(tempThumbPath);
      }
    }
  } catch (err) {
    console.error("Scheduler check error:", err.message);
  } finally {
    schedulerRunning = false;
  }
}

// Poll every 60 seconds for scheduled posts
setInterval(processScheduledPosts, 60 * 1000);

// ==========================================
// GLOBAL ERROR HANDLER
// ==========================================

// Handle Multer upload errors and general Express errors cleanly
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

// Start HTTP listener and run an immediate scheduled-post check on boot
app.listen(PORT, () => {
  console.log("--------------------------------");
  console.log("ClipStoreel Backend Started");
  console.log(`http://localhost:${PORT}`);
  console.log("--------------------------------");
  processScheduledPosts();
});