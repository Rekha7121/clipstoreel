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
  getGoogleUser,
  getYouTubeChannel
} from "./services/youtubeService.js";

import {
  createInstagramAuthUrl,
  exchangeInstagramCode,
  getInstagramBusinessAccount
} from "./services/instagramService.js";

const app = express();
const PORT = 4000;

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const uploadsDir = path.join(__dirname, "uploads");
const dataDir = path.join(__dirname, "data");
const databaseFile = path.join(dataDir, "posts.json");

fs.mkdirSync(uploadsDir, { recursive: true });
fs.mkdirSync(dataDir, { recursive: true });

if (!fs.existsSync(databaseFile)) {
  fs.writeFileSync(databaseFile, "[]", "utf8");
}

app.use(cors());
app.use(express.json());

app.use("/uploads", express.static(uploadsDir));

function readPosts() {
  try {
    return JSON.parse(fs.readFileSync(databaseFile, "utf8"));
  } catch {
    return [];
  }
}

function savePosts(posts) {
  fs.writeFileSync(
    databaseFile,
    JSON.stringify(posts, null, 2),
    "utf8"
  );
}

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
    fileSize: 500 * 1024 * 1024
  },

  fileFilter: (req, file, cb) => {
    if (file.fieldname === "video") {
      if (!file.mimetype.startsWith("video/")) {
        return cb(new Error("Please upload a valid video file."));
      }
    }

    if (file.fieldname === "thumbnail") {
      if (!file.mimetype.startsWith("image/")) {
        return cb(new Error("Please upload a valid image file."));
      }
    }

    cb(null, true);
  }
});

app.get("/api/health", (req, res) => {
  res.json({
    success: true,
    message: "ClipStoreel backend is running",
    port: PORT
  });
});

// Verify the Supabase user from the access token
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

// Protected authentication test endpoint
app.get("/api/auth-check", verifySupabaseUser, (req, res) => {
  res.json({
    success: true,
    message: "Supabase user authentication verified.",
    userId: req.user.id
  });
});

// Test Supabase database connection
app.get("/api/supabase-health", async (req, res) => {
  try {
    const { error } = await supabase
      .from("posts")
      .select("id")
      .limit(1);

    if (error) {
      console.error("Supabase error:", error.message);

      return res.status(500).json({
        success: false,
        message: "Supabase database connection failed",
        error: error.message,
      });
    }

    return res.json({
      success: true,
      message: "ClipStoreel is connected to Supabase!",
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Unexpected Supabase connection error",
    });
  }
});
app.get("/api/posts", (req, res) => {
  const posts = readPosts();

  res.json({
    success: true,
    posts
  });
});

app.post(
  "/api/posts",
  upload.fields([
    { name: "video", maxCount: 1 },
    { name: "thumbnail", maxCount: 1 }
  ]),
  (req, res) => {
    try {
      const {
        title,
        description,
        hashtags,
        platforms,
        scheduledAt,
        status
      } = req.body;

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

      const allowedPlatforms = [
        "YouTube",
        "Instagram",
        "Facebook",
        "LinkedIn"
      ];

      if (
        !Array.isArray(parsedPlatforms) ||
        parsedPlatforms.length === 0 ||
        parsedPlatforms.some(
          platform => !allowedPlatforms.includes(platform)
        )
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

      const post = {
        id: crypto.randomUUID(),
        title: title.trim(),
        description: description || "",
        hashtags: hashtags || "",
        platforms: parsedPlatforms,
        videoName: video.originalname,
        videoUrl: `/uploads/${video.filename}`,
        thumbnailName: thumbnail?.originalname || "",
        thumbnailUrl: thumbnail
          ? `/uploads/${thumbnail.filename}`
          : "",
        scheduledAt: postStatus === "Scheduled" ? scheduledAt : null,
        status: postStatus,
        createdAt: new Date().toISOString()
      };

      const posts = readPosts();
      posts.unshift(post);
      savePosts(posts);

      res.status(201).json({
        success: true,
        message: "Post saved successfully.",
        post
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

app.delete("/api/posts/:id", (req, res) => {
  const posts = readPosts();
  const post = posts.find(item => item.id === req.params.id);

  if (!post) {
    return res.status(404).json({
      success: false,
      message: "Post not found."
    });
  }

  for (const url of [post.videoUrl, post.thumbnailUrl]) {
    if (url) {
      const filename = path.basename(url);
      const filePath = path.join(uploadsDir, filename);

      if (fs.existsSync(filePath)) {
        fs.unlinkSync(filePath);
      }
    }
  }

  const updatedPosts = posts.filter(
    item => item.id !== req.params.id
  );

  savePosts(updatedPosts);

  res.json({
    success: true,
    message: "Post deleted successfully."
  });
});

app.use((error, req, res, next) => {
  console.error("Backend error:", error.message);

  if (error instanceof multer.MulterError) {
    return res.status(400).json({
      success: false,
      message: error.code === "LIMIT_FILE_SIZE"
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
// INSTAGRAM CONNECTION ROUTES
// ==========================================

// Start Instagram OAuth
app.post(
  "/api/social/instagram/connect",
  verifySupabaseUser,
  async (req, res) => {
    try {
      const userId = req.user.id;
      const state = generateOAuthState();
      const stateHash = hashOAuthState(state);

      const { error } = await supabaseAdmin
        .from("social_oauth_states")
        .insert({
          state_hash: stateHash,
          user_id: userId,
          expires_at: new Date(Date.now() + 10 * 60 * 1000).toISOString()
        });

      if (error) throw error;

      const authUrl = createInstagramAuthUrl(state);

      res.json({
        success: true,
        authUrl
      });
    } catch (error) {
      console.error("Instagram connect error:", error);
      res.status(500).json({
        success: false,
        message: error.message || "Unable to start Instagram connection."
      });
    }
  }
);


// Instagram OAuth callback
app.get("/api/social/instagram/callback", async (req, res) => {
  const frontendUrl =
    process.env.FRONTEND_URL || "http://localhost:5173";

  try {
    const { code, state, error: oauthError } = req.query;

    if (oauthError) {
      throw new Error("Instagram authorization was cancelled or denied.");
    }

    if (!code || !state) {
      throw new Error("Missing Instagram authorization code or state.");
    }

    const stateHash = hashOAuthState(state);

    // Find the matching, unexpired OAuth state
    const { data: savedState, error: stateError } = await supabaseAdmin
      .from("social_oauth_states")
      .select("user_id")
      .eq("state_hash", stateHash)
      .gt("expires_at", new Date().toISOString())
      .maybeSingle();

    if (stateError) throw stateError;

    if (!savedState) {
      throw new Error("Invalid or expired Instagram connection request.");
    }

    // Delete the state so it cannot be reused
    const { error: deleteStateError } = await supabaseAdmin
      .from("social_oauth_states")
      .delete()
      .eq("state_hash", stateHash);

    if (deleteStateError) throw deleteStateError;

    // Exchange authorization code for access token
    const tokenData = await exchangeInstagramCode(code);

    // Retrieve the Instagram account assigned to this login
    const instagramAccount = await getInstagramBusinessAccount(
      tokenData.access_token
    );

    // Encrypt token before saving
    const encryptedToken = encryptToken(tokenData.access_token);

    const expiresAt = tokenData.expires_in
      ? new Date(Date.now() + tokenData.expires_in * 1000).toISOString()
      : null;

    // Save or update the user's Instagram connection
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
        {
          onConflict: "user_id,platform"
        }
      );

    if (saveError) throw saveError;

    return res.redirect(
      `${frontendUrl}/?social_connection=instagram_success`
    );

  } catch (error) {
    console.error("Instagram callback error:", error);

    return res.redirect(
      `${frontendUrl}/?social_connection=instagram_error`
    );
  }
});


// Disconnect Instagram
app.delete(
  "/api/social/instagram/disconnect",
  verifySupabaseUser,
  async (req, res) => {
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
  }
);
app.listen(PORT, () => {
  console.log("--------------------------------");
  console.log("ClipStoreel Backend Started");
  console.log(`http://localhost:${PORT}`);
  console.log("--------------------------------");
});

// ------------------------------------------
// YOUTUBE OAUTH CONNECTION
// ------------------------------------------

// Start YouTube connection
app.post("/api/social/youtube/connect", verifySupabaseUser, async (req, res) => {
  try {
    const state = generateOAuthState();
    const stateHash = hashOAuthState(state);

    const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();

    const { error } = await supabaseAdmin
      .from("social_oauth_states")
      .insert({
        state_hash: stateHash,
        user_id: req.user.id,
        expires_at: expiresAt
      });

    if (error) throw error;

    const authUrl = createYouTubeAuthUrl(state);

    res.json({
      success: true,
      authUrl
    });
  } catch (error) {
    console.error("YouTube connection start error:", error);
    res.status(500).json({
      success: false,
      message: "Unable to start YouTube connection."
    });
  }
});


// Google redirects here after the user approves access
app.get("/api/social/youtube/callback", async (req, res) => {
  const frontendUrl = process.env.FRONTEND_URL || "http://localhost:5173";

  try {
    const { code, state, error: googleError } = req.query;

    if (googleError) {
      return res.redirect(
        `${frontendUrl}/?social_connection=youtube_error`
      );
    }

    if (!code || !state) {
      return res.redirect(
        `${frontendUrl}/?social_connection=youtube_error`
      );
    }

    const stateHash = hashOAuthState(String(state));

    // Validate and consume the one-time OAuth state
    const { data: stateRecord, error: stateError } = await supabaseAdmin
      .from("social_oauth_states")
      .delete()
      .eq("state_hash", stateHash)
      .gt("expires_at", new Date().toISOString())
      .select("user_id")
      .maybeSingle();

    if (stateError || !stateRecord) {
      return res.redirect(
        `${frontendUrl}/?social_connection=youtube_error`
      );
    }

    // Exchange authorization code for Google tokens
    const tokens = await exchangeGoogleCode(String(code));

    const googleUser = await getGoogleUser(tokens.access_token);
    const channel = await getYouTubeChannel(tokens.access_token);

    // Preserve an existing refresh token if Google does not return a new one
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
      throw new Error("Google did not provide a refresh token. Please reconnect YouTube.");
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
        {
          onConflict: "user_id,platform"
        }
      );

    if (saveError) throw saveError;

    return res.redirect(
      `${frontendUrl}/?social_connection=youtube_success`
    );
  } catch (error) {
    console.error("YouTube OAuth callback error:", error);

    return res.redirect(
      `${frontendUrl}/?social_connection=youtube_error`
    );
  }
});


// Get connected social accounts for the logged-in user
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


// Disconnect YouTube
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
