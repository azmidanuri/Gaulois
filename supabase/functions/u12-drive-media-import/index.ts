// Imports approved images from the private U12 Google Drive folder into private Supabase Storage.
// Required Edge Function secrets:
// SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, GOOGLE_SERVICE_ACCOUNT_JSON, DRIVE_U12_FOLDER_ID
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

function b64url(value: string | Uint8Array) {
  const bytes = typeof value === "string" ? new TextEncoder().encode(value) : value;
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
}

async function googleAccessToken(serviceAccount: { client_email: string; private_key: string }) {
  const pem = serviceAccount.private_key.replace(/-----BEGIN PRIVATE KEY-----|-----END PRIVATE KEY-----|\s/g, "");
  const keyBytes = Uint8Array.from(atob(pem), c => c.charCodeAt(0));
  const key = await crypto.subtle.importKey(
    "pkcs8", keyBytes,
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false, ["sign"]
  );
  const now = Math.floor(Date.now() / 1000);
  const header = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claim = b64url(JSON.stringify({
    iss: serviceAccount.client_email,
    scope: "https://www.googleapis.com/auth/drive.readonly",
    aud: "https://oauth2.googleapis.com/token",
    iat: now,
    exp: now + 3600,
  }));
  const unsigned = header + "." + claim;
  const signature = new Uint8Array(await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, new TextEncoder().encode(unsigned)));
  const assertion = unsigned + "." + b64url(signature);
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion,
    }),
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error_description || data.error || "Google authentication failed");
  return data.access_token as string;
}

async function driveList(token: string, folderId: string) {
  const files: any[] = [];
  let pageToken = "";
  do {
    const params = new URLSearchParams({
      q: `'${folderId}' in parents and trashed = false`,
      fields: "nextPageToken,files(id,name,mimeType,createdTime,imageMediaMetadata/time)",
      pageSize: "1000",
      orderBy: "name",
    });
    if (pageToken) params.set("pageToken", pageToken);
    const response = await fetch("https://www.googleapis.com/drive/v3/files?" + params, {
      headers: { Authorization: "Bearer " + token },
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error?.message || "Could not list the Google Drive folder");
    files.push(...(data.files || []));
    pageToken = data.nextPageToken || "";
  } while (pageToken);
  return files;
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (request.method !== "POST") return json({ error: "Method not allowed" }, 405);

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const folderId = Deno.env.get("DRIVE_U12_FOLDER_ID");
    const accountRaw = Deno.env.get("GOOGLE_SERVICE_ACCOUNT_JSON");
    if (!folderId || !accountRaw) throw new Error("Drive importer is not configured.");

    const authHeader = request.headers.get("Authorization") || "";
    const token = authHeader.replace(/^Bearer\s+/i, "");
    if (!token) return json({ error: "Sign in is required." }, 401);

    const admin = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } });
    const { data: authData, error: authError } = await admin.auth.getUser(token);
    if (authError || !authData.user) return json({ error: "Your session is invalid or expired." }, 401);
    const { data: profile, error: profileError } = await admin
      .from("profiles").select("role,is_active").eq("id", authData.user.id).maybeSingle();
    if (profileError || profile?.role !== "admin" || profile?.is_active === false) {
      return json({ error: "Only an active administrator can import academy media." }, 403);
    }

    const { data: team, error: teamError } = await admin
      .from("teams").select("id,name").eq("name", "U12").eq("is_active", true).maybeSingle();
    if (teamError || !team) throw new Error("The active U12 team could not be found. Check the team name in Team Management.");

    const serviceAccount = JSON.parse(accountRaw);
    const googleToken = await googleAccessToken(serviceAccount);
    const rootItems = await driveList(googleToken, folderId);
    const folders = rootItems.filter(item => item.mimeType === "application/vnd.google-apps.folder");
    const images: { file: any; category: string }[] = [];

    for (const item of rootItems) {
      if (item.mimeType?.startsWith("image/")) images.push({ file: item, category: "team" });
    }
    for (const folder of folders) {
      const categoryName = String(folder.name || "").toLowerCase();
      const category = categoryName.includes("training") ? "training"
        : categoryName.includes("match") ? "match"
        : categoryName.includes("tournament") ? "tournament"
        : categoryName.includes("player") ? "player" : "team";
      const children = await driveList(googleToken, folder.id);
      for (const file of children) {
        if (file.mimeType?.startsWith("image/")) images.push({ file, category });
      }
    }

    const results: { imported: number; skipped: number; errors: string[] } =
      { imported: 0, skipped: 0, errors: [] };

    for (const { file, category } of images) {
      try {
        const { data: existing } = await admin.from("media_assets")
          .select("id,storage_path").eq("drive_file_id", file.id).maybeSingle();
        if (existing) { results.skipped++; continue; }

        const download = await fetch(
          `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(file.id)}?alt=media`,
          { headers: { Authorization: "Bearer " + googleToken } }
        );
        if (!download.ok) throw new Error("Google Drive download failed (" + download.status + ")");
        const bytes = new Uint8Array(await download.arrayBuffer());
        if (bytes.byteLength > 15 * 1024 * 1024) throw new Error("Image exceeds the 15 MB pilot limit");
        const safeName = String(file.name || "image").replace(/[^a-zA-Z0-9._-]/g, "_");
        const storagePath = `u12/${file.id}/${safeName}`;
        const { error: uploadError } = await admin.storage.from("ga-academy-media")
          .upload(storagePath, bytes, { contentType: file.mimeType, upsert: false });
        if (uploadError) throw uploadError;

        const { error: insertError } = await admin.from("media_assets").insert({
          team_id: team.id,
          player_id: null,
          drive_file_id: file.id,
          drive_file_name: file.name,
          title: file.name.replace(/\.[^.]+$/, ""),
          category,
          mime_type: file.mimeType,
          storage_path: storagePath,
          is_published: true,
          imported_by: authData.user.id,
          recorded_on: file.imageMediaMetadata?.time
            ? new Date(file.imageMediaMetadata.time).toISOString().slice(0, 10)
            : file.createdTime ? new Date(file.createdTime).toISOString().slice(0, 10) : null,
        });
        if (insertError) {
          await admin.storage.from("ga-academy-media").remove([storagePath]);
          throw insertError;
        }
        results.imported++;
      } catch (error) {
        results.errors.push(`${file.name}: ${error.message || "Import failed"}`);
      }
    }

    return json({
      message: "U12 Drive import finished.",
      scanned: images.length,
      imported: results.imported,
      skipped: results.skipped,
      errors: results.errors,
    });
  } catch (error) {
    console.error("u12-drive-media-import:", error);
    return json({ error: error.message || "Media import failed." }, 500);
  }
});
