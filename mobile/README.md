# Mobile deliverables: installable web app and native host source

The website now has an install manifest and a minimal production service worker.
On compatible browsers, install it from the browser menu/Add to Home Screen.
Only a public offline notice/icon are cached. Account pages, API data and photos
are never cached by this worker. Private photo drafts use the separate opt-in,
24-hour IndexedDB feature.

`android/` and `ios/` contain native host application source for the same HTTPS
website, not a rewritten offline-native interface. These projects were not
compiled, signed, tested on devices, or submitted to stores in the Linux build
environment. They need your Android SDK/Xcode toolchain and device testing.

## Android

Open `android/` in Android Studio. Use JDK 17, Android SDK 36 and Gradle 8.13
(compatible with the pinned Android Gradle plugin 8.13.0). Configure an HTTPS
origin you control with Gradle property `foundyouOrigin`, for example in your
**local** `~/.gradle/gradle.properties`:

    foundyouOrigin=https://YOUR-DEPLOYED-FOUNDYOU-HOST

Build/run using Android Studio or installed Gradle. This source has no Gradle
wrapper binary. Do not put API keys or service tokens into the native app.
Username/password sign-in and image selection use the existing website. Device
location is disabled in this Android host until native permission handling is
implemented; manual campus-area selection still works. HTTPS external links open
in the system browser. Certificate errors are never bypassed. No JavaScript bridge
exposes native capabilities to web content.

## iOS

Install Xcode and XcodeGen on your Mac. In `ios/`, run `xcodegen generate`; open the
resulting Xcode project. Set the `FOUNDYOU_ORIGIN` build setting to your deployed
HTTPS origin and select your signing team/bundle identifier. Then build/run on an
emulator and actual device. The host uses WKWebView with normal private session
cookies and no custom native JavaScript bridge. Test photo-library permissions,
HEIC selection, navigation, sign-out, network failures and privacy controls.

Institutional SSO and hosted billing open outside these native hosts. A native
SSO broker/callback and in-app subscription/store-policy review are **not**
completed by these sources; use the browser for those flows. Do not market the
native source prototypes as approved or production-ready mobile releases.
