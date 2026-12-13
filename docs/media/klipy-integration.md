# KLIPY media integration

Wicked Code now includes a Model Hub search panel backed by a local plugin RPC.

- Configure a KLIPY app key in Model Hub. The key is stored in local plugin storage and is never returned to the UI.
- Search results can be requested as GIFs, stickers, memes, or clips; pagination is bounded and requests can be cancelled.
- Save up to 200 selected results in the local favorites library, reload them between searches, and remove entries. Favorites store metadata and validated HTTPS URLs only; they do not download media.
- The documented GIF search route is `/api/v1/{app_key}/gifs/search`. The adapter generalizes the route for other media kinds, but those provider routes still require confirmation against a production KLIPY account before relying on them.
- Returned preview and media URLs are accepted only when they use HTTPS and contain no embedded credentials.
- Search is read-only: Wicked Code does not download, publish, or automatically insert selected media into a timeline.
- Before shipping a user-facing picker or distributing KLIPY media, implement and verify the attribution/branding required by KLIPY partner guidelines. The current panel is an integration preview, not a release-ready branded picker.
- KLIPY Ads are not enabled by this integration. Ads are optional according to KLIPY's developer documentation.
- Test keys are limited to 100 API calls per hour; request production access through the KLIPY Partner Panel before launch.

No live KLIPY API key is configured in CI, so provider connectivity and production response formats have not been live-tested.

References:
- https://klipy.com/developers
- https://docs.klipy.com/getting-started
- https://docs.klipy.com/gifs-api
