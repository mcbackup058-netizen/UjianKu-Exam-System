package com.examapp.security

import android.Manifest
import android.annotation.SuppressLint
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.location.Location
import android.location.LocationManager
import android.os.Build
import android.os.Looper
import android.provider.Settings
import androidx.core.content.ContextCompat
import com.google.android.gms.location.*
import com.google.gson.Gson
import kotlinx.coroutines.*
import kotlinx.coroutines.channels.awaitClose
import kotlinx.coroutines.flow.callbackFlow
import timber.log.Timber
import java.util.concurrent.TimeUnit
import kotlin.math.*

/**
 * GPS location verification during exam.
 *
 * Uses FusedLocationProviderClient for continuous tracking and
 * verification against a reference exam location.
 */
class LocationVerifier(private val context: Context) {

    private val fusedClient: FusedLocationProviderClient =
        LocationServices.getFusedLocationProviderClient(context)

    private val gson = Gson()

    /** In-memory location history (most recent last). */
    private val _locationHistory = mutableListOf<ExamLocation>()
    val locationHistory: List<ExamLocation> get() = _locationHistory.toList()

    private var _lastLocation: ExamLocation? = null
    val lastLocation: ExamLocation? get() = _lastLocation

    private var locationCallback: LocationCallback? = null
    private var isTracking = false
    private var trackingJob: Job? = null

    // ------------------------------------------------------------------ //
    //  Public API
    // ------------------------------------------------------------------ //

    /**
     * Request fine + coarse location permission.
     * Returns true if permission is already granted; false if it needs to be requested.
     * The caller (Activity) must launch the actual permission request dialog.
     */
    fun requestLocationAccess(): PermissionStatus {
        val hasFine = ContextCompat.checkSelfPermission(
            context, Manifest.permission.ACCESS_FINE_LOCATION
        ) == PackageManager.PERMISSION_GRANTED

        val hasCoarse = ContextCompat.checkSelfPermission(
            context, Manifest.permission.ACCESS_COARSE_LOCATION
        ) == PackageManager.PERMISSION_GRANTED

        return if (hasFine && hasCoarse) PermissionStatus.GRANTED
        else if (shouldShowRationale()) PermissionStatus.SHOULD_SHOW_RATIONALE
        else PermissionStatus.DENIED
    }

    /**
     * Start continuous GPS tracking. Updates every [intervalMs] (default 60 s).
     * @param examId  optional – stored with each location record for logging.
     * @param intervalMs update interval in milliseconds.
     */
    @SuppressLint("MissingPermission")
    fun startLocationTracking(examId: String? = null, intervalMs: Long = 60_000L) {
        if (isTracking) {
            Timber.w("Location tracking already active")
            return
        }
        if (!hasLocationPermission()) {
            Timber.e("Location permission not granted – cannot start tracking")
            return
        }
        if (!isLocationAvailable()) {
            Timber.e("GPS is disabled – cannot start tracking")
            return
        }

        val request = LocationRequest.Builder(Priority.PRIORITY_HIGH_ACCURACY, intervalMs)
            .setMinUpdateIntervalMillis(intervalMs / 2)
            .setWaitForAccurateLocation(false)
            .build()

        val callback = object : LocationCallback() {
            override fun onLocationResult(result: LocationResult) {
                for (loc in result.locations) {
                    val examLoc = ExamLocation(
                        latitude = loc.latitude,
                        longitude = loc.longitude,
                        accuracy = loc.accuracy,
                        timestamp = loc.time,
                        provider = loc.provider ?: "fused"
                    )
                    _lastLocation = examLoc
                    _locationHistory.add(examLoc)

                    // Keep history bounded (last 200 entries)
                    if (_locationHistory.size > 200) {
                        _locationHistory.removeAt(0)
                    }

                    Timber.d("Location update: $examLoc")

                    // Notify JS layer
                    notifyJsLocationUpdate(examLoc)
                }
            }

            override fun onLocationAvailability(availability: LocationAvailability) {
                if (!availability.isLocationAvailable) {
                    Timber.w("Location became unavailable during tracking")
                    notifyJsLocationError("GPS_UNAVAILABLE")
                }
            }
        }

        locationCallback = callback
        fusedClient.requestLocationUpdates(request, callback, Looper.getMainLooper())
        isTracking = true

        Timber.d("Location tracking started (interval=${intervalMs}ms, examId=$examId)")
    }

    /**
     * Stop continuous GPS tracking.
     */
    fun stopLocationTracking() {
        locationCallback?.let {
            fusedClient.removeLocationUpdates(it)
            Timber.d("Location tracking stopped")
        }
        locationCallback = null
        isTracking = false
        trackingJob?.cancel()
        trackingJob = null
    }

    /**
     * Get the last known location as JSON, or null if unavailable.
     */
    @SuppressLint("MissingPermission")
    fun getCurrentLocation(): String {
        if (!hasLocationPermission()) {
            return gson.toJson(mapOf("error" to "PERMISSION_DENIED"))
        }
        val loc = _lastLocation
        return if (loc != null) gson.toJson(loc)
        else gson.toJson(mapOf("error" to "NO_LOCATION"))
    }

    /**
     * Verify that the user is within [allowedRadiusMeters] of [examLocation].
     *
     * @param examLatitude  exam centre latitude
     * @param examLongitude exam centre longitude
     * @param allowedRadiusMeters  max distance in metres (default 100 m)
     * @return LocationVerificationResult
     */
    fun verifyLocation(
        examLatitude: Double,
        examLongitude: Double,
        allowedRadiusMeters: Float = 100f
    ): LocationVerificationResult {
        val current = _lastLocation
            ?: return LocationVerificationResult(
                isWithinRadius = false,
                distanceMeters = -1f,
                accuracy = -1f,
                status = VerificationStatus.NO_FIX
            )

        val distance = calculateDistance(
            current.latitude, current.longitude,
            examLatitude, examLongitude
        )

        val status = when {
            current.accuracy > 50f -> VerificationStatus.LOW_ACCURACY
            distance > allowedRadiusMeters * 2 -> VerificationStatus.OUT_OF_BOUNDS
            distance > allowedRadiusMeters -> VerificationStatus.BORDERLINE
            else -> VerificationStatus.VERIFIED
        }

        return LocationVerificationResult(
            isWithinRadius = distance <= allowedRadiusMeters,
            distanceMeters = distance,
            accuracy = current.accuracy,
            status = status
        )
    }

    /**
     * Check if GPS/location is enabled on the device.
     */
    fun isLocationAvailable(): Boolean {
        val lm = context.getSystemService(Context.LOCATION_SERVICE) as LocationManager
        return lm.isProviderEnabled(LocationManager.GPS_PROVIDER) ||
                lm.isProviderEnabled(LocationManager.NETWORK_PROVIDER)
    }

    /**
     * Check if a significant location change occurred during the exam.
     * Flags a violation if the user moved more than [thresholdMeters] between
     * consecutive readings.
     */
    fun detectSignificantChange(thresholdMeters: Float = 200f): LocationViolation? {
        if (_locationHistory.size < 2) return null

        val recent = _locationHistory.takeLast(2)
        val prev = recent[0]
        val curr = recent[1]

        val distance = calculateDistance(
            prev.latitude, prev.longitude,
            curr.latitude, curr.longitude
        )

        return if (distance > thresholdMeters) {
            LocationViolation(
                fromLat = prev.latitude,
                fromLng = prev.longitude,
                toLat = curr.latitude,
                toLng = curr.longitude,
                distanceMeters = distance,
                timestamp = curr.timestamp
            )
        } else null
    }

    // ------------------------------------------------------------------ //
    //  Helpers
    // ------------------------------------------------------------------ //

    private fun hasLocationPermission(): Boolean {
        return ContextCompat.checkSelfPermission(
            context, Manifest.permission.ACCESS_FINE_LOCATION
        ) == PackageManager.PERMISSION_GRANTED
    }

    private fun shouldShowRationale(): Boolean {
        // This should be checked from Activity context – we return false here
        // and let MainActivity handle the rationale dialog.
        return false
    }

    /**
     * Haversine distance between two coordinates in metres.
     */
    private fun calculateDistance(
        lat1: Double, lon1: Double,
        lat2: Double, lon2: Double
    ): Float {
        val R = 6_371_000.0 // Earth radius in metres
        val dLat = Math.toRadians(lat2 - lat1)
        val dLon = Math.toRadians(lon2 - lon1)
        val a = sin(dLat / 2).pow(2) +
                cos(Math.toRadians(lat1)) * cos(Math.toRadians(lat2)) *
                sin(dLon / 2).pow(2)
        val c = 2 * atan2(sqrt(a), sqrt(1 - a))
        return (R * c).toFloat()
    }

    private fun notifyJsLocationUpdate(loc: ExamLocation) {
        try {
            val json = gson.toJson(loc)
            webViewJsExecutor?.invoke(
                """window.dispatchEvent(new CustomEvent('locationUpdate',{detail:$json}))"""
            )
        } catch (e: Exception) {
            Timber.e(e, "Failed to notify JS of location update")
        }
    }

    private fun notifyJsLocationError(code: String) {
        try {
            webViewJsExecutor?.invoke(
                """window.dispatchEvent(new CustomEvent('locationError',{detail:{"code":"$code"}}))"""
            )
        } catch (e: Exception) {
            Timber.e(e, "Failed to notify JS of location error")
        }
    }

    // ------------------------------------------------------------------ //
    //  Data classes & enums
    // ------------------------------------------------------------------ //

    data class ExamLocation(
        val latitude: Double,
        val longitude: Double,
        val accuracy: Float,
        val timestamp: Long,
        val provider: String
    )

    data class LocationVerificationResult(
        val isWithinRadius: Boolean,
        val distanceMeters: Float,
        val accuracy: Float,
        val status: VerificationStatus
    )

    data class LocationViolation(
        val fromLat: Double,
        val fromLng: Double,
        val toLat: Double,
        val toLng: Double,
        val distanceMeters: Float,
        val timestamp: Long
    )

    enum class VerificationStatus {
        VERIFIED, LOW_ACCURACY, BORDERLINE, OUT_OF_BOUNDS, NO_FIX
    }

    enum class PermissionStatus {
        GRANTED, DENIED, SHOULD_SHOW_RATIONALE
    }

    companion object {
        /** Callback to execute JavaScript on the WebView. Set from MainActivity. */
        @Volatile
        var webViewJsExecutor: ((String) -> Unit)? = null
    }
}
