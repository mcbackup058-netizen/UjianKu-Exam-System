package com.examapp.security

import android.annotation.SuppressLint
import android.content.Context
import android.content.pm.ApplicationInfo
import android.content.pm.PackageManager
import android.hardware.Sensor
import android.hardware.SensorManager
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.os.Build
import android.provider.Settings
import com.google.gson.Gson
import timber.log.Timber
import java.io.BufferedReader
import java.io.File
import java.io.InputStreamReader
import java.security.MessageDigest

/**
 * DeviceIntegrityChecker – detects emulators, root, VPN, developer options, etc.
 * Produces a [SecurityReport] with a computed [RiskLevel].
 */
class DeviceIntegrityChecker(private val context: Context) {

    private val gson = Gson()

    // ------------------------------------------------------------------ //
    //  Public API
    // ------------------------------------------------------------------ //

    /**
     * Detect if the app is running on an emulator.
     */
    fun isEmulator(): Boolean {
        return (isEmulatorByBuild()
                || isEmulatorByHardware()
                || isEmulatorBySensors()
                || isEmulatorByQemuProps())
    }

    /**
     * Detect if the device is rooted.
     */
    fun isRooted(): Boolean {
        return (checkRootBinary()
                || checkRootManagementApps()
                || checkRootIndicators())
    }

    /**
     * Check if developer mode (USB debugging) is enabled.
     */
    fun isDeveloperModeEnabled(): Boolean {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.JELLY_BEAN_MR1) {
            Settings.Global.getInt(context.contentResolver, Settings.Global.DEVELOPMENT_SETTINGS_ENABLED, 0) == 1
        } else {
            Settings.Secure.getInt(context.contentResolver, Settings.Secure.DEVELOPMENT_SETTINGS_ENABLED, 0) == 1
        }
    }

    /**
     * Check if a VPN connection is active.
     */
    fun isVPNActive(): Boolean {
        return try {
            val cm = context.getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                val network = cm.activeNetwork ?: return false
                val caps = cm.getNetworkCapabilities(network) ?: return false
                // VPN connections transport type
                caps.hasTransport(NetworkCapabilities.TRANSPORT_VPN)
            } else {
                @Suppress("DEPRECATION")
                cm.getNetworkInfo(ConnectivityManager.TYPE_VPN)?.isConnected == true
            }
        } catch (e: Exception) {
            Timber.e(e, "Error checking VPN status")
            false
        }
    }

    /**
     * Check if the app is debuggable (ApplicationInfo.FLAG_DEBUGGABLE).
     */
    fun isAppDebuggable(): Boolean {
        return try {
            val appInfo = context.packageManager.getApplicationInfo(context.packageName, 0)
            (appInfo.flags and ApplicationInfo.FLAG_DEBUGGABLE) != 0
        } catch (e: Exception) {
            Timber.e(e, "Error checking debuggable flag")
            true // assume worst case
        }
    }

    /**
     * Generate a unique device fingerprint using ANDROID_ID + Build properties,
     * hashed with SHA-256.
     */
    fun getDeviceFingerprint(): String {
        return try {
            val androidId = Settings.Secure.getString(
                context.contentResolver,
                Settings.Secure.ANDROID_ID
            ) ?: "unknown"

            val buildFingerprint = Build.FINGERPRINT
            val serial = getSerialNumber()
            val model = Build.MODEL
            val manufacturer = Build.MANUFACTURER

            val raw = "$androidId|$buildFingerprint|$serial|$model|$manufacturer"
            sha256(raw)
        } catch (e: Exception) {
            Timber.e(e, "Error generating device fingerprint")
            sha256(Build.FINGERPRINT)
        }
    }

    /**
     * Run all checks and return a comprehensive security report.
     */
    fun performFullCheck(): SecurityReport {
        val details = mutableMapOf<String, String>()

        val emulator = isEmulator()
        details["emulator_checks"] = if (emulator) "DETECTED" else "CLEAN"

        val rooted = isRooted()
        details["root_checks"] = if (rooted) "DETECTED" else "CLEAN"

        val vpn = isVPNActive()
        details["vpn_active"] = if (vpn) "YES" else "NO"

        val devMode = isDeveloperModeEnabled()
        details["developer_mode"] = if (devMode) "ENABLED" else "DISABLED"

        val debuggable = isAppDebuggable()
        details["debuggable"] = if (debuggable) "YES" else "NO"

        val fingerprint = getDeviceFingerprint()
        details["device_model"] = "${Build.MANUFACTURER} ${Build.MODEL}"
        details["os_version"] = "Android ${Build.VERSION.RELEASE} (SDK ${Build.VERSION.SDK_INT})"

        val riskLevel = calculateRiskLevel(emulator, rooted, vpn, devMode, debuggable)

        return SecurityReport(
            isEmulator = emulator,
            isRooted = rooted,
            isVPNActive = vpn,
            isDeveloperMode = devMode,
            isDebuggable = debuggable,
            deviceFingerprint = fingerprint,
            riskLevel = riskLevel,
            details = details
        )
    }

    /**
     * Return the full check result as JSON.
     */
    fun performFullCheckAsJson(): String {
        return gson.toJson(performFullCheck())
    }

    // ------------------------------------------------------------------ //
    //  Emulator detection
    // ------------------------------------------------------------------ //

    private fun isEmulatorByBuild(): Boolean {
        val fingerprint = Build.FINGERPRINT.lowercase()
        val model = Build.MODEL.lowercase()
        val manufacturer = Build.MANUFACTURER.lowercase()
        val product = Build.PRODUCT.lowercase()
        val hardware = Build.HARDWARE.lowercase()
        val device = Build.DEVICE.lowercase()
        val board = Build.BOARD.lowercase()

        val indicators = listOf(
            "generic", "emulator", "sdk", "sdk_gphone", "vbox",
            "genymotion", "droid4x", "nox", "bluestacks", "memu"
        )

        val fields = listOf(fingerprint, model, manufacturer, product, hardware, device, board)

        return fields.any { field ->
            indicators.any { indicator -> field.contains(indicator) }
        }
    }

    private fun isEmulatorByHardware(): Boolean {
        val hardware = Build.HARDWARE.lowercase()
        return hardware.contains("goldfish") ||
                hardware.contains("ranchu") ||
                hardware.contains("vbox")
    }

    private fun isEmulatorBySensors(): Boolean {
        return try {
            val sm = context.getSystemService(Context.SENSOR_SERVICE) as SensorManager
            val accel = sm.getDefaultSensor(Sensor.TYPE_ACCELEROMETER)
            accel == null // Real devices always have an accelerometer
        } catch (e: Exception) {
            Timber.e(e, "Error checking emulator sensors")
            false
        }
    }

    private fun isEmulatorByQemuProps(): Boolean {
        return try {
            val props = listOf(
                "ro.hardware", "ro.product.device", "ro.product.model",
                "ro.product.board", "ro.build.display.id"
            )
            props.any { prop ->
                try {
                    val value = getSystemProperty(prop).lowercase()
                    value.contains("goldfish") ||
                            value.contains("ranchu") ||
                            value.contains("qemu")
                } catch (e: Exception) {
                    false
                }
            }
        } catch (e: Exception) {
            Timber.e(e, "Error checking qemu props")
            false
        }
    }

    @SuppressLint("PrivateApi")
    private fun getSystemProperty(prop: String): String {
        return try {
            val systemProperties = Class.forName("android.os.SystemProperties")
            val get = systemProperties.getMethod("get", String::class.java)
            get.invoke(null, prop) as String
        } catch (e: Exception) {
            ""
        }
    }

    // ------------------------------------------------------------------ //
    //  Root detection
    // ------------------------------------------------------------------ //

    private fun checkRootBinary(): Boolean {
        val paths = listOf(
            "/system/bin/su", "/system/xbin/su", "/sbin/su",
            "/system/sd/xbin/su", "/system/bin/failsafe/su",
            "/su/bin/su", "/magisk/.core/bin/su",
            "/data/local/xbin/su", "/data/local/bin/su"
        )
        return paths.any { path -> File(path).exists() }
    }

    private fun checkRootManagementApps(): Boolean {
        val rootApps = listOf(
            "com.koushikdutta.superuser",
            "com.noshufou.android.su",
            "eu.chainfire.supersu",
            "com.topjohnwu.magisk",
            "com.koushikdutta.superuser.dialog",
            "me.weishu.exp",
            "de.robv.android.xposed.installer"
        )
        return rootApps.any { pkg ->
            try {
                context.packageManager.getPackageInfo(pkg, 0)
                true
            } catch (e: PackageManager.NameNotFoundException) {
                false
            }
        }
    }

    private fun checkRootIndicators(): Boolean {
        // Check for "which su" available via PATH
        return try {
            val process = Runtime.getRuntime().exec(arrayOf("which", "su"))
            val reader = BufferedReader(InputStreamReader(process.inputStream))
            val line = reader.readLine()
            reader.close()
            process.waitFor()
            line != null
        } catch (e: Exception) {
            false
        }
    }

    // ------------------------------------------------------------------ //
    //  Helpers
    // ------------------------------------------------------------------ //

    @SuppressLint("HardwareIds")
    private fun getSerialNumber(): String {
        return try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                Build.getSerial()
            } else {
                @Suppress("DEPRECATION")
                Build.SERIAL
            }
        } catch (e: SecurityException) {
            "unknown"
        } catch (e: Exception) {
            "unknown"
        }
    }

    private fun sha256(input: String): String {
        val bytes = MessageDigest.getInstance("SHA-256").digest(input.toByteArray())
        return bytes.joinToString("") { "%02x".format(it) }
    }

    private fun calculateRiskLevel(
        emulator: Boolean,
        rooted: Boolean,
        vpn: Boolean,
        devMode: Boolean,
        debuggable: Boolean
    ): RiskLevel {
        var score = 0
        if (emulator) score += 50
        if (rooted) score += 40
        if (vpn) score += 15
        if (devMode) score += 10
        if (debuggable) score += 20

        return when {
            score >= 60 -> RiskLevel.CRITICAL
            score >= 40 -> RiskLevel.HIGH
            score >= 20 -> RiskLevel.MEDIUM
            else -> RiskLevel.LOW
        }
    }

    // ------------------------------------------------------------------ //
    //  Data classes
    // ------------------------------------------------------------------ //

    data class SecurityReport(
        val isEmulator: Boolean,
        val isRooted: Boolean,
        val isVPNActive: Boolean,
        val isDeveloperMode: Boolean,
        val isDebuggable: Boolean,
        val deviceFingerprint: String,
        val riskLevel: RiskLevel,
        val details: Map<String, String>
    )

    enum class RiskLevel { LOW, MEDIUM, HIGH, CRITICAL }
}
