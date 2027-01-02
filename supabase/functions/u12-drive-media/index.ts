// Secure academy-wide Google Drive match-media sync and private image proxy.
// Required secrets: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY,
// GOOGLE_SERVICE_ACCOUNT_JSON, DRIVE_MATCHES_FOLDER_ID (new age-group root),
// DRIVE_U12_MATCHES_FOLDER_ID (legacy U12-only root), MEDIA_PROXY_SIGNING_SECRET.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, range",
  "Access-Control-Allow-Methods": "POST, GET, OPTIONS",
  "Access-Control-Expose-Headers": "Accept-Ranges, Content-Length, Content-Range, Content-Type",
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
async function driveRequest(token: string, url: string, range?: string | null) {
  const headers = new Headers({ Authorization: "Bearer " + token });
  if (range) headers.set("Range", range);
  const response = await fetch(url, { headers });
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
async function canViewVideo(admin: any, userId: string, videoId: string) {
  const { data: video, error } = await admin.from("videos")
    .select("id,team_name,age_group,fixture_id,is_published,drive_file_id")
    .eq("id", videoId).maybeSingle();
  const ageGroup = video?.age_group || video?.team_name;
  if (error || !video || !video.drive_file_id ||
      !["U8","U9","U10","U11","U12","U15"].includes(ageGroup)) return false;
  const profile = await getProfile(admin, userId);
  if (profile.role === "admin") return true;
  if (profile.role === "coach") {
    const { data: team } = await admin.from("teams").select("id")
      .eq("name", ageGroup).eq("is_active", true).maybeSingle();
    if (!team) return false;
    const { data: assignment, error: assignmentError } = await admin.from("team_coaches")
      .select("team_id").eq("coach_user_id", userId).eq("team_id", team.id).maybeSingle();
    return !assignmentError && Boolean(assignment);
  }
  if (profile.role !== "parent" || video.is_published !== true) return false;
  if (video.fixture_id) {
    const { data: fixture, error: fixtureError } = await admin.from("fixtures")
      .select("id,is_published,age_group").eq("id", video.fixture_id).maybeSingle();
    if (fixtureError || !fixture || fixture.is_published !== true || fixture.age_group !== ageGroup) return false;
  }
  const { data: links, error: linksError } = await admin.from("parent_players")
    .select("player_id").eq("parent_id", userId);
  if (linksError || !links?.length) return false;
  const { data: linked, error: playersError } = await admin.from("players").select("id")
    .in("id", links.map((x: any) => x.player_id)).eq("age_group", ageGroup).limit(1);
  return !playersError && Boolean(linked?.length);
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

async function listDriveVideos(token: string, folderId: string) {
  const files: any[] = [];
  let pageToken = "";
  do {
    const params = new URLSearchParams({
      q: "'" + folderId + "' in parents and trashed = false and mimeType contains 'video/'",
      fields: "nextPageToken,files(id,name,mimeType,size,createdTime)",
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
    if (action === "video") {
      if (!signingSecret || !accountRaw) throw new Error("Media video proxy is not configured.");
      let signed: any;
      try { signed = await verifyPayload(url.searchParams.get("token") || "", signingSecret); }
      catch { return new Response("Video link is invalid.", { status: 401, headers: cors }); }
      if (signed.exp <= Math.floor(Date.now() / 1000)) {
        return new Response("Video link expired.", { status: 401, headers: cors });
      }
      if (!await canViewVideo(admin, signed.uid, signed.asset)) {
        return new Response("Not authorised.", { status: 403, headers: cors });
      }
      const { data: video, error } = await admin.from("videos")
        .select("drive_file_id,mime_type,title,file_size_bytes")
        .eq("id", signed.asset).maybeSingle();
      if (error || !video?.drive_file_id) return new Response("Video not found.", { status: 404, headers: cors });
      const googleToken = await googleAccessToken(JSON.parse(accountRaw));
      const videoResponse = await driveRequest(googleToken,
        "https://www.googleapis.com/drive/v3/files/" + encodeURIComponent(video.drive_file_id) + "?alt=media",
        request.headers.get("Range"));
      const headers = new Headers({
        ...cors,
        "Content-Type": video.mime_type || videoResponse.headers.get("Content-Type") || "video/mp4",
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
        "Content-Disposition": "inline",
        "Accept-Ranges": videoResponse.headers.get("Accept-Ranges") || "bytes",
      });
      for (const name of ["Content-Length", "Content-Range"]) {
        const value = videoResponse.headers.get(name);
        if (value) headers.set(name, value);
      }
      return new Response(videoResponse.body, { status: videoResponse.status, headers });
    }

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

    // Cloudflare calls this lightweight endpoint before every cache lookup.
    // Access is revalidated on every request, including cache hits.
    if (action === "authorize-image") {
      if (!signingSecret) throw new Error("Image proxy signing secret is not configured.");
      let signed: any;
      try { signed = await verifyPayload(String(body.token || ""), signingSecret); }
      catch { return json({ error: "Image link is invalid." }, 401); }
      if (signed.exp <= Math.floor(Date.now() / 1000)) {
        return json({ error: "Image link expired." }, 401);
      }
      if (!await canViewAsset(admin, signed.uid, signed.asset)) {
        return json({ error: "Not authorised." }, 403);
      }
      return json({ asset_id: signed.asset });
    }

    const auth = request.headers.get("Authorization") || "";
    const bearer = auth.replace(/^Bearer\s+/i, "");
    if (!bearer) return json({ error: "Sign in is required." }, 401);
    const { data: authData, error: authError } = await admin.auth.getUser(bearer);
    if (authError || !authData.user) return json({ error: "Your session is invalid or expired." }, 401);
    const userId = authData.user.id;
    const profile = await getProfile(admin, userId);

    if (action === "video-token") {
      if (!signingSecret) throw new Error("Video proxy signing secret is not configured.");
      const videoId = String(body.video_id || "");
      if (!await canViewVideo(admin, userId, videoId)) {
        return json({ error: "You do not have access to this academy video." }, 403);
      }
      const token = await signPayload({ uid: userId, asset: videoId, exp: Math.floor(Date.now() / 1000) + 3 * 60 * 60 }, signingSecret);
      return json({ video_url: supabaseUrl + "/functions/v1/u12-drive-media?action=video&token=" + encodeURIComponent(token) });
    }

    if (action === "image-token") {
      if (!signingSecret) throw new Error("Image proxy signing secret is not configured.");
      const assetId = String(body.asset_id || "");
      if (!await canViewAsset(admin, userId, assetId)) return json({ error: "You do not have access to this match photo." }, 403);
      const token = await signPayload({ uid: userId, asset: assetId, exp: Math.floor(Date.now() / 1000) + 24 * 60 * 60 }, signingSecret);
      return json({ image_url: supabaseUrl + "/functions/v1/u12-drive-media?action=image&token=" + encodeURIComponent(token) });
    }

    if (action !== "sync" && action !== "sync-videos") return json({ error: "Unsupported action." }, 400);
    if (profile.role !== "admin") return json({ error: "Only administrators can connect a match folder." }, 403);
    const syncingVideos = action === "sync-videos";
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
    // Folder placement is intentionally unrestricted. Administrators may
    // connect any valid Google Drive folder to the selected fixture.
    
    const { data: team, error: teamError } = await admin.from("teams")
      .select("id").eq("name", fixture.age_group).eq("is_active", true).maybeSingle();
    if (teamError || !team) return json({ error: "The active team record for " + fixture.age_group + " could not be found." }, 400);

    const { error: mappingError } = await admin.from("media_match_folders").upsert({
      fixture_id: fixture.id, drive_folder_id: folderId, created_by: userId, updated_at: new Date().toISOString(),
    }, { onConflict: "fixture_id" });
    if (mappingError) throw mappingError;

    const files = syncingVideos
      ? (await listDriveVideos(googleToken, folderId)).filter((file: any) =>
          String(file.mimeType || "").startsWith("video/") && file.size && Number(file.size) > 0)
      : (await listDriveImages(googleToken, folderId)).filter((file: any) =>
          ["image/jpeg", "image/png", "image/webp", "image/gif"].includes(file.mimeType) &&
          file.size && Number(file.size) <= 25 * 1024 * 1024);
    let added = 0, existing = 0;
    for (const file of files) {
      if (syncingVideos) {
        const { data: old, error: oldError } = await admin.from("videos").select("id,fixture_id")
          .eq("drive_file_id", file.id).maybeSingle();
        if (oldError) throw oldError;
        if (old) {
          if (old.fixture_id !== fixture.id) throw new Error("A Drive video is already linked to a different fixture. Remove its old academy entry before reusing it.");
          existing++;
          continue;
        }
        const { error: insertError } = await admin.from("videos").insert({
          title: String(file.name || "Academy video").replace(/\.[^.]+$/, "").slice(0, 120) || "Academy video",
          team_name: fixture.age_group, age_group: fixture.age_group, fixture_id: fixture.id,
          video_type: "match", recorded_on: dateOnly(file.createdTime) || fixture.fixture_date || new Date().toISOString().slice(0, 10),
          video_url: null, drive_file_id: file.id, mime_type: file.mimeType,
          file_size_bytes: file.size ? Number(file.size) : null,
          is_published: false, created_by: userId,
        });
        if (insertError) throw insertError;
      } else {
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
      }
      added++;
    }
    return json({
      message: syncingVideos ? "Match folder synced. New videos are hidden until published." : "Match folder synced. New images are hidden until published.",
      scanned: files.length, added, existing, folder_name: folder.name,
    });
  } catch (error) {
    console.error("academy-media:", error);
    return json({ error: error?.message || "Media request failed." }, 500);
  }
});
