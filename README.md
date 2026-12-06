# Limyrx Launcher

Desktop launcher for the Limyrx Minecraft client. Built with Electron, React, TypeScript and
[`@xmcl`](https://github.com/xmcljs/xmcl).

## What it does

- Signs in with Microsoft using the device-code flow and obtains a real Minecraft session
  (Microsoft → Xbox Live → XSTS → Minecraft).
- Installs and keeps current:
  - Minecraft Java Edition `1.21.11`
  - Fabric Loader (minimum `0.18.1`)
  - Fabric API and Fabric Language Kotlin from Modrinth
  - The signed `limyrx-<version>.jar` from `https://api.limyrx.online/api/update`
- Downloads Mojang's Java runtime when Java 21+ is not installed.
- Launches the game with the authenticated profile and streams its log into the UI.
- Uses Limyrx branding: dark glass surfaces, `#0091FF` accent, Inter, 20px cards.

Game files live in `~/.limyrx` by default. Settings and the account session are stored in
Electron's `userData` directory.

## Run it

After `npm install`, use any of these:

```bash
npm start          # builds, then opens the Electron app
./run.sh           # one-shot launcher; builds first if needed
npm run dev        # development mode with Vite HMR
```

Opening the renderer URL in a normal browser gives a self-contained preview with mocked state and a
simulated launch.

## Runnable builds

```bash
npm run typecheck
npm run dist:win             # Windows portable .exe (no installer)
npm run dist:win-installer   # NSIS installer + portable exe
npm run dist:linux           # AppImage + tar.gz
npm run dist:mac
```

Packaged output goes to `launcher/dist`. On Linux use `Limyrx Launcher-1.0.279.AppImage` or
`dist/linux-unpacked/limyrx-launcher`; on Windows use `Limyrx-Launcher-1.0.279-portable.exe`.
Cross-building the NSIS installer from Linux needs Wine; the portable build does not.

## Notes

- The Microsoft sign-in uses the official Minecraft title client ID
  `00000000402b5328` with the legacy Live device-code endpoints. A custom Azure app client ID can
  be set in Settings → Microsoft client ID.
- Update manifests are verified with the Ed25519 key published by the Limyrx backend when a
  signature is present. Unsigned manifests are accepted only from the HTTPS update route, matching
  the in-game updater.
- The launcher never asks for your Microsoft password.
