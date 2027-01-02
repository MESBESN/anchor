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
    const val CHANNEL_IDEAS = "ideas"
    const val CHANNEL_PEOPLE = "people"
    const val CHANNEL_STARRED = "starred"
    const val CHANNEL_ROADMAP = "roadmap"
    const val CHANNEL_HABITS = "habits"
    const val CHANNEL_MONEY = "money"
    const val CHANNEL_BOOKS = "books"
    const val CHANNEL_JAR = "jar"
    const val CHANNEL_MOTTO = "motto"
    const val CHANNEL_CALENDAR = "calendar"

    private const val ID_REVIEW = 1
    private const val ID_RETIREMENT = 2
    private const val ID_IDEAS = 3
    private const val ID_PEOPLE = 4
    private const val ID_STARRED = 5
    private const val ID_ROADMAP_DEADLINE = 6
    private const val ID_ROADMAP_PACE = 7
    private const val ID_TIMER = 8
    private const val ID_HABIT = 9
    private const val ID_MONEY = 10
    private const val ID_EXAMS = 11
    private const val ID_JAR_PRICE = 12
    private const val ID_MOTTO = 13
    private const val ID_CALENDAR_MORNING = 14

    const val EXTRA_DESTINATION = "destination"
    const val DESTINATION_REVIEW = "review"
    const val DESTINATION_RETIREMENT = "retirement"
    const val DESTINATION_IDEAS = "ideas"
    const val DESTINATION_PEOPLE = "people"
    const val DESTINATION_GOALS = "goals"
    const val DESTINATION_ROADMAP = "roadmap"
    const val DESTINATION_HABITS = "habits"
    const val DESTINATION_MONEY = "money"
    const val DESTINATION_BOOKS = "books"
    const val DESTINATION_JAR = "jar"
    const val DESTINATION_CALENDAR = "calendar"

    // The widget's two buttons open the add screen already set to one side.
    const val DESTINATION_MONEY_INCOME = "money-income"
    const val DESTINATION_MONEY_SPEND = "money-spend"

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
        manager.createNotificationChannel(
            NotificationChannel(
                CHANNEL_IDEAS,
                "Ideas",
                NotificationManager.IMPORTANCE_DEFAULT,
            ).apply { description = "When an idea is ready to be answered for." },
        )
        manager.createNotificationChannel(
            NotificationChannel(
                CHANNEL_BOOKS,
                "Book exams",
                NotificationManager.IMPORTANCE_DEFAULT,
            ).apply { description = "When a finished book's exam comes back round." },
        )
        manager.createNotificationChannel(
            NotificationChannel(
                CHANNEL_PEOPLE,
                "People",
                NotificationManager.IMPORTANCE_DEFAULT,
            ).apply { description = "One thing a day about someone you want to remember." },
        )
        manager.createNotificationChannel(
            NotificationChannel(
                CHANNEL_STARRED,
                "Starred problems",
                NotificationManager.IMPORTANCE_LOW,
            ).apply { description = "Once a week: the problems that beat you." },
        )
        manager.createNotificationChannel(
            NotificationChannel(
                CHANNEL_ROADMAP,
                "Roadmap",
                NotificationManager.IMPORTANCE_DEFAULT,
            ).apply { description = "Roadmap deadlines, the Sunday pace summary, and a timer left running." },
        )
        manager.createNotificationChannel(
            NotificationChannel(
                CHANNEL_HABITS,
                "Habits",
                NotificationManager.IMPORTANCE_HIGH,
            ).apply { description = "A habit at the time you set for it." },
        )
        manager.createNotificationChannel(
            NotificationChannel(
                CHANNEL_MONEY,
                "Money",
                NotificationManager.IMPORTANCE_DEFAULT,
            ).apply { description = "A daily nudge to note cash in and cash out, only on a day you have noted nothing." },
        )
        manager.createNotificationChannel(
            NotificationChannel(
                CHANNEL_JAR,
                "Price drops",
                NotificationManager.IMPORTANCE_DEFAULT,
            ).apply { description = "When the shop lowers the price of one of your Jar goals." },
        )
        manager.createNotificationChannel(
            NotificationChannel(
                CHANNEL_MOTTO,
                "Motto",
                NotificationManager.IMPORTANCE_HIGH,
            ).apply { description = "Your level's motto through the day, when it cannot take the whole screen." },
        )
        manager.createNotificationChannel(
            NotificationChannel(
                CHANNEL_CALENDAR,
                "Morning summary",
                NotificationManager.IMPORTANCE_DEFAULT,
            ).apply { description = "Today's plan from the calendar, once each morning. Nothing on a day with nothing planned." },
        )
    }

    /** The calendar's morning summary: "3 things today", and the hours in one line (expandable). */
    fun calendarMorning(context: Context, title: String, text: String) {
        val notification = NotificationCompat.Builder(context, CHANNEL_CALENDAR)
            .setSmallIcon(R.drawable.ic_notification)
            .setContentTitle(title)
            .setContentText(text)
            .setStyle(NotificationCompat.BigTextStyle().bigText(text.replace(" · ", "\n")))
            .setContentIntent(openIntent(context, DESTINATION_CALENDAR))
            .setAutoCancel(true)
            .build()
        notify(context, ID_CALENDAR_MORNING, notification)
    }

    /** The level's motto, where [com.mesbesn.anchor.roadmap.MottoActivity] may not open. Each replaces the last. */
    fun motto(context: Context, sentence: String, text: String?) {
        val notification = NotificationCompat.Builder(context, CHANNEL_MOTTO)
            .setSmallIcon(R.drawable.ic_notification)
            .setContentTitle(sentence)
            .setContentText(text)
            .setStyle(NotificationCompat.BigTextStyle().bigText(text ?: sentence))
            .setContentIntent(
                PendingIntent.getActivity(
                    context,
                    ID_MOTTO,
                    Intent(context, com.mesbesn.anchor.roadmap.MottoActivity::class.java)
                        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
                    PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
                ),
            )
            .setAutoCancel(true)
            .build()
        notify(context, ID_MOTTO, notification)
    }

    /** A Jar goal got cheaper at the shop. One per goal, so two drops on the same night both show. */
    fun priceDrop(context: Context, goalSyncId: String, title: String, text: String) {
        notify(
            context,
            ID_JAR_PRICE * 100_000 + (goalSyncId.hashCode() and 0xFFFF),
            build(context, channel = CHANNEL_JAR, title = title, text = text, destination = DESTINATION_JAR),
        )
    }

    /** The daily nudge to note money. Skipped on a day that already has an entry; see MoneyReminder. */
    fun money(context: Context, text: String = "Cash in, cash out. Takes ten seconds.") {
        notify(
            context,
            ID_MONEY,
            build(
                context,
                channel = CHANNEL_MONEY,
                title = "Anything to note today?",
                text = text,
                destination = DESTINATION_MONEY,
            ),
        )
    }

    /** A habit at its time of day. One per habit, so two at 07:00 both show. */
    fun habit(context: Context, habitSyncId: String, title: String, note: String?) {
        notify(
            context,
            ID_HABIT * 100_000 + (habitSyncId.hashCode() and 0xFFFF),
            build(context, channel = CHANNEL_HABITS, title = title, text = note ?: "Time for this.", destination = DESTINATION_HABITS),
        )
    }

    /** A category due tomorrow, or one whose deadline has passed. */
    fun roadmapDeadline(context: Context, title: String, text: String) {
        notify(
            context,
            // One per category, so two deadlines on the same evening both show;
            // offset clear of the fixed ids above.
            ID_ROADMAP_DEADLINE * 100_000 + (title.hashCode() and 0xFFFF),
            build(context, channel = CHANNEL_ROADMAP, title = title, text = text, destination = DESTINATION_ROADMAP),
        )
    }

    /** Sunday evening: where each unfinished category stands against its straight line. */
    fun roadmapPace(context: Context, roadmapTitle: String, lines: List<String>) {
        val notification = NotificationCompat.Builder(context, CHANNEL_ROADMAP)
            .setSmallIcon(R.drawable.ic_notification)
            .setContentTitle("This week on $roadmapTitle")
            .setContentText(lines.first())
            .setStyle(NotificationCompat.BigTextStyle().bigText(lines.joinToString("\n")))
            .setContentIntent(openIntent(context, DESTINATION_ROADMAP))
            .setAutoCancel(true)
            .build()
        notify(context, ID_ROADMAP_PACE, notification)
    }

    /**
     * Three hours on one timer with no word. The button keeps it running; doing
     * nothing lets it stop itself at the three-hour mark.
     */
    fun timerStillRunning(context: Context, stepTitle: String) {
        val confirm = PendingIntent.getBroadcast(
            context,
            ID_TIMER,
            Intent(context, com.mesbesn.anchor.roadmap.TimerConfirmReceiver::class.java)
                .setAction(com.mesbesn.anchor.roadmap.TimerCheck.ACTION_CONFIRM),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
        val notification = NotificationCompat.Builder(context, CHANNEL_ROADMAP)
            .setSmallIcon(R.drawable.ic_notification)
            .setContentTitle("Still working on $stepTitle?")
            .setContentText("The timer has run three hours. It pauses itself in 15 minutes.")
            .setContentIntent(openIntent(context, DESTINATION_ROADMAP))
            .addAction(0, "Still working", confirm)
            .setAutoCancel(true)
            .build()
        notify(context, ID_TIMER, notification)
    }

    fun cancelTimerPrompt(context: Context) {
        NotificationManagerCompat.from(context).cancel(ID_TIMER)
    }

    private fun openIntent(context: Context, destination: String): PendingIntent {
        val intent = Intent(context, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
            putExtra(EXTRA_DESTINATION, destination)
        }
        return PendingIntent.getActivity(
            context,
            destination.hashCode(),
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
    }

    /**
     * The weekly starred reminder.
     *
     * It carries a count and not a problem, which makes it the least helpful
     * notification in the app on purpose. Naming one would turn it into a
     * flashcard, and the point is to sit down and produce the proofs cold
     * rather than to recognise a sentence on a lock screen — the same reason
     * a review reminder withholds the quote.
     */
    fun starred(context: Context, count: Int) {
        notify(
            context,
            ID_STARRED,
            build(
                context,
                channel = CHANNEL_STARRED,
                title = if (count == 1) "One problem is waiting" else "$count problems are waiting",
                text = "The ones that beat you. Book closed.",
                destination = DESTINATION_GOALS,
            ),
        )
    }

    /**
     * The one reminder a day about a person.
     *
     * This one carries its sentence, where a review reminder deliberately does
     * not. The two are doing opposite jobs: a review is a test, and showing
     * the lesson on the lock screen would spend the recall before the app was
     * ever opened. There is nothing to recall here. The sentence *is* the
     * reminder, and a notification that made you open an app to find out what
     * it wanted would only be asking for a second tap.
     */
    fun person(context: Context, name: String, sentence: String) {
        notify(
            context,
            ID_PEOPLE,
            build(
                context,
                channel = CHANNEL_PEOPLE,
                title = name,
                text = sentence,
                destination = DESTINATION_PEOPLE,
            ),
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
                sticky = true,
                // The lesson's photo cues the moment without giving the words
                // away, so it is the one thing from the entry shown here.
                picture = com.mesbesn.anchor.photos.EntryPhotos.thumbnail(entry),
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
                picture = com.mesbesn.anchor.photos.EntryPhotos.thumbnail(entry),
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

    /**
     * One notification however many ideas are ready.
     *
     * The review reminder withholds the quote on purpose, and the question is
     * whether the same restraint applies here. It does not: an idea's title is
     * the retrieval cue, not the answer — "Stoicism" gives away nothing about
     * what the ten questions ask. Naming it is what makes the notification
     * worth acting on rather than one more thing to open and find out.
     *
     * Several at once collapse into a single line. This app is against
     * stacking everywhere else — the entry queue holds itself to one an hour —
     * and a shade with six of these in it is a thing to clear, not to answer.
     */
    fun ideasReady(context: Context, titles: List<String>) {
        if (titles.isEmpty()) return
        val heading = if (titles.size == 1) titles.first() else "${titles.size} ideas are ready"
        val text = if (titles.size == 1) {
            "Ten questions, when you have a minute."
        } else {
            titles.take(3).joinToString(", ") + if (titles.size > 3) " and more" else ""
        }
        notify(
            context,
            ID_IDEAS,
            build(
                context,
                channel = CHANNEL_IDEAS,
                title = heading,
                text = text,
                destination = DESTINATION_IDEAS,
            ),
        )
    }

    /** One line per renewal, the way ideas announce themselves. */
    fun examsReady(context: Context, titles: List<String>) {
        if (titles.isEmpty()) return
        notify(
            context,
            ID_EXAMS,
            build(
                context,
                channel = CHANNEL_BOOKS,
                title = if (titles.size == 1) "Exam ready: ${titles.first()}" else "${titles.size} book exams are ready",
                text = if (titles.size == 1) "Ten questions on the book, when you have a minute." else titles.take(3).joinToString(", "),
                destination = DESTINATION_BOOKS,
            ),
        )
    }

    private fun build(
        context: Context,
        channel: String,
        title: String,
        text: String,
        destination: String,
        sticky: Boolean = false,
        picture: android.graphics.Bitmap? = null,
    ): Notification {
        val pending = openIntent(context, destination)
        return NotificationCompat.Builder(context, channel)
            .setSmallIcon(R.drawable.ic_notification)
            .setContentTitle(title)
            .setContentText(text)
            .setContentIntent(pending)
            // A sticky notification stays until the lesson is rated (rating
            // cancels it). Tapping leaves it up, and swiping it away wakes the
            // review receiver, which puts it straight back while a lesson waits.
            .setAutoCancel(!sticky)
            .setOngoing(false)
            .apply {
                if (picture != null) {
                    setLargeIcon(picture)
                    setStyle(
                        NotificationCompat.BigPictureStyle()
                            .bigPicture(picture)
                            .bigLargeIcon(null as android.graphics.Bitmap?),
                    )
                }
                if (sticky) {
                    setDeleteIntent(
                        PendingIntent.getBroadcast(
                            context,
                            ID_REVIEW,
                            Intent(context, ReviewAlarmReceiver::class.java),
                            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
                        ),
                    )
                }
            }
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
