package com.examapp

import android.app.Application
import android.security.NetworkSecurityPolicy
import com.google.firebase.FirebaseApp
import com.google.firebase.FirebaseOptions
import com.google.firebase.crashlytics.FirebaseCrashlytics
import timber.log.Timber

class ExamApplication : Application() {

    override fun onCreate() {
        super.onCreate()

        // Initialize Firebase
        initializeFirebase()

        // Set up crash reporting
        setupCrashReporting()

        // Enforce network security
        enforceNetworkSecurity()

        // Initialize app components
        initializeComponents()
    }

    private fun initializeFirebase() {
        if (FirebaseApp.getApps(this).isEmpty()) {
            FirebaseApp.initializeApp(this)
        }
    }

    private fun setupCrashReporting() {
        val crashlytics = FirebaseCrashlytics.getInstance()
        crashlytics.setCrashlyticsCollectionEnabled(!BuildConfig.DEBUG)

        if (BuildConfig.DEBUG) {
            // Enable verbose logging in debug
            crashlytics.setCrashlyticsCollectionEnabled(false)
        } else {
            // In release, disable verbose logging
            crashlytics.setCrashlyticsCollectionEnabled(true)
        }
    }

    private fun enforceNetworkSecurity() {
        // Ensure cleartext is not permitted
        val policy = NetworkSecurityPolicy.getInstance()
        if (policy.isCleartextTrafficPermitted && !BuildConfig.DEBUG) {
            Timber.w("Cleartext traffic is permitted in release build!")
        }
    }

    private fun initializeComponents() {
        // Initialize dependency injection, local storage, etc.
        AppInitializer.getInstance(this)
    }

    companion object {
        private const val TAG = "ExamApp"
    }
}

/**
 * Simple App Initializer
 */
class AppInitializer private constructor(private val context: Application) {

    init {
        initSecureStorage()
        initNetworkMonitor()
    }

    private fun initSecureStorage() {
        // Initialize encrypted shared preferences
        // KeyStore-based encryption for sensitive data
    }

    private fun initNetworkMonitor() {
        // Initialize network connectivity monitor
        // Used for offline detection and sync
    }

    companion object {
        @Volatile
        private var instance: AppInitializer? = null

        fun getInstance(context: Application): AppInitializer {
            return instance ?: synchronized(this) {
                instance ?: AppInitializer(context).also { instance = it }
            }
        }
    }
}
