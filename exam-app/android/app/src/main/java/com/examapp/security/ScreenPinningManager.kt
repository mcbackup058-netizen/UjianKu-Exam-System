package com.examapp.security

import android.app.Activity
import android.app.ActivityManager
import android.app.KeyguardManager
import android.content.Context
import android.os.Build
import android.provider.Settings
import android.view.View
import android.view.WindowManager
import timber.log.Timber

/**
 * ScreenPinningManager - Manages screen pinning / lock task mode for exam mode.
 *
 * Two strategies:
 * 1. Lock Task Mode (device-owner / Capybara approach) – full kiosk
 * 2. Fallback – FLAG_SECURE + SYSTEM_UI_FLAG_IMMERSIVE_STICKY
 */
class ScreenPinningManager(private val activity: Activity) {

    private var isPinned = false
    private var useFallback = false

    // ------------------------------------------------------------------ //
    //  Public API
    // ------------------------------------------------------------------ //

    /**
     * Activate screen pinning. Returns true on success.
     */
    fun startScreenPinning(): Boolean {
        if (isPinned) {
            Timber.w("Screen already pinned")
            return true
        }

        if (!isScreenPinningEnabled()) {
            Timber.w("Screen pinning not available – using fallback")
            useFallback = true
            applyFallbackPinning()
            isPinned = true
            notifyJsPinState(true)
            return true
        }

        return try {
            val am = activity.getSystemService(Context.ACTIVITY_SERVICE) as ActivityManager
            am.lockTask()

            // Hide status & navigation bars, make them transparent
            hideSystemUI()

            isPinned = true
            useFallback = false
            Timber.d("Lock-task mode activated")
            notifyJsPinState(true)
            true
        } catch (e: Exception) {
            Timber.e(e, "lockTask() failed – falling back to FLAG_SECURE")
            useFallback = true
            applyFallbackPinning()
            isPinned = true
            notifyJsPinState(true)
            true
        }
    }

    /**
     * Release screen pinning.
     */
    fun stopScreenPinning() {
        if (!isPinned) return

        if (useFallback) {
            removeFallbackPinning()
        } else {
            try {
                val am = activity.getSystemService(Context.ACTIVITY_SERVICE) as ActivityManager
                am.stopLockTask()
            } catch (e: Exception) {
                Timber.e(e, "stopLockTask() failed")
            }
        }

        showSystemUI()
        isPinned = false
        Timber.d("Screen pinning released")
        notifyJsPinState(false)
    }

    /**
     * Whether the device supports screen pinning at all.
     */
    fun isScreenPinningEnabled(): Boolean {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            try {
                val am = activity.getSystemService(Context.ACTIVITY_SERVICE) as ActivityManager
                // On API 28+ isLockTaskPermitted is the correct check
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                    val isDeviceOwner = am.isLockTaskPermitted(activity.packageName)
                    if (isDeviceOwner) return true
                }
                // Fallback: check the system setting
                Settings.Global.getInt(
                    activity.contentResolver,
                    "lock_to_app_enabled", 0
                ) == 1 || isDeviceOwner()
            } catch (e: Exception) {
                Timber.e(e, "Error checking screen pinning support")
                false
            }
        } else {
            // API 21-25: check via package manager
            isDeviceOwner()
        }
    }

    /**
     * Whether the activity is currently pinned / in lock-task mode.
     */
    fun isScreenPinned(): Boolean {
        return isPinned
    }

    /**
     * Re-apply immersive flags (call from onResume).
     */
    fun reapplyPinning() {
        if (isPinned) {
            if (useFallback) {
                applyFallbackPinning()
            } else {
                hideSystemUI()
            }
        }
    }

    // ------------------------------------------------------------------ //
    //  Internal helpers
    // ------------------------------------------------------------------ //

    private fun isDeviceOwner(): Boolean {
        return try {
            val am = activity.getSystemService(Context.ACTIVITY_SERVICE) as ActivityManager
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                am.isLockTaskPermitted(activity.packageName)
            } else {
                false
            }
        } catch (e: Exception) {
            Timber.e(e, "Error checking device owner")
            false
        }
    }

    /**
     * Full immersive mode – hide both status bar and navigation bar.
     */
    private fun hideSystemUI() {
        activity.window.addFlags(
            WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON
        )
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            // API 30+: WindowInsetsController
            activity.window.setDecorFitsSystemWindows(false)
            val controller = activity.window.insetsController
            controller?.let {
                it.hide(android.view.WindowInsets.Type.statusBars() or
                        android.view.WindowInsets.Type.navigationBars())
                it.systemBarsBehavior =
                    android.view.WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
            }
        } else {
            @Suppress("DEPRECATION")
            activity.window.decorView.systemUiVisibility = (
                View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                        or View.SYSTEM_UI_FLAG_FULLSCREEN
                        or View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                        or View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                        or View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                        or View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                        or View.SYSTEM_UI_FLAG_LOW_PROFILE
                )
        }
    }

    private fun showSystemUI() {
        activity.window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            activity.window.setDecorFitsSystemWindows(true)
            activity.window.insetsController?.show(
                android.view.WindowInsets.Type.statusBars() or
                        android.view.WindowInsets.Type.navigationBars()
            )
        } else {
            @Suppress("DEPRECATION")
            activity.window.decorView.systemUiVisibility = (
                View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                        or View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                )
        }
    }

    /**
     * Fallback when lock-task mode is unavailable – FLAG_SECURE + immersive.
     */
    private fun applyFallbackPinning() {
        activity.window.addFlags(
            WindowManager.LayoutParams.FLAG_SECURE
            or WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON
        )
        hideSystemUI()
        Timber.d("Fallback pinning applied (FLAG_SECURE + immersive)")
    }

    private fun removeFallbackPinning() {
        activity.window.clearFlags(
            WindowManager.LayoutParams.FLAG_SECURE
            or WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON
        )
        Timber.d("Fallback pinning removed")
    }

    /**
     * Notify the JavaScript layer about pin state changes via WebView.
     */
    private fun notifyJsPinState(pinned: Boolean) {
        try {
            val json = """{"pinned":$pinned}"""
            // We use a static reference that MainActivity sets
            webViewJsExecutor?.invoke(
                "window.dispatchEvent(new CustomEvent('screenPinStateChange', {detail: $json}))"
            )
        } catch (e: Exception) {
            Timber.e(e, "Failed to notify JS of pin state change")
        }
    }

    companion object {
        private const val TAG = "ScreenPinning"

        /**
         * Callback to execute JavaScript on the WebView.
         * Set from MainActivity so this class doesn't need a direct WebView reference.
         */
        @Volatile
        var webViewJsExecutor: ((String) -> Unit)? = null
    }
}
