
import "dotenv/config";

const GRAPH_VERSION = process.env.META_GRAPH_VERSION || "v25.0";
const GRAPH_URL = `https://graph.facebook.com/${GRAPH_VERSION}`;

function requiredEnv(name) {
  const value = process.env[name];
  if (!value) throw new Error(`Missing ${name} in backend .env`);
  return value;
}

export function createInstagramAuthUrl(state) {
  const params = new URLSearchParams({
    client_id: requiredEnv("META_APP_ID"),
    config_id: requiredEnv("META_CONFIG_ID"),
    redirect_uri: requiredEnv("META_REDIRECT_URI"),
    response_type: "code",
    override_default_response_type: "true",
    state
  });

  return `https://www.facebook.com/${GRAPH_VERSION}/dialog/oauth?${params}`;
}

export async function exchangeInstagramCode(code) {
  const params = new URLSearchParams({
    client_id: requiredEnv("META_APP_ID"),
    client_secret: requiredEnv("META_APP_SECRET"),
    redirect_uri: requiredEnv("META_REDIRECT_URI"),
    code
  });

  const response = await fetch(
    `${GRAPH_URL}/oauth/access_token?${params}`
  );

  const data = await response.json();

  if (!response.ok || !data.access_token) {
    throw new Error(data.error?.message || "Meta token exchange failed.");
  }

  return data;
}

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
    throw new Error(
      data.error?.message || "Unable to retrieve Instagram accounts."
    );
  }

  const account = data.data?.[0];

  if (!account) {
    throw new Error(
      "No assigned Instagram account found. Check your Meta business assets and login configuration."
    );
  }

  return {
    id: account.id,
    username: account.username || "Instagram account"
  };
}
