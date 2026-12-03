const express = require('express');
const router = express.Router();
const socialAuthController = require('../controllers/socialAuthController');
const supabase = require('../config/supabaseClient');

// Auth middleware verifying the user's Supabase JWT from the frontend
async function requireAuth(req, res, next) {
  const token = req.headers.authorization?.replace('Bearer ', '');
  if (!token) return res.status(401).json({ error: 'Missing authorization token' });

  const { data: { user }, error } = await supabase.auth.getUser(token);
  if (error || !user) return res.status(401).json({ error: 'Invalid session' });

  req.user = user;
  next();
}

router.get('/accounts', requireAuth, socialAuthController.getConnectedAccounts);
router.get('/connect/:platform', requireAuth, socialAuthController.initiateOAuth);
router.delete('/accounts/:platform', requireAuth, socialAuthController.disconnectAccount);

// Callback is triggered by Google/Meta browser redirect, verified via signed `state`
router.get('/callback/:platform', socialAuthController.handleOAuthCallback);

module.exports = router;