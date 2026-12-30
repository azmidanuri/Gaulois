# Gaulois private image cache (development)

This Worker caches only academy photo bytes for 60 seconds. It does **not** cache video, database responses, or authorisation results.

## Security model

1. The browser obtains the existing short-lived signed image token from the Supabase Edge Function.
2. The browser sends that token to this Worker.
3. Before looking in cache, the Worker calls `u12-drive-media` with `action: "authorize-image"`.
4. The Edge Function verifies the signature and expiry, then runs the existing `canViewAsset` access check against the current profile, team, fixture, publication state, and parent-player link.
5. Only after that check succeeds does the Worker read the cached bytes using the media asset UUID as the cache key.
6. On a cache miss, the Worker retrieves the image through the existing Supabase image proxy. On a hit, the image bytes are returned from Cloudflare.

The cache key does not contain the signed token or user ID. This is safe only because access is revalidated on **every** request before cache lookup. The edge cache TTL is deliberately short (60 seconds). Do not remove the authorisation call or make this cache public.

## Worker configuration

Deploy using the repository's `wrangler.toml` and `cloudflare/worker.js`.

Set these Worker secrets/variables in Cloudflare:

- `SUPABASE_URL`: the Gaulois Supabase project URL.
- `SUPABASE_ANON_KEY`: the project's public anon/publishable key.

Never add the Supabase service-role key, Google service-account JSON, or media signing secret to Cloudflare. Those remain in Supabase secrets.

The Worker endpoint is `https://gaulois-cache.gaulois.workers.dev/image?token=...`.

## Safe rollout order

Do not point the production Netlify site at this Worker until it has passed staging tests.

1. Deploy this Worker to a separate staging Worker name first (or use a separate Cloudflare account/environment).
2. Deploy the updated `u12-drive-media` Edge Function to a **staging Supabase project**.
3. Build the app from this branch as a Netlify Deploy Preview, not the production site.
4. Test an authorised parent, an authorised coach, an admin, an unrelated parent, an unpublished image, an expired token, and a revoked parent-player link.
5. Confirm cache headers and that the second request reports `X-Gaulois-Image-Cache: HIT`; the first should report `MISS`.
6. Compare Supabase egress before and after with the same image set and repeat-view pattern.
7. Only then schedule production deployment and DNS/app configuration changes.

## Important limitations

- The Worker still calls Supabase for authorisation on every image request. This is intentional and protects private academy media.
- A cache miss still transfers the original image through Supabase. Repeated views during the 60-second cache lifetime avoid transferring those image bytes through Supabase.
- A cache entry may remain stored for up to 60 seconds after publication or access changes, but it cannot be served unless the current request passes the live authorisation check.
- Videos remain on the existing path. Their byte-range behaviour needs a separate design and test.
- This is an initial implementation, not yet production-approved.
