# Auralis — Updater and release signing

Beta 11 can produce an NSIS installer, but **automatic in-app updates are not production-ready** until a persistent signing key and trusted release endpoint have been configured and tested.

- Do not disable signature validation.
- Never commit or distribute updater private keys or GitHub access tokens.
- Test upgrades from a previously installed build before promising seamless updates.
- GitHub Actions can publish a debug/unsigned preview installer; this is not equivalent to a trusted production installer.
- Review [the Tauri updater documentation](https://v2.tauri.app/plugin/updater/) before enabling signed update artifacts.

Current preview download: [Auralis Windows releases](https://github.com/MrDINO01/Auralis/releases).
