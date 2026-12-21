# U12 Match Photos — Google Drive setup

This pilot keeps the original image files in a **private Google Drive** folder. Supabase stores only match/photo metadata. The `u12-drive-media` Edge Function checks the signed-in user's role and team/player relationship, then streams the original image bytes from Drive.

## 1. Create the Drive folders

Create this structure in Google Drive:

```text
Gaulois Media Pilot/
└── U12/
    └── Matches/                 <- configure this folder as DRIVE_U12_MATCHES_FOLDER_ID
        ├── 2026-12-28 vs Example FC/
        ├── 2027-01-04 vs Another FC/
        └── ...
```

Create one child folder for each U12 fixture. Put the match photos directly inside that match folder (not in nested subfolders for this pilot).

Keep the Drive folders private. Do not enable “Anyone with the link”.

## 2. Create a read-only Google service account

1. In Google Cloud Console, create/select a project and enable the Google Drive API.
2. Create a service account and a JSON key.
3. Share the private `U12/Matches` folder with the service account's `client_email` as **Viewer**. Child match folders inherit access.
4. Keep the JSON key outside the Git repository. Never paste it into chat, source files, or frontend environment variables.

The service account only needs Drive read access; it does not need to upload, edit or delete files.

## 3. Apply the database migration

From the repository root, with the Supabase CLI linked to the Gaulois production project:

```bash
supabase db push
```

Migration: `supabase/migrations/20261221000100_u12_drive_media_pilot.sql`

## 4. Configure Edge Function secrets and deploy

Set the secrets from a trusted terminal. Replace the folder ID with the ID of the private `U12/Matches` folder.

```bash
supabase secrets set \
  GOOGLE_SERVICE_ACCOUNT_JSON="$(cat ./google-service-account.json)" \
  DRIVE_U12_MATCHES_FOLDER_ID="YOUR_U12_MATCHES_FOLDER_ID" \
  MEDIA_PROXY_SIGNING_SECRET="$(openssl rand -hex 32)"
```

Deploy the new function:

```bash
supabase functions deploy u12-drive-media
```

Supabase provides `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` to deployed Edge Functions. Do not add either to the frontend.

## 5. Connect each fixture in the portal

1. Sign in as an administrator.
2. Open **Match Photos** or choose **View Match Photos** on a U12 fixture.
3. Select the matching fixture.
4. Paste the full Google Drive match-folder URL.
5. Choose **Sync photos**.

The function extracts the folder ID and checks that the selected folder is a direct child of the configured U12 Matches folder. It records supported image metadata against the existing fixture. Newly synced images are **hidden from parents by default**; an admin reviews each image and chooses **Publish to parents**. The function does not copy, move, rename or delete Drive files.

## Access rules

- Admins can connect folders, view all pilot media, publish/hide photos, and remove metadata from the portal.
- Coaches can view media for their assigned teams.
- Parents can view published photos only when they have a linked player in that team. A player-specific asset, if added later, is restricted to that player's linked parent.
- Signed-out users and parents without a linked U12 player cannot view the U12 gallery.
- The image proxy issues short-lived signed image URLs and rechecks access when the image is requested.

## Pilot limitations

- The first pilot is U12 match galleries only.
- Match folders must be direct children of the configured U12 Matches root.
- Photos are read directly from Drive; the existing Videos/Veo section is unchanged.
- Removing a photo from the portal removes only its Supabase metadata. The Drive original remains untouched.
