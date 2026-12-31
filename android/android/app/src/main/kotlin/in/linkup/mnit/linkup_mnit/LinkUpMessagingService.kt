package `in`.linkup.mnit.linkup_mnit

import android.Manifest
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage
import java.util.concurrent.atomic.AtomicInteger

class LinkUpMessagingService : FirebaseMessagingService() {
    companion object {
        const val CHANNEL_ID = "almalink_messages"
        private const val PREFS_NAME = "linkup_fcm"
        private const val KEY_TOKEN = "fcm_token"
        private val notifIdSeq = AtomicInteger(2000)

        @Volatile
        var tokenListener: ((String) -> Unit)? = null

        fun saveToken(context: Context, token: String) {
            if (token.isBlank()) return
            context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
                .edit()
                .putString(KEY_TOKEN, token)
                .apply()
            tokenListener?.invoke(token)
        }

        fun getSavedToken(context: Context): String {
            return context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
                .getString(KEY_TOKEN, "") ?: ""
        }

        fun ensureChannel(context: Context) {
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
            val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager ?: return
            if (manager.getNotificationChannel(CHANNEL_ID) != null) return
            val channel = NotificationChannel(
                CHANNEL_ID,
                "Messages & Broadcasts",
                NotificationManager.IMPORTANCE_HIGH
            ).apply {
                description = "LinkUp MNIT chat messages, groups, voice notes, and broadcasts"
                enableVibration(true)
            }
            manager.createNotificationChannel(channel)
        }

        fun showNotification(context: Context, title: String, body: String, openPath: String?) {
            ensureChannel(context)
            if (!NotificationManagerCompat.from(context).areNotificationsEnabled()) return
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
                ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) !=
                PackageManager.PERMISSION_GRANTED
            ) {
                return
            }
            val safePath = openPath?.trim()?.takeIf { it.startsWith("/") && !it.startsWith("//") } ?: "/messages"
            val tapIntent = Intent(context, MainActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
                putExtra("open_path", safePath)
            }
            val notifId = notifIdSeq.incrementAndGet()
            val pendingIntent = PendingIntent.getActivity(
                context,
                notifId,
                tapIntent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )
            val notification = NotificationCompat.Builder(context, CHANNEL_ID)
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
                NotificationManagerCompat.from(context).notify(notifId, notification)
            } catch (_: SecurityException) {
                // Permission revoked between check and notify.
            }
        }
    }

    override fun onNewToken(token: String) {
        super.onNewToken(token)
        saveToken(applicationContext, token)
    }

    override fun onMessageReceived(remoteMessage: RemoteMessage) {
        super.onMessageReceived(remoteMessage)
        val title = remoteMessage.notification?.title ?: remoteMessage.data["title"] ?: "LinkUp MNIT"
        val body = remoteMessage.notification?.body ?: remoteMessage.data["body"] ?: "You have a new message."
        val openPath = remoteMessage.data["open_path"] ?: "/messages"
        showNotification(applicationContext, title, body, openPath)
    }
}
