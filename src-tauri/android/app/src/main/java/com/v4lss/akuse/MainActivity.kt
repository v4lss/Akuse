package com.v4lss.akuse

import android.content.ActivityNotFoundException
import android.content.Intent
import android.content.pm.ActivityInfo
import android.graphics.Color
import android.net.Uri
import android.os.Bundle
import android.view.View
import android.view.WindowManager
import android.webkit.JavascriptInterface
import android.webkit.WebView
import androidx.activity.SystemBarStyle
import androidx.activity.enableEdgeToEdge
import androidx.appcompat.app.AlertDialog
import androidx.core.content.FileProvider
import androidx.core.graphics.Insets
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsCompat.Type
import androidx.core.view.WindowInsetsControllerCompat
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import java.io.File
import java.util.Locale

/** the first WebView with everything the styles need (`@container` and `:has`) */
private const val OLDEST_WEBVIEW = 105

class MainActivity : TauriActivity() {
  private var inPlayer = false

  override fun onCreate(savedInstanceState: Bundle?) {
    // the app is always dark: the clock and the battery go in white
    val bars = SystemBarStyle.dark(Color.TRANSPARENT)
    enableEdgeToEdge(bars, bars)
    super.onCreate(savedInstanceState)

    @Suppress("DEPRECATION")
    window.setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE)
    // the page gets shorter with the keyboard, and its styles leave room for the
    // system bars. Before version 144 the WebView does not tell it where they are
    val webView = version.substringBefore('.').toIntOrNull() ?: 0
    val old = webView < 144
    val covered =
      if (old) Type.ime() or Type.systemBars() or Type.displayCutout() else Type.ime()
    val content = findViewById<View>(android.R.id.content)
    ViewCompat.setOnApplyWindowInsetsListener(content) { view, insets ->
      // up to Android 10 the system bars keep their room while they are hidden
      val room = insets.getInsets(if (inPlayer) covered and Type.systemBars().inv() else covered)
      view.setPadding(room.left, room.top, room.right, room.bottom)
      WindowInsetsCompat.Builder(insets).setInsets(covered, Insets.NONE).build()
    }

    if (webView in 1 until OLDEST_WEBVIEW) askForWebView()
  }

  /** Android 9 and others come with a WebView that leaves the app black until it is updated */
  private fun askForWebView() {
    // up to Android 9 it is usually Chrome
    val name = WebViewCompat.getCurrentWebViewPackage(this)?.packageName ?: return
    val app = if (name == "com.android.chrome") "Chrome" else "Android System WebView"
    val spanish = Locale.getDefault().language == "es"
    AlertDialog.Builder(this)
      .setTitle(if (spanish) "Actualiza $app" else "Update $app")
      .setMessage(
        if (spanish) "akuse lo usa para mostrarse y la versión de este teléfono es muy vieja. Actualízalo y vuelve a abrir akuse."
        else "akuse needs it to show its pages, and the version on this phone is too old. Update it and open akuse again."
      )
      .setPositiveButton(if (spanish) "Actualizar" else "Update") { _, _ ->
        try {
          startActivity(Intent(Intent.ACTION_VIEW, Uri.parse("market://details?id=$name")))
        } catch (_: ActivityNotFoundException) {
          // a phone without the Play Store
          startActivity(Intent(Intent.ACTION_VIEW, Uri.parse("https://play.google.com/store/apps/details?id=$name")))
        }
      }
      .setOnDismissListener { finish() }
      .show()
  }

  override fun onWebViewCreate(webView: WebView) {
    super.onWebViewCreate(webView)
    webView.addJavascriptInterface(Page(), "android")

    // YouTube looks for WebGPU, and there WebView 138, the last one for Android 9,
    // can crash and close the app
    if (WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT))
      WebViewCompat.addDocumentStartJavaScript(
        webView, "delete Navigator.prototype.gpu", setOf("https://www.youtube-nocookie.com")
      )
  }

  /** What the page can ask for: `window.android` in src/modules/os.ts */
  inner class Page {
    /** on its side and without the system bars; awake while it plays */
    @JavascriptInterface
    fun player(open: Boolean, playing: Boolean) = runOnUiThread {
      inPlayer = open
      requestedOrientation =
        if (open) ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE
        else ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED

      val awake = WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON
      if (playing) window.addFlags(awake) else window.clearFlags(awake)

      val bars = WindowCompat.getInsetsController(window, window.decorView)
      bars.systemBarsBehavior =
        WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
      if (open) bars.hide(Type.systemBars()) else bars.show(Type.systemBars())
      window.decorView.requestApplyInsets()
    }

    /** a WebView does not download what the page makes: Android asks where to put it */
    @JavascriptInterface
    fun save(name: String, text: String) = runOnUiThread {
      val intent = Intent(Intent.ACTION_CREATE_DOCUMENT)
        .addCategory(Intent.CATEGORY_OPENABLE)
        .setType("application/json")
        .putExtra(Intent.EXTRA_TITLE, name)
      launchActivityForResult(intent) { result ->
        val file = result?.data?.data ?: return@launchActivityForResult
        contentResolver.openOutputStream(file)?.use { it.write(text.toByteArray()) }
      }
    }

    /** the version that updater.rs left in the cache; Android asks before installing it */
    @JavascriptInterface
    fun install() = runOnUiThread {
      val update = File(cacheDir, "update.apk")
      val shared = FileProvider.getUriForFile(this@MainActivity, "$packageName.fileprovider", update)
      startActivity(
        Intent(Intent.ACTION_VIEW)
          .setDataAndType(shared, "application/vnd.android.package-archive")
          .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
      )
    }
  }
}
