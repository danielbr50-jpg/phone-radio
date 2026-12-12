# NO CLEARANCE Audio

Mobile companion for the in-car audio system. Open [NC Audio](https://danielbr50-jpg.github.io/phone-radio/) on your phone. The interface also works in a desktop browser.

## Use the remote

1. Sit in the driver's seat on a server with the NC Audio integration.
2. Select **Pair Phone** in the radio or run `/ncradio` in the FiveM chat.
3. Scan the QR code or choose **Pair car** and enter your one-time code within two minutes. Keep it private.
4. Choose a track under **Library** or manage your lists in **Playlists**. Playback and audio processing run in the vehicle.

Use `/ncradio off` to disconnect or `/ncradio new` to generate a fresh code. Leaving the driver's seat ends the session. Without a car, you can preview the player with three original demo tracks.

## Run locally

Serve the repository root with a static HTTP server, for example `python3 -m http.server 8080 --bind 127.0.0.1`, then open `http://localhost:8080/`. No build step is required. Use HTTPS on a phone for pairing and installation. The deployment source for GitHub Pages is `main` at `/(root)`.

## Privacy and credits

The app stores preferences and demo playlists in your browser. The live remote uses PeerJS signaling and WebRTC with Google STUN. YouTube thumbnails come from i.ytimg.com. Keep game resources, account data, cookies and server configuration out of this repository.

[Artwork, music and third-party credits](assets/CREDITS.txt)
