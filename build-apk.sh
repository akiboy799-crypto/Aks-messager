set -e
export ANDROID_HOME=~/android-sdk
PLATFORM_JAR="$ANDROID_HOME/platforms/android-34/android.jar"
AAPT2="$PREFIX/bin/aapt2"
BT="$ANDROID_HOME/build-tools/34.0.0"

mkdir -p ~/aks-apk/src/main/java/com/aks/messager ~/aks-apk/src/main/res/values ~/aks-apk/build/gen ~/aks-apk/build/obj ~/aks-apk/build/dex

cat << 'XML' > ~/aks-apk/src/main/AndroidManifest.xml
<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android"
    package="com.aks.messager">
    <uses-permission android:name="android.permission.INTERNET"/>
    <application android:label="AKS Messager" android:usesCleartextTraffic="true">
        <activity android:name=".MainActivity" android:exported="true"
            android:configChanges="orientation|screenSize|keyboardHidden">
            <intent-filter>
                <action android:name="android.intent.action.MAIN"/>
                <category android:name="android.intent.category.LAUNCHER"/>
            </intent-filter>
        </activity>
    </application>
</manifest>
XML

cat << 'JAVA' > ~/aks-apk/src/main/java/com/aks/messager/MainActivity.java
package com.aks.messager;

import android.app.Activity;
import android.os.Bundle;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

public class MainActivity extends Activity {
    private WebView webView;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        webView = new WebView(this);
        setContentView(webView);
        WebSettings s = webView.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        webView.setWebViewClient(new WebViewClient());
        webView.loadUrl("http://127.0.0.1:3000");
    }

    @Override
    public void onBackPressed() {
        if (webView != null && webView.canGoBack()) {
            webView.goBack();
        } else {
            super.onBackPressed();
        }
    }
}
JAVA

rm -rf ~/aks-apk/build/gen/* ~/aks-apk/build/obj/* ~/aks-apk/build/dex/*
"$AAPT2" compile --dir ~/aks-apk/src/main/res -o ~/aks-apk/build/res.zip
"$AAPT2" link -o ~/aks-apk/build/unaligned.apk -I "$PLATFORM_JAR" \
  --manifest ~/aks-apk/src/main/AndroidManifest.xml \
  --min-sdk-version 21 --target-sdk-version 33 --java ~/aks-apk/build/gen ~/aks-apk/build/res.zip

javac -source 11 -target 11 -cp "$PLATFORM_JAR" -d ~/aks-apk/build/obj \
  $(find ~/aks-apk/src ~/aks-apk/build/gen -name "*.java")

"$BT/d8" --output ~/aks-apk/build/dex $(find ~/aks-apk/build/obj -name "*.class")
cp ~/aks-apk/build/unaligned.apk ~/aks-apk/build/with-dex.apk
(cd ~/aks-apk/build/dex && zip -q -j ~/aks-apk/build/with-dex.apk classes.dex)
python3 ~/aks-messager/align_apk.py ~/aks-apk/build/with-dex.apk ~/aks-apk/build/aligned.apk

if [ ! -f ~/aks-apk/keystore.jks ]; then
  keytool -genkeypair -v -keystore ~/aks-apk/keystore.jks -alias akskey \
    -keyalg RSA -keysize 2048 -validity 10000 \
    -storepass aks123456 -keypass aks123456 \
    -dname "CN=AKS Messager, OU=Dev, O=AKS, L=Homagama, S=WP, C=LK"
fi

"$BT/apksigner" sign --ks ~/aks-apk/keystore.jks \
  --ks-pass pass:aks123456 --key-pass pass:aks123456 \
  --v1-signing-enabled true --v2-signing-enabled true --out ~/aks-apk/AKS-Messager.apk ~/aks-apk/build/aligned.apk

termux-setup-storage || true
mkdir -p /sdcard/Download
cp -f ~/aks-apk/AKS-Messager.apk /sdcard/Download/AKS-Messager.apk
ls -lh /sdcard/Download/AKS-Messager.apk
echo "APK READY: /sdcard/Download/AKS-Messager.apk"
