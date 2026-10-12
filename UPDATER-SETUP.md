# Auralis 0.5.0 — In-app updater setup

This release adds a **Settings → Software updates** panel. Users can check for a signed release, review the available version, download it, and install it from inside Auralis. It uses the official Tauri updater and GitHub Releases.

## Critical facts before setup

- **Versions before 0.5.0 cannot auto-update themselves.** Everyone must install the 0.5.0 updater-enabled installer manually once. Subsequent signed releases can update from inside the app.
- Tauri requires signed updater artifacts. Do not disable signature verification or share the private signing key. See the official docs: https://tauri.app/plugin/updater/
- The configured updater endpoint is `https://github.com/MrDINO01/Auralis/releases/latest/download/latest.json`. GitHub Releases/assets must be publicly accessible to your friends. Since the current source repository is private, either make it public (which also exposes the source), or set up a separate public release repository/hosting endpoint before sharing the update-enabled app. Do not put a GitHub token inside the app.
- Keep the repository private while performing the one-time key setup below. The key workflow artifact contains a private key and expires after one day. Delete it immediately after copying the key to GitHub Secrets. Never commit, post, or send `auralis-updater.key` to Discord. Keep a safe offline backup of the key.

## One-time setup from the browser

1. Upload the contents of this project to your repository, preserving `.github/workflows/`. Commit it to `main`. The ordinary build workflow creates a standard installer even before the signing secret exists. In-app update artifacts are signed only once the private key secret is configured.
2. Open **Actions → Generate Auralis updater signing key (one-time) → Run workflow**. Wait for the run to finish, then download the artifact **Auralis-Updater-Key-Setup-PRIVATE**. Extract it; it contains `auralis-updater.key` (private key) and `updater-key-output.txt` (contains the public-key output).
3. In the private repo, open **Settings → Secrets and variables → Actions → New repository secret**. Name it exactly `TAURI_SIGNING_PRIVATE_KEY`. Paste the entire contents of `auralis-updater.key` as its value. This key was created without a passphrase, so you do not need a password secret. Do not reveal this value in chat or commit it to the repository.
4. Open `updater-key-output.txt` and find the public key. In `src-tauri/tauri.conf.json`, replace the value of `plugins.updater.pubkey` (`PASTE_PUBLIC_KEY_FROM_UPDATER_KEYGEN_HERE`) with the public key exactly as printed. The public key is safe to store in the config.
5. Commit the configuration change. Open **Settings → Secrets and variables → Actions** and verify the private key secret exists. Once the repository's public release endpoint is publicly accessible, the updater can query releases.
6. Delete the **Auralis-Updater-Key-Setup-PRIVATE** workflow artifact from the key-generation run, and keep your offline backup of the private key. Never change signing keys for later releases; existing installs trust the public key that ships with them.
7. After you are happy with the privacy implications, configure public hosting for the Releases endpoint. The simplest route is making `MrDINO01/Auralis` public. Only do this if you're comfortable publishing its source code. A separate public release-only repository is another option but requires changing the workflow and endpoint.
8. To publish an update later, increment the version in **all three** files: `package.json`, `src-tauri/Cargo.toml`, and `src-tauri/tauri.conf.json`. Update the About version text in `src/App.tsx` if desired. Commit to main, then create and push a version tag matching that version, e.g. `v0.5.1`. The **Publish Auralis update** workflow builds a signed installer and publishes `latest.json` to GitHub Releases.
9. Users on 0.5.0 or later open **Settings → Software updates → Check for updates**, then click **Install** when a version is available.

## GitHub Actions secret for release builds

Required secret: `TAURI_SIGNING_PRIVATE_KEY` (the file contents). Optional: `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` only if you choose to replace the key with a password-protected key in the future. Store the private key safely because losing it means existing users cannot receive trusted updater releases.

