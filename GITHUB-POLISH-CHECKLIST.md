# Auralis GitHub polish checklist

This pack is an overlay for the existing repository. It does **not** include or replace `.github/workflows/build-windows.yml`, `package.json`, or the application source.

## Add these files to the Auralis repository

- Replace `README.md` with the included polished README.
- Add `CONTRIBUTING.md`.
- Add `SECURITY.md`.
- Add `.github/ISSUE_TEMPLATE/bug_report.yml`.
- Add `.github/ISSUE_TEMPLATE/feature_request.yml`.
- Add `.github/PULL_REQUEST_TEMPLATE.md`.
- Add `assets/auralis-icon.png`.

Keep the existing `.github/workflows/` files unchanged. If using GitHub's browser uploader, preserve the paths and upload the **contents** of this pack, not the ZIP itself. Commit with a message such as `Polish Auralis repository documentation`.

## Suggested repository “About” settings

**Description**

A Windows-first media workspace with playlist support, metadata and cover-art embedding, adjustable video quality, searchable download locations, and a fluid Tauri + React interface.

**Topics** (add individually)

`tauri` `react` `typescript` `rust` `windows` `yt-dlp` `ffmpeg` `desktop-app` `media-tools` `playlist` `vite`

Keep the repository private while you decide whether you want the source public. A private repository is visible only to you and collaborators you authorize. If you want Discord friends to view the repo, either invite them as collaborators or deliberately change visibility after checking the contents for secrets and personal information.

## Optional: polish the public GitHub profile

The folder `profile-readme/README.md` is for a **separate public repository named exactly `MrDINO01`**. Upload just that file to that new repository if you want a profile README to appear on your GitHub profile. Do not upload it into the Auralis repo root.

## Final visual polish

- Add 2–4 real screenshots to `assets/screenshots/` after verifying the built application, then link them from the README.
- Create a repository social-preview image (Repository → Settings → General → Social preview).
- Publish versioned GitHub Releases only after checking the installer and updater configuration.
- Choose a project license before you invite other people to reuse or redistribute the source. Don't add a license without deciding what permissions you want to grant.
