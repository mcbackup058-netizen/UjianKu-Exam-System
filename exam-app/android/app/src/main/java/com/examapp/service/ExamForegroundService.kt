package com.examapp.service

import android.annotation.SuppressLint
import android.app.*
import android.content.Context
import android.content.Intent
import android.os.BatteryManager
import android.os.Build
import android.os.IBinder
import android.os.PowerManager
import androidx.core.app.NotificationCompat
import com.examapp.MainActivity
import com.examapp.R
import com.examapp.security.LocationVerifier
import com.examapp.security.ScreenPinningManager
import com.google.firebase.database.FirebaseDatabase
import kotlinx.coroutines.*
import timber.log.Timber

/**
 * ExamForegroundService – keeps the app alive during an exam.
 *
 * Responsibilities:
 * - Show a persistent notification with an exam timer
 * - Maintain GPS tracking via [LocationVerifier]
 * - Monitor screen pinning state
 * - Hold a wake lock to prevent CPU sleep
 * - Send periodic heartbeats to Firebase RTDB
 */
class ExamForegroundService : Service() {

    private val serviceScope = CoroutineScope(SupervisorJob() + Dispatchers.Main)
    private var heartbeatJob: Job? = null
    private var wakeLock: PowerManager.WakeLock? = null
    private var examId: String? = null
    private var durationSeconds: Int = 0
    private var startTimeMs: Long = 0
    private var isPaused = false
    private var pausedRemainingMs: Long = 0
    private var remainingMs: Long = 0

    // ------------------------------------------------------------------ //
    //  Lifecycle
    // ------------------------------------------------------------------ //

    override fun onCreate() {
        super.onCreate()
        createNotificationChannel()
        Timber.d("ExamForegroundService created")
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            ACTION_START_EXAM -> {
                val id = intent.getStringExtra(EXTRA_EXAM_ID) ?: return START_NOT_STICKY
                val duration = intent.getIntExtra(EXTRA_DURATION, 0)
                startExam(id, duration)
            }
            ACTION_STOP_EXAM -> stopExam()
            ACTION_PAUSE_EXAM -> pauseExam()
            ACTION_RESUME_EXAM -> resumeExam()
            else -> Timber.w("Unknown action: ${intent?.action}")
        }
        return START_STICKY
    }

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onDestroy() {
        super.onDestroy()
        cleanup()
        Timber.d("ExamForegroundService destroyed")
    }

    // ------------------------------------------------------------------ //
    //  Public API (called via Intent)
    // ------------------------------------------------------------------ //

    private fun startExam(examId: String, durationSeconds: Int) {
        if (this.examId != null) {
            Timber.w("Exam already active – ignoring startExam")
            return
        }

        this.examId = examId
        this.durationSeconds = durationSeconds
        this.startTimeMs = System.currentTimeMillis()
        this.remainingMs = durationSeconds * 1000L
        this.isPaused = false

        acquireWakeLock()
        startForeground(NOTIFICATION_ID, buildNotification(remainingMs))
        startHeartbeat()
        startTimerUpdates()

        Timber.d("Exam started: id=$examId, duration=${durationSeconds}s")
    }

    private fun stopExam() {
        Timber.d("Exam stopped: id=$examId")
        cleanup()
        stopForeground(STOP_FOREGROUND_REMOVE)
        stopSelf()
    }

    private fun pauseExam() {
        if (isPaused || examId == null) return
        isPaused = true
        pausedRemainingMs = remainingMs
        heartbeatJob?.cancel()
        Timber.d("Exam paused, remaining=${pausedRemainingMs}ms")
        updateNotification(pausedRemainingMs, paused = true)
    }

    private fun resumeExam() {
        if (!isPaused || examId == null) return
        isPaused = false
        startTimeMs = System.currentTimeMillis()
        remainingMs = pausedRemainingMs
        startHeartbeat()
        Timber.d("Exam resumed, remaining=${remainingMs}ms")
        startTimerUpdates()
    }

    // ------------------------------------------------------------------ //
    //  Heartbeat → Firebase RTDB
    // ------------------------------------------------------------------ //

    private fun startHeartbeat() {
        heartbeatJob?.cancel()
        heartbeatJob = serviceScope.launch {
            while (isActive) {
                sendHeartbeat()
                delay(HEARTBEAT_INTERVAL_MS)
            }
        }
    }

    private fun sendHeartbeat() {
        val id = examId ?: return
        val db = FirebaseDatabase.getInstance()

        // Build heartbeat payload
        val update = mutableMapOf<String, Any>(
            "online" to true,
            "lastHeartbeat" to System.currentTimeMillis(),
            "batteryLevel" to getBatteryLevel()
        )

        // Include location if available
        val loc = LocationVerifier(this).lastLocation
        if (loc != null) {
            update["latitude"] = loc.latitude
            update["longitude"] = loc.longitude
            update["locationAccuracy"] = loc.accuracy.toDouble()
        }

        // Include screen pin state
        update["screenPinned"] = ScreenPinningManager.webViewJsExecutor != null

        db.reference
            .child("examSessions")
            .child(id)
            .child("heartbeat")
            .setValue(update)
            .addOnSuccessListener {
                Timber.d("Heartbeat sent for exam=$id")
            }
            .addOnFailureListener { e ->
                Timber.e(e, "Failed to send heartbeat for exam=$id")
            }
    }

    // ------------------------------------------------------------------ //
    //  Notification / Timer
    // ------------------------------------------------------------------ //

    private var timerJob: Job? = null

    private fun startTimerUpdates() {
        timerJob?.cancel()
        timerJob = serviceScope.launch {
            while (isActive && !isPaused) {
                val elapsed = System.currentTimeMillis() - startTimeMs
                remainingMs = maxOf(0, durationSeconds * 1000L - elapsed)
                updateNotification(remainingMs)

                if (remainingMs <= 0) {
                    Timber.d("Exam timer expired")
                    stopExam()
                    break
                }
                delay(1_000L)
            }
        }
    }

    private fun buildNotification(remaining: Long, paused: Boolean = false): Notification {
        val remainingSecs = (remaining / 1000).toInt()
        val minutes = remainingSecs / 60
        val seconds = remainingSecs % 60
        val timeStr = String.format("%02d:%02d", minutes, seconds)

        val statusText = if (paused) "Dijeda – $timeStr" else "Waktu tersisa: $timeStr"

        val intent = packageManager.getLaunchIntentForPackage(packageName)?.apply {
            flags = Intent.FLAG_ACTIVITY_SINGLE_TOP
            examId?.let { putExtra("examId", it) }
        }

        val pendingIntent = PendingIntent.getActivity(
            this, 0, intent,
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
        )

        return NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_notification)
            .setContentTitle("Ujian Berlangsung")
            .setContentText(statusText)
            .setStyle(NotificationCompat.BigTextStyle().bigText(statusText))
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setOngoing(true)          // Cannot be swiped away
            .setSilent(true)
            .setContentIntent(pendingIntent)
            .setShowWhen(true)
            .setUsesChronometer(false)
            .build()
    }

    private fun updateNotification(remaining: Long, paused: Boolean = false) {
        val notification = buildNotification(remaining, paused)
        val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        nm.notify(NOTIFICATION_ID, notification)
    }

    private fun createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val channel = NotificationChannel(
                CHANNEL_ID,
                CHANNEL_NAME,
                NotificationManager.IMPORTANCE_HIGH
            ).apply {
                description = CHANNEL_DESC
                setShowBadge(false)
                enableVibration(false)
                enableLights(false)
                setSound(null, null)
            }
            val nm = getSystemService(NotificationManager::class.java)
            nm.createNotificationChannel(channel)
        }
    }

    // ------------------------------------------------------------------ //
    //  Wake lock
    // ------------------------------------------------------------------ //

    private fun acquireWakeLock() {
        releaseWakeLock()
        val pm = getSystemService(Context.POWER_SERVICE) as PowerManager
        wakeLock = pm.newWakeLock(
            PowerManager.PARTIAL_WAKE_LOCK,
            "examapp:exam_wake_lock"
        ).apply {
            acquire(WAKE_LOCK_TIMEOUT_MS)
            Timber.d("Wake lock acquired")
        }
    }

    private fun releaseWakeLock() {
        wakeLock?.let {
            if (it.isHeld) {
                it.release()
                Timber.d("Wake lock released")
            }
        }
        wakeLock = null
    }

    // ------------------------------------------------------------------ //
    //  Battery helper
    // ------------------------------------------------------------------ //

    private fun getBatteryLevel(): Int {
        return try {
            val bm = getSystemService(Context.BATTERY_SERVICE) as BatteryManager
            bm.getIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY)
        } catch (e: Exception) {
            Timber.e(e, "Error reading battery level")
            -1
        }
    }

    // ------------------------------------------------------------------ //
    //  Cleanup
    // ------------------------------------------------------------------ //

    private fun cleanup() {
        heartbeatJob?.cancel()
        timerJob?.cancel()
        releaseWakeLock()
        examId = null
    }

    // ------------------------------------------------------------------ //
    //  Companion – static helpers for starting / stopping from Activity
    // ------------------------------------------------------------------ //

    companion object {
        const val CHANNEL_ID = "exam_active"
        const val CHANNEL_NAME = "Ujian Aktif"
        const val CHANNEL_DESC = "Notifikasi persisten selama ujian berlangsung"

        private const val NOTIFICATION_ID = 2001

        const val ACTION_START_EXAM = "com.examapp.action.START_EXAM"
        const val ACTION_STOP_EXAM = "com.examapp.action.STOP_EXAM"
        const val ACTION_PAUSE_EXAM = "com.examapp.action.PAUSE_EXAM"
        const val ACTION_RESUME_EXAM = "com.examapp.action.RESUME_EXAM"

        const val EXTRA_EXAM_ID = "extra_exam_id"
        const val EXTRA_DURATION = "extra_duration"

        private const val HEARTBEAT_INTERVAL_MS = 30_000L // 30 seconds
        private const val WAKE_LOCK_TIMEOUT_MS = 4 * 60 * 60 * 1000L // 4 hours max

        /** Create an Intent to start the exam service. */
        fun startIntent(context: Context, examId: String, durationSeconds: Int): Intent {
            return Intent(context, ExamForegroundService::class.java).apply {
                action = ACTION_START_EXAM
                putExtra(EXTRA_EXAM_ID, examId)
                putExtra(EXTRA_DURATION, durationSeconds)
            }
        }

        fun stopIntent(context: Context): Intent {
            return Intent(context, ExamForegroundService::class.java).apply {
                action = ACTION_STOP_EXAM
            }
        }

        fun pauseIntent(context: Context): Intent {
            return Intent(context, ExamForegroundService::class.java).apply {
                action = ACTION_PAUSE_EXAM
            }
        }

        fun resumeIntent(context: Context): Intent {
            return Intent(context, ExamForegroundService::class.java).apply {
                action = ACTION_RESUME_EXAM
            }
        }
    }
}
