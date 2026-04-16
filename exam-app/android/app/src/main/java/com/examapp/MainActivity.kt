package com.examapp

import android.Manifest
import android.annotation.SuppressLint
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.hardware.SensorManager
import android.os.Build
import android.os.Bundle
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import android.view.View
import android.view.WindowManager
import android.webkit.*
import androidx.appcompat.app.AppCompatActivity
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat
import androidx.biometric.BiometricManager
import androidx.biometric.BiometricPrompt
import androidx.core.hardware.fingerprint.FingerprintManagerCompat
import com.examapp.security.*
import com.examapp.service.ExamForegroundService
import com.getcapacitor.BridgeActivity
import kotlinx.coroutines.*
import timber.log.Timber
import java.util.concurrent.Executor

/**
 * MainActivity - Entry point for ExamApp
 *
 * Extends BridgeActivity to support Capacitor plugins.
 * Implements security measures:
 * - Screen capture prevention during exam
 * - Biometric authentication support
 * - Secure WebView configuration
 * - Fullscreen immersive mode during exam
 * - Screen pinning (lock task mode)
 * - GPS location tracking
 * - Device integrity checks
 * - Selfie photo capture
 * - Foreground service for exam lifecycle
 */
class MainActivity : BridgeActivity() {

    private var isExamMode = false
    private var biometricPrompt: BiometricPrompt? = null

    // Security managers
    private lateinit var screenPinningManager: ScreenPinningManager
    private lateinit var locationVerifier: LocationVerifier
    private lateinit var deviceIntegrityChecker: DeviceIntegrityChecker
    private lateinit var photoCaptureHelper: PhotoCaptureHelper

    private val mainScope = CoroutineScope(SupervisorJob() + Dispatchers.Main)

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        // Initialize security managers
        screenPinningManager = ScreenPinningManager(this)
        locationVerifier = LocationVerifier(this)
        deviceIntegrityChecker = DeviceIntegrityChecker(this)
        photoCaptureHelper = PhotoCaptureHelper(this)

        // Wire WebView JS executor so security managers can notify JS
        ScreenPinningManager.webViewJsExecutor = { js ->
            runOnUiThread {
                try { webView?.evaluateJavascript(js, null) }
                catch (e: Exception) { Timber.e(e, "JS exec error (ScreenPinning)") }
            }
        }
        LocationVerifier.webViewJsExecutor = { js ->
            runOnUiThread {
                try { webView?.evaluateJavascript(js, null) }
                catch (e: Exception) { Timber.e(e, "JS exec error (Location)") }
            }
        }

        // Initialize WebView security
        setupSecureWebView()

        // Request necessary permissions
        requestPermissions()

        // Check for biometric support
        checkBiometricSupport()

        Timber.d("MainActivity created successfully")
    }

    /**
     * Configure WebView with security settings
     */
    @SuppressLint("SetJavaScriptEnabled")
    private fun setupSecureWebView() {
        // Access the Capacitor WebView and configure it
        try {
            val webView = this.webView
            webView?.let { wv ->
                val settings = wv.settings

                // Security settings
                settings.javaScriptEnabled = true
                settings.domStorageEnabled = true
                settings.allowFileAccess = false
                settings.allowContentAccess = false
                settings.allowFileAccessFromFileURLs = false
                settings.allowUniversalAccessFromFileURLs = false
                settings.mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
                settings.cacheMode = WebSettings.LOAD_DEFAULT

                // Enable HTTPS only
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    settings.safeBrowsingEnabled = true
                }

                // Disable text selection and long press for security
                webView.setOnLongClickListener { true }

                // WebView client for security handling
                webView.webViewClient = object : WebViewClient() {
                    override fun shouldOverrideUrlLoading(
                        view: WebView?,
                        request: WebResourceRequest?
                    ): Boolean {
                        val url = request?.url.toString()

                        // Only allow https:// and app internal URLs
                        return if (url.startsWith("https://") ||
                                    url.startsWith("capacitor://") ||
                                    url.startsWith("http://localhost")) {
                            false // Allow navigation
                        } else {
                            Timber.w("Blocked external URL: $url")
                            true // Block navigation
                        }
                    }

                    override fun onReceivedSslError(
                        view: WebView?,
                        handler: SslErrorHandler?,
                        error: SslError?
                    ) {
                        // NEVER proceed on SSL errors in production
                        if (BuildConfig.DEBUG) {
                            handler?.proceed()
                        } else {
                            handler?.cancel()
                            Timber.e("SSL Error detected: ${error?.toString()}")
                        }
                    }

                    override fun onReceivedHttpError(
                        view: WebView?,
                        request: WebResourceRequest?,
                        errorResponse: WebResourceResponse?
                    ) {
                        super.onReceivedHttpError(view, request, errorResponse)
                        Timber.w("HTTP Error: ${errorResponse?.statusCode} for ${request?.url}")
                    }
                }

                // JavaScript interface for native bridge
                webView.addJavascriptInterface(NativeBridge(), "NativeBridge")
            }
        } catch (e: Exception) {
            Timber.e(e, "Error setting up WebView")
        }
    }

    /**
     * JavaScript Interface for native-bridge communication
     */
    inner class NativeBridge {

        // ------------------------------------------------------------------ //
        //  Existing methods (kept for backward compatibility)
        // ------------------------------------------------------------------ //

        @JavascriptInterface
        fun enterExamMode() {
            runOnUiThread {
                isExamMode = true
                enableSecureExamMode()
            }
        }

        @JavascriptInterface
        fun exitExamMode() {
            runOnUiThread {
                isExamMode = false
                disableSecureExamMode()
                stopScreenPinning()
            }
        }

        @JavascriptInterface
        fun captureScreenshot(): String {
            // In exam mode, screenshot returns blank/black
            return if (isExamMode) "" else ""
        }

        @JavascriptInterface
        fun getDeviceFingerprint(): String {
            return deviceIntegrityChecker.getDeviceFingerprint()
        }

        @JavascriptInterface
        fun isBiometricAvailable(): Boolean {
            return BiometricManager.from(this@MainActivity)
                .canAuthenticate(BiometricManager.Authenticators.BIOMETRIC_STRONG or
                        BiometricManager.Authenticators.DEVICE_CREDENTIAL) ==
                    BiometricManager.BIOMETRIC_SUCCESS
        }

        // ------------------------------------------------------------------ //
        //  Screen Pinning
        // ------------------------------------------------------------------ //

        @JavascriptInterface
        fun startScreenPinning(): Boolean {
            return runOnUiThreadBlocking {
                screenPinningManager.startScreenPinning()
            }
        }

        @JavascriptInterface
        fun stopScreenPinning() {
            runOnUiThread {
                screenPinningManager.stopScreenPinning()
            }
        }

        @JavascriptInterface
        fun isScreenPinned(): Boolean {
            return screenPinningManager.isScreenPinned()
        }

        // ------------------------------------------------------------------ //
        //  Location
        // ------------------------------------------------------------------ //

        @JavascriptInterface
        fun requestLocationPermission(): Boolean {
            val status = locationVerifier.requestLocationAccess()
            return if (status == LocationVerifier.PermissionStatus.GRANTED) {
                true
            } else {
                // Request the permission from Activity
                ActivityCompat.requestPermissions(
                    this@MainActivity,
                    arrayOf(
                        Manifest.permission.ACCESS_FINE_LOCATION,
                        Manifest.permission.ACCESS_COARSE_LOCATION
                    ),
                    PERMISSION_LOCATION_CODE
                )
                false
            }
        }

        @JavascriptInterface
        fun startLocationTracking(examId: String) {
            mainScope.launch(Dispatchers.Main) {
                locationVerifier.startLocationTracking(examId)
            }
        }

        @JavascriptInterface
        fun stopLocationTracking() {
            locationVerifier.stopLocationTracking()
        }

        @JavascriptInterface
        fun getCurrentLocation(): String {
            return locationVerifier.getCurrentLocation()
        }

        // ------------------------------------------------------------------ //
        //  Device Integrity
        // ------------------------------------------------------------------ //

        @JavascriptInterface
        fun checkDeviceIntegrity(): String {
            return deviceIntegrityChecker.performFullCheckAsJson()
        }

        @JavascriptInterface
        fun getDeviceId(): String {
            return deviceIntegrityChecker.getDeviceFingerprint()
        }

        // ------------------------------------------------------------------ //
        //  Photo Capture
        // ------------------------------------------------------------------ //

        @JavascriptInterface
        fun captureSelfie(): String {
            return runBlocking {
                val initialised = photoCaptureHelper.initialiseCamera()
                if (!initialised) return@runBlocking """{"error":"camera_init_failed"}"""
                val result = photoCaptureHelper.captureSelfie()
                photoCaptureHelper.shutdown()
                result
            }
        }

        // ------------------------------------------------------------------ //
        //  Foreground Service
        // ------------------------------------------------------------------ //

        @JavascriptInterface
        fun startExamService(examId: String, duration: Int) {
            ContextCompat.startForegroundService(
                this@MainActivity,
                ExamForegroundService.startIntent(this@MainActivity, examId, duration)
            )
            Timber.d("ExamForegroundService start requested: examId=$examId, duration=$duration")
        }

        @JavascriptInterface
        fun stopExamService() {
            startService(ExamForegroundService.stopIntent(this@MainActivity))
            Timber.d("ExamForegroundService stop requested")
        }

        // ------------------------------------------------------------------ //
        //  Vibration
        // ------------------------------------------------------------------ //

        @JavascriptInterface
        fun vibrateWarning() {
            try {
                val vibrator = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                    val vm = getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as VibratorManager
                    vm.defaultVibrator
                } else {
                    @Suppress("DEPRECATION")
                    getSystemService(Context.VIBRATOR_SERVICE) as Vibrator
                }

                if (vibrator.hasVibrator()) {
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                        vibrator.vibrate(
                            VibrationEffect.createWaveform(
                                longArrayOf(0, 300, 150, 300, 150, 300),
                                VibrationEffect.DEFAULT_AMPLITUDE
                            )
                        )
                    } else {
                        @Suppress("DEPRECATION")
                        vibrator.vibrate(longArrayOf(0, 300, 150, 300, 150, 300), -1)
                    }
                }
            } catch (e: Exception) {
                Timber.e(e, "Error during vibration warning")
            }
        }
    }

    // ------------------------------------------------------------------ //
    //  Secure exam mode
    // ------------------------------------------------------------------ //

    /**
     * Enable secure exam mode:
     * - Fullscreen immersive
     * - Block screen capture
     * - Block recent apps view
     */
    private fun enableSecureExamMode() {
        // Fullscreen immersive mode
        window.addFlags(
            WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON or
            WindowManager.LayoutParams.FLAG_SECURE
        )

        // Hide system bars
        @Suppress("DEPRECATION")
        window.decorView.systemUiVisibility = (
            View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
            or View.SYSTEM_UI_FLAG_FULLSCREEN
            or View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
            or View.SYSTEM_UI_FLAG_LAYOUT_STABLE
            or View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
            or View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
        )

        Timber.d("Secure exam mode enabled")
    }

    /**
     * Disable secure exam mode
     */
    private fun disableSecureExamMode() {
        window.clearFlags(
            WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON or
            WindowManager.LayoutParams.FLAG_SECURE
        )

        @Suppress("DEPRECATION")
        window.decorView.systemUiVisibility = (
            View.SYSTEM_UI_FLAG_LAYOUT_STABLE
            or View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
        )

        Timber.d("Secure exam mode disabled")
    }

    // ------------------------------------------------------------------ //
    //  Permissions
    // ------------------------------------------------------------------ //

    /**
     * Request runtime permissions
     */
    private fun requestPermissions() {
        val permissions = mutableListOf<String>()

        if (ContextCompat.checkSelfPermission(this, Manifest.permission.CAMERA)
            != PackageManager.PERMISSION_GRANTED) {
            permissions.add(Manifest.permission.CAMERA)
        }

        if (ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_FINE_LOCATION)
            != PackageManager.PERMISSION_GRANTED) {
            permissions.add(Manifest.permission.ACCESS_FINE_LOCATION)
        }

        if (ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_COARSE_LOCATION)
            != PackageManager.PERMISSION_GRANTED) {
            permissions.add(Manifest.permission.ACCESS_COARSE_LOCATION)
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            if (ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS)
                != PackageManager.PERMISSION_GRANTED) {
                permissions.add(Manifest.permission.POST_NOTIFICATIONS)
            }
        }

        if (permissions.isNotEmpty()) {
            ActivityCompat.requestPermissions(
                this,
                permissions.toTypedArray(),
                PERMISSION_REQUEST_CODE
            )
        }
    }

    override fun onRequestPermissionsResult(
        requestCode: Int,
        permissions: Array<out String>,
        grantResults: IntArray
    ) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        when (requestCode) {
            PERMISSION_REQUEST_CODE,
            PERMISSION_CAMERA_CODE,
            PERMISSION_LOCATION_CODE -> {
                val allGranted = grantResults.isNotEmpty() &&
                        grantResults.all { it == PackageManager.PERMISSION_GRANTED }
                if (!allGranted) {
                    Timber.w("Not all permissions granted for requestCode=$requestCode")
                    // Notify JS layer about permission denial
                    try {
                        webView?.evaluateJavascript(
                            """window.dispatchEvent(new CustomEvent('permissionResult',{
                                detail:{granted:false,requestCode:$requestCode}
                            }))""",
                            null
                        )
                    } catch (e: Exception) {
                        Timber.e(e, "Error notifying JS of permission result")
                    }
                } else {
                    // Notify JS layer about permission grant
                    try {
                        webView?.evaluateJavascript(
                            """window.dispatchEvent(new CustomEvent('permissionResult',{
                                detail:{granted:true,requestCode:$requestCode}
                            }))""",
                            null
                        )
                    } catch (e: Exception) {
                        Timber.e(e, "Error notifying JS of permission result")
                    }
                }
            }
        }
    }

    /**
     * Check and prompt for biometric authentication
     */
    private fun checkBiometricSupport() {
        val biometricManager = BiometricManager.from(this)
        when (biometricManager.canAuthenticate(
            BiometricManager.Authenticators.BIOMETRIC_STRONG or
            BiometricManager.Authenticators.DEVICE_CREDENTIAL
        )) {
            BiometricManager.BIOMETRIC_SUCCESS -> {
                Timber.d("Biometric authentication available")
            }
            else -> {
                Timber.d("Biometric authentication not available on this device")
            }
        }
    }

    // ------------------------------------------------------------------ //
    //  Lifecycle
    // ------------------------------------------------------------------ //

    override fun onResume() {
        super.onResume()
        if (isExamMode) {
            enableSecureExamMode()
            screenPinningManager.reapplyPinning()
        }
    }

    override fun onPause() {
        super.onPause()
        // Notify JavaScript when app goes to background during exam
        if (isExamMode) {
            try {
                webView?.evaluateJavascript(
                    "window.dispatchEvent(new Event('examVisibilityChange'))",
                    null
                )
            } catch (e: Exception) {
                Timber.e(e, "Error notifying JS of visibility change")
            }
        }
    }

    override fun onWindowFocusChanged(hasFocus: Boolean) {
        super.onWindowFocusChanged(hasFocus)
        if (isExamMode && !hasFocus) {
            // Notify JS that user left the app during exam
            try {
                webView?.evaluateJavascript(
                    "window.dispatchEvent(new Event('examWindowLostFocus'))",
                    null
                )
            } catch (e: Exception) {
                Timber.e(e, "Error notifying JS of window focus loss")
            }
        }
    }

    override fun onDestroy() {
        super.onDestroy()
        mainScope.cancel()
        photoCaptureHelper.shutdown()
        locationVerifier.stopLocationTracking()
        screenPinningManager.stopScreenPinning()
    }

    // ------------------------------------------------------------------ //
    //  Helpers
    // ------------------------------------------------------------------ //

    /**
     * Run a block on the UI thread and block until result is available.
     * Used for @JavascriptInterface methods that need UI thread access.
     */
    private fun <T> runOnUiThreadBlocking(block: () -> T): T {
        if (isUiThread()) return block()
        val deferred = CompletableDeferred<T>()
        runOnUiThread {
            try {
                deferred.complete(block())
            } catch (e: Exception) {
                deferred.completeExceptionally(e)
            }
        }
        return runBlocking { deferred.await() }
    }

    private fun isUiThread(): Boolean = Thread.currentThread() === mainLooper.thread

    companion object {
        private const val PERMISSION_REQUEST_CODE = 1001
        private const val PERMISSION_CAMERA_CODE = 1002
        private const val PERMISSION_LOCATION_CODE = 1003
        private const val TAG = "MainActivity"
    }
}
