package `in`.linkup.mnit.linkup_mnit

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.Message
import android.view.View
import android.view.ViewGroup
import android.webkit.CookieManager
import android.webkit.JavascriptInterface
import android.webkit.PermissionRequest
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import androidx.core.app.ActivityCompat
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import com.google.firebase.messaging.FirebaseMessaging
import io.flutter.embedding.android.FlutterActivity
import org.json.JSONObject
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.MethodCall
import io.flutter.plugin.common.MethodChannel
import io.flutter.plugin.common.StandardMessageCodec
import io.flutter.plugin.platform.PlatformView
import io.flutter.plugin.platform.PlatformViewFactory

class MainActivity : FlutterActivity() {
    companion object {
        private const val CHANNEL_NAME = "in.linkup.mnit/webview"
        private const val VIEW_TYPE = "in.linkup.mnit/app_webview"
        private const val FILE_CHOOSER_REQUEST_CODE = 4201
        private const val AUDIO_PERMISSION_REQUEST_CODE = 4202
        private const val NOTIF_PERMISSION_REQUEST_CODE = 4203
        private const val NOTIF_CHANNEL_ID = "almalink_messages"
        private const val BASE_WEB_ORIGIN = "https://linkup-mnit.vercel.app"
    }

    private var methodChannel: MethodChannel? = null
    private var activeWebView: AlmaLinkWebView? = null
    private var pendingFileCallback: ValueCallback<Array<Uri>>? = null
    private var pendingAudioPermissionRequest: PermissionRequest? = null
    private var nextNotificationId = 1001

    override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
        super.configureFlutterEngine(flutterEngine)
        LinkUpMessagingService.ensureChannel(this)
        LinkUpMessagingService.tokenListener = { freshToken ->
            runOnUiThread {
                val quoted = JSONObject.quote(freshToken)
                activeWebView?.evalJs(
                    "if (window.__onAlmaLinkFcmToken) { window.__onAlmaLinkFcmToken($quoted); }"
                )
            }
        }
        try {
            FirebaseMessaging.getInstance().token.addOnSuccessListener { token ->
                if (!token.isNullOrBlank()) {
                    LinkUpMessagingService.saveToken(applicationContext, token)
                }
            }
        } catch (_: Exception) {
            // Firebase unavailable on devices without Google Play Services.
        }
        val channel = MethodChannel(flutterEngine.dartExecutor.binaryMessenger, CHANNEL_NAME)
        methodChannel = channel
        channel.setMethodCallHandler { call: MethodCall, result: MethodChannel.Result ->
            val view = activeWebView
            when (call.method) {
                "loadUrl" -> {
                    val url = call.argument<String>("url")
                    if (view != null && !url.isNullOrBlank()) {
                        view.load(url)
                        result.success(true)
                    } else {
                        result.success(false)
                    }
                }
                "reload" -> {
                    view?.reload()
                    result.success(view != null)
                }
                "handleBack" -> {
                    result.success(view?.handleBack() ?: false)
                }
                "openExternal" -> {
                    val url = call.argument<String>("url")
                    if (!url.isNullOrBlank()) {
                        result.success(openExternalUrl(url))
                    } else {
                        result.success(false)
                    }
                }
                "evalJs" -> {
                    val script = call.argument<String>("script")
                    if (view != null && script != null) {
                        view.evalJs(script)
                        result.success(true)
                    } else {
                        result.success(false)
                    }
                }
                else -> result.notImplemented()
            }
        }

        flutterEngine
            .platformViewsController
            .registry
            .registerViewFactory(
                VIEW_TYPE,
                AlmaLinkWebViewFactory(this, channel) { created ->
                    activeWebView?.dispose()
                    activeWebView = created
                    intent?.getStringExtra("open_path")?.let { openPath ->
                        val safe = sanitizeOpenPath(openPath)
                        if (safe != null) {
                            created.load("$BASE_WEB_ORIGIN$safe")
                            intent?.removeExtra("open_path")
                        }
                    }
                }
            )
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        val openPath = intent.getStringExtra("open_path") ?: return
        val safe = sanitizeOpenPath(openPath) ?: return
        activeWebView?.load("$BASE_WEB_ORIGIN$safe")
        intent.removeExtra("open_path")
    }

    private fun sanitizeOpenPath(raw: String?): String? {
        val value = raw?.trim() ?: return null
        if (!value.startsWith("/") || value.startsWith("//")) return null
        return value
    }

    private fun ensureNotificationChannel() {
        LinkUpMessagingService.ensureChannel(this)
    }

    internal fun hasNotificationPermission(): Boolean {
        val enabled = NotificationManagerCompat.from(this).areNotificationsEnabled()
        if (!enabled) return false
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            return ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS) ==
                PackageManager.PERMISSION_GRANTED
        }
        return true
    }

    internal fun requestNotificationPermission() {
        ensureNotificationChannel()
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            if (ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS) !=
                PackageManager.PERMISSION_GRANTED
            ) {
                ActivityCompat.requestPermissions(
                    this,
                    arrayOf(Manifest.permission.POST_NOTIFICATIONS),
                    NOTIF_PERMISSION_REQUEST_CODE
                )
            }
        }
    }

    internal fun showLocalNotification(title: String, body: String, path: String?) {
        if (!hasNotificationPermission()) return
        ensureNotificationChannel()
        val safePath = sanitizeOpenPath(path) ?: "/messages"
        val tapIntent = Intent(this, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
            putExtra("open_path", safePath)
        }
        val notifId = nextNotificationId++
        val pendingIntent = PendingIntent.getActivity(
            this,
            notifId,
            tapIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        val notification = NotificationCompat.Builder(this, NOTIF_CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_stat_almalink)
            .setColor(0xFFB85C43.toInt())
            .setContentTitle(title.ifBlank { "LinkUp MNIT" })
            .setContentText(body)
            .setStyle(NotificationCompat.BigTextStyle().bigText(body))
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setAutoCancel(true)
            .setDefaults(NotificationCompat.DEFAULT_ALL)
            .setContentIntent(pendingIntent)
            .build()
        try {
            NotificationManagerCompat.from(this).notify(notifId, notification)
        } catch (_: SecurityException) {
            // Permission revoked between check and notify.
        }
    }

    internal fun launchFileChooser(
        callback: ValueCallback<Array<Uri>>,
        params: WebChromeClient.FileChooserParams?
    ): Boolean {
        pendingFileCallback?.onReceiveValue(null)
        pendingFileCallback = callback

        val acceptTypes = params?.acceptTypes
            ?.map { it.trim() }
            ?.filter { it.isNotEmpty() }
            ?: emptyList()
        val mimeTypes = acceptTypes.filter { it.contains("/") }.distinct()

        val intent = Intent(Intent.ACTION_GET_CONTENT).apply {
            addCategory(Intent.CATEGORY_OPENABLE)
            type = if (mimeTypes.size == 1) mimeTypes[0] else "*/*"
            if (mimeTypes.size > 1) {
                putExtra(Intent.EXTRA_MIME_TYPES, mimeTypes.toTypedArray())
            }
            if (params?.mode == WebChromeClient.FileChooserParams.MODE_OPEN_MULTIPLE) {
                putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true)
            }
        }

        return try {
            @Suppress("DEPRECATION")
            startActivityForResult(
                Intent.createChooser(intent, "Select photo or video"),
                FILE_CHOOSER_REQUEST_CODE
            )
            true
        } catch (_: ActivityNotFoundException) {
            pendingFileCallback?.onReceiveValue(null)
            pendingFileCallback = null
            false
        }
    }

    @Deprecated("Deprecated in Java")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        @Suppress("DEPRECATION")
        super.onActivityResult(requestCode, resultCode, data)
        if (requestCode != FILE_CHOOSER_REQUEST_CODE) return

        val callback = pendingFileCallback ?: return
        pendingFileCallback = null

        if (resultCode != Activity.RESULT_OK || data == null) {
            callback.onReceiveValue(null)
            return
        }

        val clipData = data.clipData
        val uris = if (clipData != null && clipData.itemCount > 0) {
            Array(clipData.itemCount) { i -> clipData.getItemAt(i).uri }
        } else {
            WebChromeClient.FileChooserParams.parseResult(resultCode, data)
        }
        callback.onReceiveValue(uris)
    }

    internal fun openExternalUrl(rawUrl: String): Boolean {
        val uri = try {
            Uri.parse(rawUrl.trim())
        } catch (_: Exception) {
            return false
        }
        val scheme = uri.scheme?.lowercase() ?: return false
        if (scheme !in setOf("http", "https", "mailto", "tel", "sms", "whatsapp")) {
            return false
        }
        val intent = Intent(Intent.ACTION_VIEW, uri).apply {
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        return try {
            startActivity(intent)
            true
        } catch (_: ActivityNotFoundException) {
            false
        }
    }

    override fun onPause() {
        super.onPause()
        CookieManager.getInstance().flush()
    }

    internal fun requestAudioCapture(request: PermissionRequest) {
        if (ContextCompat.checkSelfPermission(this, Manifest.permission.RECORD_AUDIO)
            == PackageManager.PERMISSION_GRANTED
        ) {
            request.grant(arrayOf(PermissionRequest.RESOURCE_AUDIO_CAPTURE))
            return
        }
        pendingAudioPermissionRequest?.deny()
        pendingAudioPermissionRequest = request
        ActivityCompat.requestPermissions(
            this,
            arrayOf(Manifest.permission.RECORD_AUDIO),
            AUDIO_PERMISSION_REQUEST_CODE
        )
    }

    override fun onRequestPermissionsResult(
        requestCode: Int,
        permissions: Array<out String>,
        grantResults: IntArray
    ) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        if (requestCode != AUDIO_PERMISSION_REQUEST_CODE) return
        val pending = pendingAudioPermissionRequest ?: return
        pendingAudioPermissionRequest = null
        val granted = grantResults.isNotEmpty() && grantResults[0] == PackageManager.PERMISSION_GRANTED
        if (granted) {
            pending.grant(arrayOf(PermissionRequest.RESOURCE_AUDIO_CAPTURE))
        } else {
            pending.deny()
        }
    }

    override fun onDestroy() {
        LinkUpMessagingService.tokenListener = null
        pendingFileCallback?.onReceiveValue(null)
        pendingFileCallback = null
        pendingAudioPermissionRequest?.deny()
        pendingAudioPermissionRequest = null
        activeWebView?.dispose()
        activeWebView = null
        super.onDestroy()
    }
}

private class AlmaLinkWebViewFactory(
    private val activity: MainActivity,
    private val channel: MethodChannel,
    private val onCreated: (AlmaLinkWebView) -> Unit
) : PlatformViewFactory(StandardMessageCodec.INSTANCE) {
    override fun create(context: Context, viewId: Int, args: Any?): PlatformView {
        val params = args as? Map<*, *>
        val initialUrl = (params?.get("url") as? String)?.trim()
            ?.takeIf { it.startsWith("https://") || it.startsWith("http://") }
            ?: "https://linkup-mnit.vercel.app"
        val created = AlmaLinkWebView(activity, channel, initialUrl)
        onCreated(created)
        return created
    }
}

@SuppressLint("SetJavaScriptEnabled")
private class AlmaLinkWebView(
    private val activity: MainActivity,
    private val channel: MethodChannel,
    private val initialUrl: String
) : PlatformView {
    private val mainHandler = Handler(Looper.getMainLooper())
    private val allowedOrigin = originOf(initialUrl)
    private val allowedHosts = buildSet {
        Uri.parse(initialUrl).host?.lowercase()?.let { add(it) }
        add("almalink-mnit.onrender.com")
    }

    private var customView: View? = null
    private var customViewCallback: WebChromeClient.CustomViewCallback? = null
    private val webView: WebView = WebView(activity)

    init {
        val cookieManager = CookieManager.getInstance()
        cookieManager.setAcceptCookie(true)
        cookieManager.setAcceptThirdPartyCookies(webView, true)

        webView.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            databaseEnabled = true
            mediaPlaybackRequiresUserGesture = false
            loadWithOverviewMode = true
            useWideViewPort = true
            allowFileAccess = false
            allowContentAccess = true
            setSupportMultipleWindows(true)
            javaScriptCanOpenWindowsAutomatically = false
            setSupportZoom(false)
            mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
            cacheMode = WebSettings.LOAD_DEFAULT
        }

        webView.addJavascriptInterface(NativeBridge(), "AlmaLinkNative")

        webView.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView?, request: WebResourceRequest?): Boolean {
                val req = request ?: return false
                if (!req.isForMainFrame) return false
                val uri = req.url ?: return false
                val scheme = uri.scheme?.lowercase() ?: return true
                val host = uri.host?.lowercase() ?: ""
                if ((scheme == "http" || scheme == "https") && host in allowedHosts) {
                    return false
                }
                activity.openExternalUrl(uri.toString())
                return true
            }

            override fun onPageStarted(view: WebView?, url: String?, favicon: android.graphics.Bitmap?) {
                super.onPageStarted(view, url, favicon)
                notifyFlutter("onPageStarted", mapOf("url" to (url ?: "")))
            }

            override fun onPageFinished(view: WebView?, url: String?) {
                super.onPageFinished(view, url)
                CookieManager.getInstance().flush()
                notifyFlutter("onPageFinished", mapOf("url" to (url ?: "")))
            }

            override fun onReceivedError(
                view: WebView?,
                request: WebResourceRequest?,
                error: WebResourceError?
            ) {
                super.onReceivedError(view, request, error)
                if (request?.isForMainFrame != true || error == null) return
                val desc = error.description?.toString() ?: "Unable to load page"
                if (desc.contains("ERR_ABORTED", ignoreCase = true)) return
                notifyFlutter(
                    "onError",
                    mapOf("code" to error.errorCode, "message" to desc)
                )
            }
        }

        webView.webChromeClient = object : WebChromeClient() {
            override fun onProgressChanged(view: WebView?, newProgress: Int) {
                super.onProgressChanged(view, newProgress)
                notifyFlutter("onProgress", mapOf("progress" to newProgress))
            }

            override fun onPermissionRequest(request: PermissionRequest?) {
                if (request == null) return
                mainHandler.post {
                    val allowed = isAllowedOrigin(request.origin?.toString())
                    val wantsAudio = request.resources?.contains(PermissionRequest.RESOURCE_AUDIO_CAPTURE) == true
                    if (allowed && wantsAudio) {
                        activity.requestAudioCapture(request)
                    } else {
                        request.deny()
                    }
                }
            }

            override fun onShowFileChooser(
                webView: WebView?,
                filePathCallback: ValueCallback<Array<Uri>>?,
                fileChooserParams: FileChooserParams?
            ): Boolean {
                if (filePathCallback == null) return false
                return activity.launchFileChooser(filePathCallback, fileChooserParams)
            }

            override fun onCreateWindow(
                view: WebView?,
                isDialog: Boolean,
                isUserGesture: Boolean,
                resultMsg: Message?
            ): Boolean {
                val transport = resultMsg?.obj as? WebView.WebViewTransport ?: return false
                val tempWebView = WebView(activity)
                tempWebView.webViewClient = object : WebViewClient() {
                    override fun shouldOverrideUrlLoading(v: WebView?, request: WebResourceRequest?): Boolean {
                        val target = request?.url?.toString()
                        if (!target.isNullOrBlank()) {
                            activity.openExternalUrl(target)
                        }
                        v?.destroy()
                        return true
                    }
                }
                transport.webView = tempWebView
                resultMsg.sendToTarget()
                return true
            }

            override fun onShowCustomView(view: View?, callback: CustomViewCallback?) {
                if (view == null) {
                    callback?.onCustomViewHidden()
                    return
                }
                if (customView != null) {
                    hideCustomView()
                }
                customView = view
                customViewCallback = callback
                val decor = activity.window.decorView as FrameLayout
                decor.addView(
                    view,
                    FrameLayout.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT,
                        ViewGroup.LayoutParams.MATCH_PARENT
                    )
                )
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                    activity.window.insetsController?.hide(android.view.WindowInsets.Type.systemBars())
                }
            }

            override fun onHideCustomView() {
                hideCustomView()
            }
        }

        webView.loadUrl(initialUrl)
    }

    private fun hideCustomView() {
        val view = customView ?: return
        val decor = activity.window.decorView as FrameLayout
        decor.removeView(view)
        customView = null
        customViewCallback?.onCustomViewHidden()
        customViewCallback = null
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            activity.window.insetsController?.show(android.view.WindowInsets.Type.systemBars())
        }
    }

    fun load(url: String) {
        webView.loadUrl(url)
    }

    fun reload() {
        webView.reload()
    }

    fun evalJs(script: String) {
        webView.evaluateJavascript(script, null)
    }

    fun handleBack(): Boolean {
        if (customView != null) {
            hideCustomView()
            return true
        }
        if (webView.canGoBack()) {
            webView.goBack()
            return true
        }
        return false
    }

    private fun isAllowedOrigin(url: String?): Boolean {
        if (url.isNullOrBlank() || allowedOrigin == null) return false
        return originOf(url) == allowedOrigin
    }

    private fun originOf(rawUrl: String): String? {
        return try {
            val uri = Uri.parse(rawUrl)
            val scheme = uri.scheme?.lowercase() ?: return null
            val host = uri.host?.lowercase() ?: return null
            val port = when {
                uri.port != -1 -> uri.port
                scheme == "https" -> 443
                scheme == "http" -> 80
                else -> return null
            }
            "$scheme://$host:$port"
        } catch (_: Exception) {
            null
        }
    }

    private fun notifyFlutter(method: String, args: Map<String, Any>) {
        mainHandler.post {
            channel.invokeMethod(method, args)
        }
    }

    inner class NativeBridge {
        @JavascriptInterface
        fun signInWithGoogle() {
            mainHandler.post {
                if (!isAllowedOrigin(webView.url)) return@post
                channel.invokeMethod("onGoogleSignInRequested", null)
            }
        }

        @JavascriptInterface
        fun openExternal(url: String?) {
            if (url.isNullOrBlank()) return
            mainHandler.post {
                if (!isAllowedOrigin(webView.url)) return@post
                activity.openExternalUrl(url)
            }
        }

        @JavascriptInterface
        fun hasNotificationPermission(): Boolean {
            return activity.hasNotificationPermission()
        }

        @JavascriptInterface
        fun requestNotificationPermission() {
            mainHandler.post {
                if (!isAllowedOrigin(webView.url)) return@post
                activity.requestNotificationPermission()
            }
        }

        @JavascriptInterface
        fun showNotification(title: String?, body: String?, path: String?) {
            mainHandler.post {
                if (!isAllowedOrigin(webView.url)) return@post
                activity.showLocalNotification(title ?: "LinkUp MNIT", body ?: "", path)
            }
        }

        @JavascriptInterface
        fun getFcmToken(): String {
            val cached = LinkUpMessagingService.getSavedToken(activity.applicationContext)
            if (cached.isNotBlank()) return cached
            try {
                FirebaseMessaging.getInstance().token.addOnSuccessListener { token ->
                    if (!token.isNullOrBlank()) {
                        LinkUpMessagingService.saveToken(activity.applicationContext, token)
                    }
                }
            } catch (_: Exception) {
                // ignore if Play Services unavailable
            }
            return ""
        }
    }

    override fun getView(): View = webView

    override fun dispose() {
        hideCustomView()
        CookieManager.getInstance().flush()
        webView.stopLoading()
        webView.removeJavascriptInterface("AlmaLinkNative")
        webView.destroy()
    }
}
