package com.mesbesn.anchor.notify

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import com.mesbesn.anchor.MainActivity
import com.mesbesn.anchor.R
import com.mesbesn.anchor.data.Entry
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter

/**
 * Review notifications deliberately withhold the quote. All you get is when the
 * lesson was written — enough to reach for it from memory, not enough to read
 * it off the screen. The reveal only happens once you open the app and say you
 * are ready.
 */
object Notifier {

    const val CHANNEL_REVIEW = "review"
    private const val CHANNEL_RETIREMENT = "retirement"

    private const val ID_REVIEW = 1
    private const val ID_RETIREMENT = 2

    const val EXTRA_DESTINATION = "destination"
    const val DESTINATION_REVIEW = "review"
    const val DESTINATION_RETIREMENT = "retirement"

    private val dayFormat = DateTimeFormatter.ofPattern("d MMMM yyyy")

    fun createChannels(context: Context) {
        val manager = context.getSystemService(NotificationManager::class.java)
        manager.createNotificationChannel(
            NotificationChannel(
                CHANNEL_REVIEW,
                "Reviews",
                NotificationManager.IMPORTANCE_HIGH,
            ).apply { description = "One lesson at a time, waiting to be recalled." },
        )
        manager.createNotificationChannel(
            NotificationChannel(
                CHANNEL_RETIREMENT,
                "Retirements",
                NotificationManager.IMPORTANCE_DEFAULT,
            ).apply { description = "When a lesson has become part of you." },
        )
    }

    fun writtenOnLabel(entry: Entry): String =
        Instant.ofEpochMilli(entry.createdAt)
            .atZone(ZoneId.systemDefault())
            .format(dayFormat)

    fun review(context: Context, entry: Entry) {
        val written = writtenOnLabel(entry)

        notify(
            context,
            ID_REVIEW,
            build(
                context,
                channel = CHANNEL_REVIEW,
                title = "A lesson from $written",
                text = "Do you remember it? Open when you are ready.",
                destination = DESTINATION_REVIEW,
            ),
        )
    }

    fun retirement(context: Context, entry: Entry) {
        notify(
            context,
            ID_RETIREMENT,
            build(
                context,
                channel = CHANNEL_RETIREMENT,
                title = "A lesson has become part of you",
                text = "You have carried this one 20 times. Open to close it.",
                destination = DESTINATION_RETIREMENT,
            ),
        )
    }

    /**
     * Is the review reminder currently on screen?
     *
     * A notification can leave without being acted on — swiped away, cleared
     * with everything else, or dropped by the system when the app is
     * reinstalled. The queue does not know that happened: it sees an entry
     * still pending and, quite correctly, refuses to promote another. Without
     * this check that lesson waits in silence until the app is next opened by
     * chance.
     */
    fun reviewShowing(context: Context): Boolean {
        val manager = context.getSystemService(NotificationManager::class.java) ?: return false
        return manager.activeNotifications.any { it.id == ID_REVIEW }
    }

    fun cancelReview(context: Context) {
        NotificationManagerCompat.from(context).cancel(ID_REVIEW)
    }

    private fun build(
        context: Context,
        channel: String,
        title: String,
        text: String,
        destination: String,
    ): Notification {
        val intent = Intent(context, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
            putExtra(EXTRA_DESTINATION, destination)
        }
        val pending = PendingIntent.getActivity(
            context,
            destination.hashCode(),
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
        return NotificationCompat.Builder(context, channel)
            .setSmallIcon(R.drawable.ic_notification)
            .setContentTitle(title)
            .setContentText(text)
            .setContentIntent(pending)
            .setAutoCancel(true)
            .setOngoing(false)
            .build()
    }

    private fun notify(context: Context, id: Int, notification: Notification) {
        val manager = NotificationManagerCompat.from(context)
        if (manager.areNotificationsEnabled()) {
            @Suppress("MissingPermission")
            manager.notify(id, notification)
        }
    }
}
