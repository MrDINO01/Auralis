# Contributing to Auralis

Thanks for taking an interest in Auralis. The project is an early preview, so clear bug reports and small, focused improvements are especially helpful.

## Before opening an issue

- Search existing issues to avoid duplicates.
- Include the Auralis version and Windows version.
- For downloader failures, include the source type (for example, a public video or playlist) and the error text. Do not post private URLs, account cookies, authentication headers, or personal downloads.
- For visual bugs, include a screenshot with personal information hidden.

## Changes

1. Explain the problem or improvement in an issue first for large changes.
2. Keep changes focused and consistent with the existing TypeScript/Rust structure.
3. Avoid committing built binaries, secrets, updater private keys, cookies, or downloaded media.
4. Test the frontend build with `npm run build` when you have the required local tooling.
5. For native changes, test the Tauri Windows build or state clearly what could not be tested.
6. Update the README or changelog when user-visible behavior changes.

## Pull requests

Describe the reason for the change, summarize what changed, list the tests you ran, and attach screenshots for UI changes when useful. Please be respectful and constructive in reviews.

## Scope and responsible use

Contributions must not add DRM removal, paywall bypass, private-content scraping, or mechanisms intended to evade a site's access controls. Focus on content the user is authorized to save.
