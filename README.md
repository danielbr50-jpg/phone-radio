# NO CLEARANCE Audio

Mobile companion for the in-car audio system. Open [NC Audio](https://danielbr50-jpg.github.io/phone-radio/) on your phone. The interface also works in a desktop browser.

## Use the remote

1. Sit in the driver's seat on a server with the NC Audio integration.
2. Select **Pair Phone** in the radio or run `/ncradio` in the FiveM chat.
3. In the installed app, choose **Pair car → Scan QR code** and allow camera access. Point the camera at the code on your monitor. You can also enter the code manually within two minutes. Keep it private.
4. Choose a track under **Library** or manage your lists in **Playlists**. Playback and audio processing run in the vehicle.

Use `/ncradio off` to disconnect or `/ncradio new` to generate a fresh code. With the matching 1.2.1 server patch, leaving the car keeps the session. Control remains bound to that vehicle while nearby. Without a car, you can preview the player with three No Clearance tracks.

## Reconnection and outside control in version 1.2.1

Install the matching 1.2.1 FiveM remote update and pair once. Your phone remembers its authenticated session and reconnects after network interruptions, background suspension or reopening the app. A new QR is unnecessary while the same car session remains active. An idle pairing is retained for up to 30 minutes, with a 12-hour maximum session lifetime. Leaving the driver's seat no longer ends the session. Moving out of range pauses controls and returning restores them without a new code. The range uses nc_radio_range, otherwise Config.Audio.HearDistance (80 metres in the supplied configuration). Manual disconnect, resource restart, player disconnect, vehicle removal or session expiry requires pairing again.

The scanner runs inside the installed app. Camera frames stay on the device, and scanning stops after a successful scan, cancellation or switching apps. The footer displays version **1.3.0**. Existing installations may need to be reopened after the website updates.

## Shared library in version 1.3.0

Saved tracks, recent history and playlists stay visible when the car connects or disconnects. The app caches the last vehicle library on this phone. YouTube favourites and supported playlist edits made while unconnected are queued and sent one at a time after the next authenticated library refresh. A change stays queued until the car confirms it; interrupted sync resumes after reconnecting. Conflicting playlist edits keep both versions, with the phone copy named separately. Demo favourites and demo playlists remain on the phone and are visible in both connection states.

Library tabs start with **Saved**, **Recent**, then **Demo**. **Car tracks** follows when the server provides built-in audio. Without a car the status reads **UNCONNECTED**. The bundled titles are **Oil, Blood & Concrete**, **Dead Asphalt** and **Dead Pulse**, with **No Clearance** shown separately as the artist. Demo playback is available when unconnected; car playback continues to use the server-supported tracks.

No VPS update is needed for this web release; it uses the existing remote library commands. A live FiveM end-to-end sync check still requires a paired game session.

## Music update in version 1.2.2

The phone preview now includes **Oil, Blood & Concrete** (3:57), **Dead Asphalt** (3:28) and **Dead Pulse** (2:52). The existing three covers are retained. Waveforms and durations match the new audio. Existing demo favourites, history and playlists map to the replacement tracks.

This web-only update requires no FiveM resource restart or server configuration change. Deploy the repository root to the existing web host and reopen the app to refresh its offline cache. Car playback still uses the server library.

## Run locally

Serve the repository root with a static HTTP server, for example `python3 -m http.server 8080 --bind 127.0.0.1`, then open `http://localhost:8080/`. No build step is required. Use HTTPS on a phone for pairing and installation. The deployment source for GitHub Pages is `main` at `/(root)`.

## Privacy and credits

The app stores preferences, demo playlists and an expiring pairing key in your browser. Disconnect or choose **Forget this car** to remove the pairing key. The live remote uses PeerJS signaling and WebRTC with Google STUN. YouTube thumbnails come from i.ytimg.com. Keep game resources, account data, cookies and server configuration out of this repository.

[Artwork, music and third-party credits](assets/CREDITS.txt)
