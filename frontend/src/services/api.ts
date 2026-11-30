
import type { ContentPost } from "../types/content";
import { supabase } from "../lib/supabase";

const API_URL = "/api";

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

async function getErrorMessage(response: Response) {
  try {
    const data = await response.json();
    return data.message || "Something went wrong.";
  } catch {
    return "Unable to communicate with the server.";
  }
}

async function getAuthHeaders(): Promise<HeadersInit> {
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

// Temporary test: verify the current anonymous user with the backend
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

export async function createPost(
  formData: FormData
): Promise<ContentPost> {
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

export async function deletePost(id: string): Promise<void> {
  const headers = await getAuthHeaders();

  const response = await fetch(
    `${API_URL}/posts/${encodeURIComponent(id)}`,
    {
      method: "DELETE",
      headers
    }
  );

  if (!response.ok) {
    throw new Error(await getErrorMessage(response));
  }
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

interface YouTubeConnectResponse {
  success: boolean;
  authUrl: string;
}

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

export async function connectYouTube(): Promise<void> {
  const headers = await getAuthHeaders();

  const response = await fetch(`${API_URL}/social/youtube/connect`, {
    method: "POST",
    headers
  });

  const data: YouTubeConnectResponse = await response.json();

  if (!response.ok || !data.success || !data.authUrl) {
    throw new Error("Unable to start YouTube connection.");
  }

  window.location.assign(data.authUrl);
}

export async function disconnectYouTube(): Promise<void> {
  const headers = await getAuthHeaders();

  const response = await fetch(`${API_URL}/social/youtube/disconnect`, {
    method: "DELETE",
    headers
  });

  const data = await response.json();

  if (!response.ok || !data.success) {
    throw new Error(data.message || "Unable to disconnect YouTube.");
  }
}
export async function connectInstagram() {
  const response = await fetch(`${API_URL}/social/instagram/connect`, {
    method: "POST",
    headers: await getAuthHeaders()
  });

  const data = await response.json();

  if (!response.ok) {
    throw new Error(data.message || "Unable to connect Instagram");
  }

  window.location.assign(data.authUrl);
}

export async function disconnectInstagram() {
  const response = await fetch(`${API_URL}/social/instagram/disconnect`, {
    method: "DELETE",
    headers: await getAuthHeaders()
  });

  const data = await response.json();

  if (!response.ok) {
    throw new Error(data.message || "Unable to disconnect Instagram");
  }

  return data;
}