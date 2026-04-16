package com.examapp.service

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.media.RingtoneManager
import android.os.Build
import android.util.Log
import androidx.core.app.NotificationCompat
import com.examapp.MainActivity
import com.examapp.R
import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage

/**
 * Firebase Cloud Messaging Service
 * Handles push notifications for:
 * - Exam reminders
 * - Exam started/ended notifications
 * - Result published notifications
 * - System announcements
 */
class ExamFirebaseMessagingService : FirebaseMessagingService() {

    companion object {
        private const val TAG = "ExamFCM"
        const val CHANNEL_ID = "exam_notifications"
        const val CHANNEL_NAME = "Notifikasi Ujian"
        const val CHANNEL_DESC = "Notifikasi terkait ujian dan sistem"

        // Notification types
        const val TYPE_EXAM_REMINDER = "exam_reminder"
        const val TYPE_EXAM_STARTED = "exam_started"
        const val TYPE_EXAM_ENDED = "exam_ended"
        const val TYPE_RESULT_PUBLISHED = "result_published"
        const val TYPE_SYSTEM = "system"
    }

    override fun onNewToken(token: String) {
        super.onNewToken(token)
        Log.d(TAG, "New FCM token: $token")
        // Send token to RTDB for this user
        // database.reference.child("fcmTokens").child(userId).setValue(token)
    }

    override fun onMessageReceived(message: RemoteMessage) {
        super.onMessageReceived(message)

        val data = message.data
        val notificationType = data["type"] ?: TYPE_SYSTEM
        val title = data["title"] ?: "UjianKu"
        val body = data["body"] ?: "Anda memiliki notifikasi baru"
        val examId = data["examId"]

        Log.d(TAG, "Message received: type=$notificationType, title=$title")

        // Create and show notification
        showNotification(title, body, notificationType, examId)
    }

    private fun showNotification(
        title: String,
        body: String,
        type: String,
        examId: String?
    ) {
        createNotificationChannel()

        val intent = packageManager.getLaunchIntentForPackage(packageName)?.apply {
            flags = android.content.Intent.FLAG_ACTIVITY_CLEAR_TOP or
                    android.content.Intent.FLAG_ACTIVITY_SINGLE_TOP
            examId?.let { putExtra("examId", it) }
            putExtra("notificationType", type)
        }

        val pendingIntent = PendingIntent.getActivity(
            this, 0, intent,
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
        )

        val defaultSound = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION)

        val notificationBuilder = NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_notification)
            .setContentTitle(title)
            .setContentText(body)
            .setStyle(NotificationCompat.BigTextStyle().bigText(body))
            .setAutoCancel(true)
            .setSound(defaultSound)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setContentIntent(pendingIntent)
            .setVibrate(longArrayOf(0, 300, 200, 300))

        // Add action buttons based on type
        when (type) {
            TYPE_EXAM_REMINDER -> {
                // Add "Buka Ujian" action
                val openIntent = PendingIntent.getActivity(
                    this, 1, intent,
                    PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
                )
                notificationBuilder.addAction(
                    R.drawable.ic_notification,
                    "Buka Ujian",
                    openIntent
                )
            }
        }

        val notificationManager = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        val notificationId = System.currentTimeMillis().toInt()
        notificationManager.notify(notificationId, notificationBuilder.build())
    }

    private fun createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val channel = NotificationChannel(
                CHANNEL_ID,
                CHANNEL_NAME,
                NotificationManager.IMPORTANCE_HIGH
            ).apply {
                description = CHANNEL_DESC
                enableVibration(true)
                enableLights(true)
            }

            val manager = getSystemService(NotificationManager::class.java)
            manager.createNotificationChannel(channel)
        }
    }
}
