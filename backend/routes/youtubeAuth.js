import express from "express";
import crypto from "crypto";
import { google } from "googleapis";

const router = express.Router();

function getOAuthClient() {
  return new google.auth.OAuth2(
    process.env.GOOGLE_CLIENT_ID,
    process.env.GOOGLE_CLIENT_SECRET,
    process.env.GOOGLE_REDIRECT_URI
  );
}

// 1. Redirect logged-in user to Google OAuth consent screen
router.get("/api/auth/youtube", requireAuth, (req, res) => {
  const oauth2Client = getOAuthClient();
  const state = crypto.randomBytes(16).toString("hex");
  req.session.youtubeOauthState = state; // or store in signed cookie

  const url = oauth2Client.generateAuthUrl({
    access_type: "offline",
    prompt: "consent",
    scope: [
      "https://www.googleapis.com/auth/youtube.upload",
      "https://www.googleapis.com/auth/youtube.readonly",
    ],
    state,
  });

  res.redirect(url);
});

// 2. Handle Google OAuth callback & save per-user refresh_token
router.get("/api/auth/youtube/callback", requireAuth, async (req, res) => {
  try {
    const { code, state } = req.query;
    if (!code || state !== req.session.youtubeOauthState) {
      return res.status(400).send("Invalid OAuth state");
    }

    const oauth2Client = getOAuthClient();
    const { tokens } = await oauth2Client.getToken(String(code));
    oauth2Client.setCredentials(tokens);

    // Fetch channel title & ID to display in the "Connected" popup
    const youtube = google.youtube({ version: "v3", auth: oauth2Client });
    const channelRes = await youtube.channels.list({
      part: ["snippet"],
      mine: true,
    });
    const channel = channelRes.data.items?.[0];

    // Upsert into connected_accounts for req.user.id (encrypt tokens before saving)
    await saveUserConnection({
      userId: req.user.id,
      platform: "youtube",
      externalAccountId: channel?.id || null,
      accountName: channel?.snippet?.title || "YouTube Channel",
      accessToken: tokens.access_token,
      refreshToken: tokens.refresh_token, // keep existing refresh_token if Google omits it on re-auth
      expiresAt: tokens.expiry_date || null,
    });

    res.redirect("/dashboard?connected=youtube");
  } catch (err) {
    console.error("YouTube OAuth callback error:", err);
    res.redirect("/dashboard?error=youtube_connect_failed");
  }
});