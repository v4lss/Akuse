package com.v4lss.akuse

import android.content.Intent
import android.content.pm.ActivityInfo
import android.graphics.Color
import android.os.Bundle
import android.view.View
import android.view.WindowManager
import android.webkit.JavascriptInterface
import android.webkit.WebView
import androidx.activity.SystemBarStyle
import androidx.activity.enableEdgeToEdge
import androidx.core.content.FileProvider
import androidx.core.graphics.Insets
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsCompat.Type
import androidx.core.view.WindowInsetsControllerCompat
import java.io.File

class MainActivity : TauriActivity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    // the app is always dark: the clock and the battery go in white
    val bars = SystemBarStyle.dark(Color.TRANSPARENT)
    enableEdgeToEdge(bars, bars)
    super.onCreate(savedInstanceState)

    @Suppress("DEPRECATION")
    window.setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE)
    // the page gets shorter with the keyboard, and its styles leave room for the
    // system bars. Before version 144 the WebView does not tell it where they are
    val old = (version.substringBefore('.').toIntOrNull() ?: 0) < 144
    val covered =
      if (old) Type.ime() or Type.systemBars() or Type.displayCutout() else Type.ime()
    val content = findViewById<View>(android.R.id.content)
    ViewCompat.setOnApplyWindowInsetsListener(content) { view, insets ->
      val room = insets.getInsets(covered)
      view.setPadding(room.left, room.top, room.right, room.bottom)
      WindowInsetsCompat.Builder(insets).setInsets(covered, Insets.NONE).build()
    }
  }

  override fun onWebViewCreate(webView: WebView) {
    super.onWebViewCreate(webView)
    webView.addJavascriptInterface(Page(), "android")
  }

  /** What the page can ask for: `window.android` in src/modules/os.ts */
  inner class Page {
    /** on its side and without the system bars; awake while it plays */
    @JavascriptInterface
    fun player(open: Boolean, playing: Boolean) = runOnUiThread {
      requestedOrientation =
        if (open) ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE
        else ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED

      val awake = WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON
      if (playing) window.addFlags(awake) else window.clearFlags(awake)

      val bars = WindowCompat.getInsetsController(window, window.decorView)
      bars.systemBarsBehavior =
        WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
      if (open) bars.hide(Type.systemBars()) else bars.show(Type.systemBars())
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
