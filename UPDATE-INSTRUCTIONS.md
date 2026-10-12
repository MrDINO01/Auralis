# Updating Auralis to v0.5.0

This update adds a native folder picker, a searchable common-location list, selectable maximum video resolution, and a liquid-glass-inspired animated UI. It also keeps the signed updater integration.

## Upload through GitHub

1. Download and extract the update ZIP.
2. Open the extracted folder and upload the contents into the root of your existing repository, preserving paths such as `src/App.tsx` and `src-tauri/src/lib.rs`.
3. Commit the updates to `main`. Do not omit `.github/workflows/build-windows.yml`, because this workflow now builds a regular installer before updater signing is configured, and signed updater artifacts after the secret is configured.
4. Open Actions and wait for the Windows build to finish. Download `Auralis-Windows-Installer` from the successful run's Artifacts section.

## Notes

- The common-location search filters standard Windows folders; it does not scan the entire drive. Use Browse to select any other folder.
- Video resolution is a maximum: Auralis does not upscale a source that has less detail.
- When updater signing secrets are absent, Actions builds a regular installer. In-app updates need the signing key and public key configured as described in `UPDATER-SETUP.md`.
- The app source and build workflow have not been tested in a successful native Windows build from this environment; use the GitHub Actions result as the final build validation.
