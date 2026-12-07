# ChatWave Website

A mobile-first PWA starter for ChatWave with Firebase-ready authentication, one-to-one chat, photo uploads and voice notes.

## Preview mode
Without Firebase settings, the page runs in demo mode. Register two test accounts in the same browser and start a chat using the second account's email. Demo accounts/messages are kept only in JavaScript memory, do not sync between devices, and disappear when the page is refreshed.

## Deploy from an Android phone
1. Open GitHub in Chrome and sign in or create an account.
2. Create a new public repository named `chatwave`.
3. Upload the files and folders in this ZIP, preserving their structure.
4. In repository Settings > Pages, choose Deploy from a branch, select `main` and `/ (root)`, then Save.
5. Wait for the published Pages URL. Open it in Chrome.

## Enable real multi-device chat
1. Create a Firebase project at https://console.firebase.google.com/.
2. Add a Web app to the project and copy its Firebase config.
3. Replace the placeholder values in `app.js` under `firebaseConfig`.
4. Enable Authentication > Email/Password.
5. Create a Firestore database and publish `firestore.rules`.
6. Enable Firebase Storage and publish `storage.rules`.
7. Commit the updated `app.js` and rules to GitHub. Reload the website.

## How to chat
- Create an account on each phone.
- Sign in and copy your account UID from your profile, then enter your friend's UID under Start a private chat. Share UIDs only with people you intend to contact.
- Send text, select a photo, or tap the music-note button to record a voice note. Tap it again to stop and send.

## Notes
- HTTPS is required for microphone access and PWA installation; GitHub Pages provides HTTPS.
- Voice recording format depends on the browser. Test playback on the target phones.
- This starter is not end-to-end encrypted. Firebase rules restrict conversation and media access to members, but the service provider manages the backend. Do not use it for highly sensitive information.
- For public launch, add user blocking/reporting, rate limits, account deletion, data retention controls, stronger validation and security review.
