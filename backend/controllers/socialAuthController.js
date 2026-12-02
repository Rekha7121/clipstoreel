
const crypto = require('crypto');
const supabase = require('../config/supabaseClient');
const {
  encryptToken,
  decryptToken
} = require('../utils/tokenCrypto');

// --------------------------------------------------
// 1. OAUTH STATE: SIGNING AND VERIFICATION
// --------------------------------------------------

function createSignedState(userId, platform) {
  const payload = JSON.stringify({
    userId,
    platform,
    nonce: crypto.randomBytes(16).toString('hex'),
    exp: Date.now() + 10 * 60 * 1000
  });

  const encoded = Buffer.from(payload).toString('base64url');

  const sig = crypto
    .createHmac('sha256', process.env.TOKEN_ENCRYPTION_KEY)
    .update(encoded)
    .digest('hex');

  return `${encoded}.${sig}`;
}

function verifySignedState(stateParam) {
  const [encoded, sig] = (stateParam || '').split('.');

  if (!encoded || !sig) {
    throw new Error('Malformed OAuth state');
  }

  const expectedSig = crypto
    .createHmac('sha256', process.env.TOKEN_ENCRYPTION_KEY)
    .update(encoded)
    .digest('hex');

  const receivedBuffer = Buffer.from(sig);
  const expectedBuffer = Buffer.from(expectedSig);

  if (
    receivedBuffer.length !== expectedBuffer.length ||
    !crypto.timingSafeEqual(receivedBuffer, expectedBuffer)
  ) {
    throw new Error('Invalid OAuth state signature');
  }

  const data = JSON.parse(
    Buffer.from(encoded, 'base64url').toString('utf8')
  );

  if (!data.userId || !data.platform || !data.exp) {
    throw new Error('Invalid OAuth state data');
  }

  if (Date.now() > data.exp) {
    throw new Error('OAuth state expired');
  }

  return data;
}

// --------------------------------------------------
// 2. HELPER: FRONTEND REDIRECT
// --------------------------------------------------

function redirectWithError(res, message) {
  return res.redirect(
    `${process.env.FRONTEND_URL}/settings/accounts?error=${encodeURIComponent(message)}`
  );
}

// --------------------------------------------------
// 3. INITIATE OAUTH
// --------------------------------------------------

exports.initiateOAuth = (req, res) => {
  try {
    const { platform } = req.params;
    const userId = req.user.id;

    const state = createSignedState(userId, platform);

    // YOUTUBE LOGIN
    if (platform === 'youtube') {
      const redirectUri =
        `${process.env.BACKEND_URL}/api/social/callback/youtube`;

      const params = new URLSearchParams({
        client_id: process.env.YOUTUBE_CLIENT_ID,
        redirect_uri: redirectUri,
        response_type: 'code',
        scope: [
          'https://www.googleapis.com/auth/youtube.readonly',
          'https://www.googleapis.com/auth/youtube.upload'
        ].join(' '),
        access_type: 'offline',
        prompt: 'consent',
        state
      });

      return res.json({
        url: `https://accounts.google.com/o/oauth2/v2/auth?${params}`
      });
    }

    // INSTAGRAM UNIFIED LOGIN
    if (platform === 'instagram') {
      const appId = process.env.INSTAGRAM_APP_ID;
      const configId = process.env.INSTAGRAM_CONFIG_ID;
      const redirectUri = process.env.INSTAGRAM_REDIRECT_URI;

      if (!appId || !configId || !redirectUri ||
          !process.env.INSTAGRAM_APP_SECRET) {
        throw new Error('Instagram OAuth environment variables are missing');
      }

      const params = new URLSearchParams({
        client_id: appId,
        config_id: configId,
        redirect_uri: redirectUri,
        response_type: 'code',
        override_default_response_type: 'true',
        state
      });

      const loginUrl =
        `https://www.facebook.com/dialog/oauth?${params.toString()}`;

      return res.json({ url: loginUrl });
    }

    return res.status(400).json({
      error: 'Unsupported platform'
    });

  } catch (err) {
    console.error('OAuth initiation error:', err);

    return res.status(500).json({
      error: err.message
    });
  }
};

// --------------------------------------------------
// 4. HANDLE OAUTH CALLBACK
// --------------------------------------------------

exports.handleOAuthCallback = async (req, res) => {
  const { platform } = req.params;
  const { code, state, error } = req.query;

  try {
    // Verify signed state before processing callback
    const stateData = verifySignedState(state);

    if (stateData.platform !== platform) {
      throw new Error('OAuth platform mismatch');
    }

    const userId = stateData.userId;

    if (error) {
      throw new Error(String(error));
    }

    if (!code) {
      throw new Error('Authorization code is missing');
    }

    let accountRecord;

    // ==============================================
    // YOUTUBE TOKEN EXCHANGE
    // ==============================================

    if (platform === 'youtube') {
      const redirectUri =
        `${process.env.BACKEND_URL}/api/social/callback/youtube`;

      const tokenRes = await fetch(
        'https://oauth2.googleapis.com/token',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/x-www-form-urlencoded'
          },
          body: new URLSearchParams({
            code,
            client_id: process.env.YOUTUBE_CLIENT_ID,
            client_secret: process.env.YOUTUBE_CLIENT_SECRET,
            redirect_uri: redirectUri,
            grant_type: 'authorization_code'
          })
        }
      );

      const tokens = await tokenRes.json();

      if (!tokenRes.ok || !tokens.access_token) {
        throw new Error(
          tokens.error_description ||
          'YouTube token exchange failed'
        );
      }

      // Fetch YouTube channel details
      const channelRes = await fetch(
        'https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true',
        {
          headers: {
            Authorization: `Bearer ${tokens.access_token}`
          }
        }
      );

      const channelData = await channelRes.json();

      if (!channelRes.ok) {
        throw new Error(
          channelData.error?.message ||
          'Unable to retrieve YouTube channel'
        );
      }

      const channel = channelData.items?.[0];

      if (!channel) {
        throw new Error(
          'No YouTube channel found on this Google account'
        );
      }

      accountRecord = {
        user_id: userId,
        platform: 'youtube',
        platform_account_id: channel.id,
        account_name: channel.snippet.title,
        account_handle:
          channel.snippet.customUrl || channel.snippet.title,
        avatar_url:
          channel.snippet.thumbnails?.default?.url || null,

        access_token_encrypted: encryptToken(tokens.access_token),

        refresh_token_encrypted: tokens.refresh_token
          ? encryptToken(tokens.refresh_token)
          : undefined,

        token_expires_at: tokens.expires_in
          ? new Date(
              Date.now() + tokens.expires_in * 1000
            ).toISOString()
          : null,

        status: 'connected',
        updated_at: new Date().toISOString()
      };
    }

    // ==============================================
    // INSTAGRAM UNIFIED LOGIN TOKEN EXCHANGE
    // ==============================================

    else if (platform === 'instagram') {
      const graphVersion =
        process.env.META_GRAPH_VERSION || 'v27.0';

      const redirectUri =
        process.env.INSTAGRAM_REDIRECT_URI;

      // STEP A: Exchange authorization code for token

      const tokenParams = new URLSearchParams({
        client_id: process.env.INSTAGRAM_APP_ID,
        client_secret: process.env.INSTAGRAM_APP_SECRET,
        redirect_uri: redirectUri,
        code: code
      });

      const tokenRes = await fetch(
        `https://graph.facebook.com/${graphVersion}/oauth/access_token?${tokenParams}`
      );

      const tokens = await tokenRes.json();

      if (!tokenRes.ok || !tokens.access_token) {
        console.error(
          'Instagram token exchange failed:',
          tokens
        );

        throw new Error(
          tokens.error?.message ||
          'Instagram token exchange failed'
        );
      }

      const accessToken = tokens.access_token;

      // STEP B: Fetch assigned Instagram accounts

      const accountParams = new URLSearchParams({
        fields: 'id,username',
        access_token: accessToken
      });

      const accountRes = await fetch(
        `https://graph.facebook.com/${graphVersion}/me/assigned_instagram_accounts?${accountParams}`
      );

      const accountData = await accountRes.json();

      if (!accountRes.ok) {
        console.error(
          'Instagram account lookup failed:',
          accountData
        );

        throw new Error(
          accountData.error?.message ||
          'Unable to retrieve Instagram accounts'
        );
      }

      const instagramAccount = accountData.data?.[0];

      if (!instagramAccount) {
        throw new Error(
          'No Instagram account was assigned to this login. Check your Meta configuration and Instagram account permissions.'
        );
      }

      // STEP C: Prepare Supabase account record

      accountRecord = {
        user_id: userId,
        platform: 'instagram',
        platform_account_id: instagramAccount.id,

        account_name:
          instagramAccount.username || 'Instagram account',

        account_handle: instagramAccount.username
          ? `@${instagramAccount.username}`
          : null,

        avatar_url: null,

        access_token_encrypted: encryptToken(accessToken),

        refresh_token_encrypted: null,

        token_expires_at:
          typeof tokens.expires_in === 'number'
            ? new Date(
                Date.now() + tokens.expires_in * 1000
              ).toISOString()
            : null,

        status: 'connected',
        updated_at: new Date().toISOString()
      };
    }

    else {
      throw new Error('Unsupported platform');
    }

    // ==============================================
    // 5. SAVE ACCOUNT IN SUPABASE
    // ==============================================

    const { error: dbError } = await supabase
      .from('connected_accounts')
      .upsert(accountRecord, {
        onConflict: 'user_id,platform'
      });

    if (dbError) {
      console.error('Supabase account save error:', dbError);
      throw new Error(dbError.message);
    }

    // ==============================================
    // 6. REDIRECT AFTER SUCCESS
    // ==============================================

    return res.redirect(
      `${process.env.FRONTEND_URL}/settings/accounts?connected=${platform}`
    );

  } catch (err) {
    console.error('OAuth callback error:', err);

    return redirectWithError(res, err.message);
  }
};

// --------------------------------------------------
// 7. GET CONNECTED ACCOUNTS
// --------------------------------------------------

exports.getConnectedAccounts = async (req, res) => {
  try {
    const { data, error } = await supabase
      .from('connected_accounts')
      .select(
        'id, platform, platform_account_id, account_name, account_handle, avatar_url, token_expires_at, status, updated_at'
      )
      .eq('user_id', req.user.id);

    if (error) {
      throw error;
    }

    return res.json({
      accounts: data
    });

  } catch (err) {
    console.error('Get connected accounts error:', err);

    return res.status(500).json({
      error: err.message
    });
  }
};

// --------------------------------------------------
// 8. DISCONNECT SOCIAL ACCOUNT
// --------------------------------------------------

exports.disconnectAccount = async (req, res) => {
  try {
    const { platform } = req.params;
    const userId = req.user.id;

    const { data: account, error: fetchError } = await supabase
      .from('connected_accounts')
      .select('access_token_encrypted')
      .eq('user_id', userId)
      .eq('platform', platform)
      .single();

    if (fetchError && fetchError.code !== 'PGRST116') {
      throw fetchError;
    }

    // Revoke YouTube token
    if (
      account?.access_token_encrypted &&
      platform === 'youtube'
    ) {
      const token = decryptToken(
        account.access_token_encrypted
      );

      await fetch(
        `https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(token)}`,
        { method: 'POST' }
      ).catch(err => {
        console.error('YouTube token revoke error:', err);
      });
    }

    // Remove account from Supabase
    const { error: deleteError } = await supabase
      .from('connected_accounts')
      .delete()
      .eq('user_id', userId)
      .eq('platform', platform);

    if (deleteError) {
      throw deleteError;
    }

    return res.json({
      success: true,
      disconnected: platform
    });

  } catch (err) {
    console.error('Disconnect account error:', err);

    return res.status(500).json({
      error: err.message
    });
  }
};
