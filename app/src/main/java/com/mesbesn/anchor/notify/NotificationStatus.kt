package com.mesbesn.anchor.notify

import android.app.AlarmManager
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat

/**
 * A review notification can be silently swallowed in a few different ways —
 * the OS permission denied, or the "Reviews" channel itself muted from
 * system settings — and [Notifier.notify] has no way to surface that back to
 * the user. This is the one place that answers "would a review notification
 * actually show right now", so the UI can tell the user when it would not.
 */
object NotificationStatus {

    /** True if a posted review notification would not actually be shown. */
    fun notificationsBlocked(context: Context): Boolean {
        val compat = NotificationManagerCompat.from(context)
        if (!compat.areNotificationsEnabled()) return true
        val channel = compat.getNotificationChannelCompat(Notifier.CHANNEL_REVIEW)
        return channel != null && channel.importance == NotificationManagerCompat.IMPORTANCE_NONE
    }

    /** True if the hourly alarm may be delayed by Doze because exact scheduling isn't allowed. */
    fun exactAlarmsBlocked(context: Context): Boolean {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return false
        val manager = ContextCompat.getSystemService(context, AlarmManager::class.java) ?: return true
        return !manager.canScheduleExactAlarms()
    }

    fun openNotificationSettings(context: Context) {
        val intent = Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS)
            .putExtra(Settings.EXTRA_APP_PACKAGE, context.packageName)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        context.startActivity(intent)
    }

    fun openExactAlarmSettings(context: Context) {
        val intent = Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM)
            .setData(Uri.parse("package:${context.packageName}"))
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        context.startActivity(intent)
    }
}
