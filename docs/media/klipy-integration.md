# KLIPY media integration

Wicked Code includes an optional, provider-neutral KLIPY search adapter for GIFs, stickers, memes, and clips.

- Uses KLIPY's documented `/api/v1/{app_key}/{kind}/search` route.
- Configure the app key outside source control; never commit a production key.
- The adapter supports injected fetch, pagination, customer ID, locale, and a configurable HTTPS API host for tests.
- Returned media URLs are accepted only when they use HTTPS and contain no embedded credentials.
- The integration does not enable KLIPY Ads. Ads are optional according to KLIPY's developer documentation.
- Display the KLIPY attribution/branding required by its partner guidelines before shipping a user-facing picker.
- Test keys are limited to 100 API calls per hour; request production access through the KLIPY Partner Panel before launch.

The adapter is a provider foundation, not yet a finished GUI picker or an automatic media downloader. Users must explicitly choose an item before using it in a timeline.

References:
- https://klipy.com/developers
- https://docs.klipy.com/getting-started
- https://docs.klipy.com/gifs-api
