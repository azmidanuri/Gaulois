// Secure academy-wide Google Drive match-media sync and private image proxy.
// Required secrets: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY,
// GOOGLE_SERVICE_ACCOUNT_JSON, DRIVE_MATCHES_FOLDER_ID (new age-group root),
// DRIVE_U12_MATCHES_FOLDER_ID (legacy U12-only root), MEDIA_PROXY_SIGNING_SECRET.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, GET, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

function b64url(value: string | Uint8Array) {
  const bytes = typeof value === "string" ? new TextEncoder().encode(value) : value;
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
}
function fromB64urlBytes(value: string) {
  const raw = value.replace(/-/g, "+").replace(/_/g, "/");
  return Uint8Array.from(atob(raw + "=".repeat((4 - raw.length % 4) % 4)), c => c.charCodeAt(0));
}
function fromB64url(value: string) {
  return new TextDecoder().decode(fromB64urlBytes(value));
}
async function hmacKey(secret: string, usages: KeyUsage[]) {
  return crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, usages);
}
async function signPayload(payload: unknown, secret: string) {
  const body = b64url(JSON.stringify(payload));
  const key = await hmacKey(secret, ["sign"]);
  const signature = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(body)));
  return body + "." + b64url(signature);
}
async function verifyPayload(token: string, secret: string) {
  const parts = token.split(".");
  if (parts.length !== 2 || !parts[0] || !parts[1]) throw new Error("Image link is invalid.");
  let signature: Uint8Array;
  try { signature = fromB64urlBytes(parts[1]); } catch { throw new Error("Image link is invalid."); }
  const key = await hmacKey(secret, ["verify"]);
  const valid = await crypto.subtle.verify("HMAC", key, signature, new TextEncoder().encode(parts[0]));
  if (!valid) throw new Error("Image link is invalid.");
  let payload: any;
  try { payload = JSON.parse(fromB64url(parts[0])); } catch { throw new Error("Image link is invalid."); }
  if (!payload || typeof payload.uid !== "string" || typeof payload.asset !== "string" ||
      !Number.isSafeInteger(payload.exp)) throw new Error("Image link is invalid.");
  return payload;
}
function extractDriveFolderId(input: string) {
  const value = input.trim();
  if (/^[a-zA-Z0-9_-]{10,}$/.test(value)) return value;
  try {
    const url = new URL(value);
    if (url.hostname !== "drive.google.com" && url.hostname !== "docs.google.com") return "";
    const match = url.pathname.match(/\/folders\/([a-zA-Z0-9_-]+)/);
    if (match) return match[1];
    if (url.searchParams.has("id")) return url.searchParams.get("id") || "";
  } catch { /* Not a valid Drive URL. */ }
  return "";
}
async function googleAccessToken(account: { client_email: string; private_key: string }) {
  if (!account?.client_email || !account?.private_key) throw new Error("Google service account JSON is missing client_email or private_key.");
  const pem = account.private_key.replace(/-----BEGIN PRIVATE KEY-----|-----END PRIVATE KEY-----|\s/g, "");
  const keyBytes = Uint8Array.from(atob(pem), c => c.charCodeAt(0));
  const key = await crypto.subtle.importKey("pkcs8", keyBytes, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
  const now = Math.floor(Date.now() / 1000);
  const header = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claim = b64url(JSON.stringify({
    iss: account.client_email,
    scope: "https://www.googleapis.com/auth/drive.readonly",
    aud: "https://oauth2.googleapis.com/token",
    iat: now, exp: now + 3600,
  }));
  const unsigned = header + "." + claim;
  const signature = new Uint8Array(await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, new TextEncoder().encode(unsigned)));
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: unsigned + "." + b64url(signature) }),
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error_description || data.error || "Google authentication failed.");
  return data.access_token as string;
}
async function driveRequest(token: string, url: string) {
  const response = await fetch(url, { headers: { Authorization: "Bearer " + token } });
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    throw new Error(data.error?.message || "Google Drive request failed (" + response.status + ").");
  }
  return response;
}
async function getProfile(admin: any, userId: string) {
  const { data, error } = await admin.from("profiles").select("role,is_active").eq("id", userId).maybeSingle();
  if (error || !data || data.is_active !== true) throw new Error("Your academy account is inactive or unavailable.");
  return data;
}
async function canViewAsset(admin: any, userId: string, assetId: string) {
  const { data: asset, error } = await admin.from("media_assets")
    .select("id,team_id,fixture_id,player_id,is_published,teams(name,is_active),fixtures(is_published,age_group)")
    .eq("id", assetId).maybeSingle();
  const ageGroup = asset?.fixtures?.age_group;
  if (error || !asset || !["U8","U9","U10","U11","U12","U15"].includes(ageGroup) ||
      asset.teams?.name !== ageGroup || asset.teams?.is_active !== true) return false;
  const profile = await getProfile(admin, userId);
  if (profile.role === "admin") return true;
  if (profile.role === "coach") {
    const { data: team, error: teamError } = await admin.from("team_coaches").select("team_id")
      .eq("coach_user_id", userId).eq("team_id", asset.team_id).maybeSingle();
    return !teamError && Boolean(team);
  }
  if (profile.role !== "parent" || !asset.is_published || !asset.fixtures?.is_published) return false;
  const { data: links, error: linksError } = await admin.from("parent_players").select("player_id").eq("parent_id", userId);
  if (linksError) return false;
  const ids = (links || []).map((x: any) => x.player_id);
  if (!ids.length) return false;
  let playersQuery = admin.from("players").select("id").in("id", ids).eq("age_group", ageGroup);
  if (asset.player_id) playersQuery = playersQuery.eq("id", asset.player_id);
  const { data: linked, error: playersError } = await playersQuery.limit(1);
  return !playersError && Boolean(linked?.length);
}
// Google Drive imageMediaMetadata.time may use EXIF format (YYYY:MM:DD HH:mm:ss),
// which JavaScript Date cannot reliably parse. Keep dates as validated YYYY-MM-DD strings.
function dateOnly(value: unknown): string | null {
  if (typeof value !== "string" || !value.trim()) return null;
  const input = value.trim();
  const match = input.match(/^(\d{4})[-:](\d{2})[-:](\d{2})/);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const check = new Date(Date.UTC(year, month - 1, day));
  if (check.getUTCFullYear() !== year || check.getUTCMonth() !== month - 1 || check.getUTCDate() !== day) return null;
  return `${match[1]}-${match[2]}-${match[3]}`;
}

function getRecordedOn(file: any, fixtureDate: unknown): string | null {
  return dateOnly(file.imageMediaMetadata?.time) || dateOnly(file.createdTime) || dateOnly(fixtureDate);
}

async function listDriveImages(token: string, folderId: string) {
  const files: any[] = [];
  let pageToken = "";
  do {
    const params = new URLSearchParams({
      q: "'" + folderId + "' in parents and trashed = false and mimeType contains 'image/'",
      fields: "nextPageToken,files(id,name,mimeType,size,createdTime,imageMediaMetadata/time)",
      pageSize: "1000", orderBy: "name",
    });
    if (pageToken) params.set("pageToken", pageToken);
    const response = await driveRequest(token, "https://www.googleapis.com/drive/v3/files?" + params);
    const data = await response.json();
    files.push(...(data.files || []));
    pageToken = data.nextPageToken || "";
  } while (pageToken);
  return files;
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (request.method !== "POST" && request.method !== "GET") return json({ error: "Method not allowed." }, 405);
  const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
  const signingSecret = Deno.env.get("MEDIA_PROXY_SIGNING_SECRET") || "";
  const accountRaw = Deno.env.get("GOOGLE_SERVICE_ACCOUNT_JSON") || "";
  const matchesRoot = Deno.env.get("DRIVE_MATCHES_FOLDER_ID") || "";
  const legacyU12Root = Deno.env.get("DRIVE_U12_MATCHES_FOLDER_ID") || "";
  if (!supabaseUrl || !serviceKey) return json({ error: "Supabase function configuration is incomplete." }, 500);
  const admin = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } });

  try {
    const url = new URL(request.url);
    const body = request.method === "POST" ? await request.json().catch(() => ({})) : {};
    const action = url.searchParams.get("action") || body.action || (request.method === "POST" ? "sync" : "");
    if (action === "image") {
      if (!signingSecret || !accountRaw) throw new Error("Media image proxy is not configured.");
      let signed: any;
      try { signed = await verifyPayload(url.searchParams.get("token") || "", signingSecret); }
      catch { return new Response("Image link is invalid.", { status: 401, headers: cors }); }
      if (signed.exp <= Math.floor(Date.now() / 1000)) {
        return new Response("Image link expired.", { status: 401, headers: cors });
      }
      if (!await canViewAsset(admin, signed.uid, signed.asset)) return new Response("Not authorised.", { status: 403, headers: cors });
      const { data: asset, error } = await admin.from("media_assets")
        .select("drive_file_id,mime_type,title").eq("id", signed.asset).maybeSingle();
      if (error || !asset) return new Response("Image not found.", { status: 404, headers: cors });
      const googleToken = await googleAccessToken(JSON.parse(accountRaw));
      const imageResponse = await driveRequest(googleToken,
        "https://www.googleapis.com/drive/v3/files/" + encodeURIComponent(asset.drive_file_id) + "?alt=media");
      const headers = new Headers({
        ...cors,
        "Content-Type": asset.mime_type || imageResponse.headers.get("Content-Type") || "application/octet-stream",
        "Cache-Control": "private, max-age=60",
        "X-Content-Type-Options": "nosniff",
        "Content-Disposition": "inline",
      });
      return new Response(imageResponse.body, { status: 200, headers });
    }

    const auth = request.headers.get("Authorization") || "";
    const bearer = auth.replace(/^Bearer\s+/i, "");
    if (!bearer) return json({ error: "Sign in is required." }, 401);
    const { data: authData, error: authError } = await admin.auth.getUser(bearer);
    if (authError || !authData.user) return json({ error: "Your session is invalid or expired." }, 401);
    const userId = authData.user.id;
    const profile = await getProfile(admin, userId);

    if (action === "image-token") {
      if (!signingSecret) throw new Error("Image proxy signing secret is not configured.");
      const assetId = String(body.asset_id || "");
      if (!await canViewAsset(admin, userId, assetId)) return json({ error: "You do not have access to this match photo." }, 403);
      const token = await signPayload({ uid: userId, asset: assetId, exp: Math.floor(Date.now() / 1000) + 300 }, signingSecret);
      return json({ image_url: supabaseUrl + "/functions/v1/u12-drive-media?action=image&token=" + encodeURIComponent(token) });
    }

    if (action !== "sync") return json({ error: "Unsupported action." }, 400);
    if (profile.role !== "admin") return json({ error: "Only administrators can connect a match folder." }, 403);
    if (!accountRaw || (!matchesRoot && !legacyU12Root)) throw new Error("Google Drive is not configured. Add the service account and DRIVE_MATCHES_FOLDER_ID secrets. The legacy U12 folder secret only supports existing U12 folders.");
    const fixtureId = String(body.fixture_id || "");
    const folderInput = String(body.drive_folder_url || body.drive_folder_id || "");
    const folderId = extractDriveFolderId(folderInput);
    if (!fixtureId || !folderId) return json({ error: "Choose an academy match and paste a valid Google Drive folder link." }, 400);

    const { data: fixture, error: fixtureError } = await admin.from("fixtures")
      .select("id,age_group,is_published,fixture_date,opponent").eq("id", fixtureId).maybeSingle();
    if (fixtureError || !fixture || !["U8","U9","U10","U11","U12","U15"].includes(fixture.age_group)) {
      return json({ error: "Choose an existing fixture from U8, U9, U10, U11, U12 or U15." }, 400);
    }

    const googleToken = await googleAccessToken(JSON.parse(accountRaw));
    const folderResponse = await driveRequest(googleToken,
      "https://www.googleapis.com/drive/v3/files/" + encodeURIComponent(folderId) + "?fields=id,name,mimeType,parents,trashed");
    const folder = await folderResponse.json();
    if (folder.mimeType !== "application/vnd.google-apps.folder" || folder.trashed) {
      return json({ error: "The selected Google Drive item must be a folder." }, 400);
    }
    let validFolder = false;
    if (matchesRoot) {
      // Walk the complete parent chain rather than requiring the age-group
      // folder to be an immediate child of the configured root. This supports
      // layouts such as Academy/Matches/U10/Match folder as well as
      // Matches/U10/Match folder.
      const pending = (folder.parents || []).map((id: string) => ({ id, foundAgeGroup: false }));
      const visited = new Set<string>();
      while (pending.length && !validFolder) {
        const current = pending.shift()!;
        if (visited.has(current.id)) continue;
        visited.add(current.id);
        const parentResponse = await driveRequest(googleToken,
          "https://www.googleapis.com/drive/v3/files/" + encodeURIComponent(current.id) +
          "?supportsAllDrives=true&fields=id,name,mimeType,parents,trashed");
        const ancestor = await parentResponse.json();
        if (ancestor.trashed || ancestor.mimeType !== "application/vnd.google-apps.folder") continue;
        const foundAgeGroup = current.foundAgeGroup || ancestor.name === fixture.age_group;
        if (current.id === matchesRoot) {
          validFolder = foundAgeGroup;
          continue;
        }
        for (const ancestorParentId of ancestor.parents || []) {
          pending.push({ id: ancestorParentId, foundAgeGroup });
        }
      }
    }
    // Backwards compatibility: existing U12 fixture folders may remain direct children
    // of the original U12 Matches root while the new age-group folder structure is prepared.
    if (!validFolder && fixture.age_group === "U12" && legacyU12Root &&
        (folder.parents || []).includes(legacyU12Root)) validFolder = true;
    if (!validFolder) {
      return json({ error: "Place this match folder inside the matching age-group folder (for example Matches/U10/Match folder) under DRIVE_MATCHES_FOLDER_ID. Existing U12 folders under the legacy U12 root remain supported." }, 400);
    }

    const { data: team, error: teamError } = await admin.from("teams")
      .select("id").eq("name", fixture.age_group).eq("is_active", true).maybeSingle();
    if (teamError || !team) return json({ error: "The active team record for " + fixture.age_group + " could not be found." }, 400);

    const { error: mappingError } = await admin.from("media_match_folders").upsert({
      fixture_id: fixture.id, drive_folder_id: folderId, created_by: userId, updated_at: new Date().toISOString(),
    }, { onConflict: "fixture_id" });
    if (mappingError) throw mappingError;

    const files = (await listDriveImages(googleToken, folderId)).filter((file: any) =>
      ["image/jpeg", "image/png", "image/webp", "image/gif"].includes(file.mimeType) &&
      file.size && Number(file.size) <= 25 * 1024 * 1024
    );
    let added = 0, existing = 0;
    for (const file of files) {
      const { data: old, error: oldError } = await admin.from("media_assets").select("id,fixture_id")
        .eq("drive_file_id", file.id).maybeSingle();
      if (oldError) throw oldError;
      if (old) {
        if (old.fixture_id !== fixture.id) throw new Error("A Drive image is already linked to a different fixture. Remove its old gallery entry before reusing it.");
        existing++;
        continue;
      }
      const { error: insertError } = await admin.from("media_assets").insert({
        team_id: team.id, fixture_id: fixture.id, player_id: null,
        drive_file_id: file.id, drive_file_name: file.name,
        title: String(file.name || "Match photo").replace(/\.[^.]+$/, ""),
        mime_type: file.mimeType, is_published: false, imported_by: userId,
        recorded_on: getRecordedOn(file, fixture.fixture_date),
      });
      if (insertError) throw insertError;
      added++;
    }
    return json({ message: "Match folder synced. New images are hidden until published.", scanned: files.length, added, existing, folder_name: folder.name });
  } catch (error) {
    console.error("academy-media:", error);
    return json({ error: error?.message || "Media request failed." }, 500);
  }
});
