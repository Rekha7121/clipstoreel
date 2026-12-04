import type { ContentPost } from "../types/content";
import { supabase } from "../lib/supabase";

// Base API path (proxied to the Express backend in dev / served under /api in prod)
const rawBase = (import.meta.env.VITE_API_URL || "").trim().replace(/\/$/, "");
const API_URL = rawBase
  ? rawBase.endsWith("/api")
    ? rawBase
    : `${rawBase}/api`
  : "/api";

// ==========================================
// RESPONSE TYPES
// ==========================================

export interface PublishResponse {
  success: boolean;
  message: string;
  results?: {
    youtube?: { videoId: string; url: string };
    instagram?: { mediaId: string };
    facebook?: { id: string; type: "reel" | "video"; url: string };
  };
}

interface PostsResponse {
  success: boolean;
  posts: ContentPost[];
  message?: string;
}

interface CreateResponse {
  success: boolean;
  post: ContentPost;
  message: string;
}

interface AuthCheckResponse {
  success: boolean;
  message: string;
  userId: string;
}

export interface SocialAccount {
  id: string;
  platform: string;
  account_id: string | null;
  account_name: string | null;
  account_email: string | null;
  connected: boolean;
  created_at: string;
  updated_at: string;
}

interface SocialAccountsResponse {
  success: boolean;
  accounts: SocialAccount[];
}

interface SocialConnectResponse {
  success: boolean;
  authUrl?: string;
  message?: string;
}

// ==========================================
// SHARED HELPERS
// ==========================================

// Extract a readable error message from a failed backend response
async function getErrorMessage(response: Response) {
  try {
    const data = await response.json();
    return data.message || "Something went wrong.";
  } catch {
    return "Unable to communicate with the server.";
  }
}

// Retrieve the active Supabase JWT (refreshing if needed) and return Bearer auth headers
async function getAuthHeaders(): Promise<Record<string, string>> {
  let { data, error } = await supabase.auth.getSession();

  if (error) {
    throw new Error(error.message);
  }

  if (!data.session) {
    const refreshed = await supabase.auth.refreshSession();

    if (refreshed.error || !refreshed.data.session) {
      throw new Error(
        "Your workspace session is unavailable. Please refresh the dashboard."
      );
    }

    data = { session: refreshed.data.session };
  }

  return {
    Authorization: `Bearer ${data.session.access_token}`
  };
}

// ==========================================
// AUTH & POSTS API
// ==========================================

// Verify the current Supabase user session against the backend
export async function checkBackendAuth(): Promise<AuthCheckResponse> {
  const headers = await getAuthHeaders();

  const response = await fetch(`${API_URL}/auth-check`, {
    headers
  });

  if (!response.ok) {
    throw new Error(await getErrorMessage(response));
  }

  return response.json();
}

// Fetch all video posts belonging to the logged-in user
export async function getPosts(): Promise<ContentPost[]> {
  const headers = await getAuthHeaders();

  const response = await fetch(`${API_URL}/posts`, {
    headers
  });

  if (!response.ok) {
    throw new Error(await getErrorMessage(response));
  }

  const data: PostsResponse = await response.json();
  return data.posts;
}

// Create a new post with video/thumbnail FormData
export async function createPost(formData: FormData): Promise<ContentPost> {
  const headers = await getAuthHeaders();

  const response = await fetch(`${API_URL}/posts`, {
    method: "POST",
    headers,
    body: formData
  });

  if (!response.ok) {
    throw new Error(await getErrorMessage(response));
  }

  const data: CreateResponse = await response.json();
  return data.post;
}

// Delete a saved post by ID
export async function deletePost(id: string): Promise<void> {
  const headers = await getAuthHeaders();

  const response = await fetch(`${API_URL}/posts/${encodeURIComponent(id)}`, {
    method: "DELETE",
    headers
  });

  if (!response.ok) {
    throw new Error(await getErrorMessage(response));
  }
}

// Publish a saved post to the selected platforms (YouTube, Instagram, and/or Facebook)
export async function publishPost(
  postId: string,
  platforms: string[]
): Promise<PublishResponse> {
  const headers = await getAuthHeaders();

  const response = await fetch(
    `${API_URL}/posts/${encodeURIComponent(postId)}/publish`,
    {
      method: "POST",
      headers: {
        ...headers,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ platforms })
    }
  );

  const data = await response.json();

  if (!response.ok || !data.success) {
    throw new Error(data.message || "Unable to publish video.");
  }

  return data;
}

// ==========================================
// SOCIAL ACCOUNTS API (YOUTUBE, INSTAGRAM & FACEBOOK)
// ==========================================

// Fetch the logged-in user's connected social accounts
export async function getSocialAccounts(): Promise<SocialAccount[]> {
  const headers = await getAuthHeaders();

  const response = await fetch(`${API_URL}/social/accounts`, {
    method: "GET",
    headers
  });

  const data: SocialAccountsResponse = await response.json();

  if (!response.ok || !data.success) {
    throw new Error("Unable to load connected social accounts.");
  }

  return data.accounts || [];
}

// Start YouTube OAuth flow ("quick" = standard Google login, "credentials" = force account/password prompt)
export async function connectYouTube(
  mode: "quick" | "credentials" = "quick",
  email = ""
) {
  const headers = await getAuthHeaders();

  const response = await fetch(`${API_URL}/social/youtube/connect`, {
    method: "POST",
    headers: {
      ...headers,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({ mode, email })
  });

  const data: SocialConnectResponse = await response.json();
  if (!response.ok || !data.authUrl) {
    throw new Error(data.message || "Unable to start YouTube connection.");
  }

  window.location.href = data.authUrl;
}

// Disconnect the user's YouTube account from ClipStoreel
export async function disconnectYouTube() {
  const response = await fetch(`${API_URL}/social/youtube/disconnect`, {
    method: "DELETE",
    headers: await getAuthHeaders()
  });

  const data = await response.json();

  if (!response.ok) {
    throw new Error(data.message || "Unable to disconnect YouTube.");
  }

  return data;
}

// Start Instagram Unified Login OAuth flow ("quick" = standard login, "credentials" = force re-authentication)
export async function connectInstagram(
  mode: "quick" | "credentials" = "quick"
) {
  const headers = await getAuthHeaders();

  const response = await fetch(`${API_URL}/social/instagram/connect`, {
    method: "POST",
    headers: {
      ...headers,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({ mode })
  });

  const data: SocialConnectResponse = await response.json();

  if (!response.ok || !data.authUrl) {
    throw new Error(data.message || "Unable to start Instagram connection.");
  }

  window.location.href = data.authUrl;
}

// Disconnect the user's Instagram account from ClipStoreel
export async function disconnectInstagram() {
  const response = await fetch(`${API_URL}/social/instagram/disconnect`, {
    method: "DELETE",
    headers: await getAuthHeaders()
  });

  const data = await response.json();

  if (!response.ok) {
    throw new Error(data.message || "Unable to disconnect Instagram.");
  }

  return data;
}

// Start Facebook Page OAuth flow ("quick" = standard login, "credentials" = force re-authentication)
export async function connectFacebook(
  mode: "quick" | "credentials" = "quick"
) {
  const headers = await getAuthHeaders();

  const response = await fetch(`${API_URL}/social/facebook/connect`, {
    method: "POST",
    headers: {
      ...headers,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({ mode })
  });

  const data: SocialConnectResponse = await response.json();

  if (!response.ok || !data.authUrl) {
    throw new Error(data.message || "Unable to start Facebook connection.");
  }

  window.location.href = data.authUrl;
}

// Disconnect the user's Facebook Page from ClipStoreel
export async function disconnectFacebook() {
  const response = await fetch(`${API_URL}/social/facebook/disconnect`, {
    method: "DELETE",
    headers: await getAuthHeaders()
  });

  const data = await response.json();

  if (!response.ok) {
    throw new Error(data.message || "Unable to disconnect Facebook.");
  }

  return data;
}