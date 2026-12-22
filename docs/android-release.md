# Releasing the Android app

## A stable signing key

Android installs an update only if it's signed with the same key as the installed app. Without a saved key, every CI build signs with a new one. Then you have to uninstall Aero first, and that deletes your rides, workouts, settings and API keys.

Create the key once, on your own computer. It needs Java's `keytool` and the GitHub CLI.

```sh
keytool -genkeypair -keystore aero.jks -alias aero -keyalg RSA -keysize 4096 -validity 10000 -dname CN=Aero
base64 -w0 aero.jks | gh secret set AERO_KEYSTORE --repo <owner>/Aero-Build
gh secret set AERO_KEYSTORE_PASSWORD --repo <owner>/Aero-Build
```

On macOS, use `base64 -i aero.jks`. `keytool` and the last command both ask for the password. Use the same one.

- **Keep `aero.jks` and its password somewhere safe.** If you lose them, everyone has to uninstall to get the next version. Never commit them.
- The first build with the new key still needs one uninstall. **Back up your rides first.**
- GitHub doesn't give secrets to pull requests from forks. Those builds use a throwaway key.

To check that it works, compare the SHA-256 digest that **Inspect APK** prints in two CI runs. It should be the same.

`versionName` comes from `package.json`, and `versionCode` is the number of the CI run, so it always goes up.

## Google Play

The app isn't ready for the Play Store. It would need:

- **A release build.** CI builds a debug APK. `minifyEnabled` is on for release builds, and nobody has tested one.
- **A Play Console account,** and closed testing if it's a new personal account.
- **Declarations:** the `connectedDevice` foreground service (rides continue behind other apps), health data (heart rate), and the data safety form.
- **A privacy policy** at a public address.
- **Rides on real hardware.** Start with the test plan in [mobile/README.md](../mobile/README.md).
