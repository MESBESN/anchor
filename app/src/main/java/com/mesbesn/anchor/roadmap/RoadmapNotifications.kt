package com.mesbesn.anchor.roadmap

import android.content.Context
import com.mesbesn.anchor.notify.Notifier
import com.mesbesn.anchor.work.WorkRepository
import java.time.DayOfWeek
import java.time.LocalDate
import java.time.LocalTime

/**
 * Deadline and pace reminders, checked on the hourly heartbeat.
 *
 * Three kinds, each said once:
 *  - the evening before a category's deadline,
 *  - the day after a deadline passes with the category unfinished,
 *  - a pace summary every Sunday evening.
 *
 * None of them does anything to the plan. A passed deadline is only named;
 * moving it is the shift button's job, and it is yours to press.
 *
 * What has been said is remembered by key in preferences, so the hourly check
 * can run as often as it likes without repeating itself.
 */
object RoadmapNotifications {

    private const val PREFS = "anchor_roadmap_notifications"
    private const val EVENING_HOUR = 19

    suspend fun check(context: Context, now: LocalTime = LocalTime.now()) {
        val views = RoadmapRepository.get(context).snapshot()
        if (views.isEmpty()) return
        val today = LocalDate.parse(WorkRepository.todayLocalDate())
        val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        fun once(key: String, block: () -> Unit) {
            if (prefs.getBoolean(key, false)) return
            block()
            prefs.edit().putBoolean(key, true).apply()
        }

        val evening = now.hour >= EVENING_HOUR
        for (view in views) {
            for (category in view.categories) {
                if (category.finished) continue
                val deadline = category.category.deadline
                if (evening && category.daysLeft == 1L) {
                    once("due:${category.category.clientId}:$deadline") {
                        Notifier.roadmapDeadline(
                            context,
                            title = "${category.title} is due tomorrow",
                            text = "${category.doneCount} of ${category.steps.size} steps done, " +
                                "${RoadmapRepository.formatHours(category.youHours - category.doneYouHours)} left.",
                        )
                    }
                }
                if (category.passed) {
                    once("passed:${category.category.clientId}:$deadline") {
                        Notifier.roadmapDeadline(
                            context,
                            title = "${category.title} passed its deadline",
                            text = "${RoadmapRepository.formatHours(category.youHours - category.doneYouHours)} left. " +
                                "Shift the remaining deadlines on the website if the plan should move.",
                        )
                    }
                }
            }

            if (evening && today.dayOfWeek == DayOfWeek.SUNDAY) {
                once("pace:${view.roadmap.clientId}:$today") {
                    val lines = view.categories.filter { !it.finished }.map { c ->
                        val done = RoadmapRepository.formatHours(c.doneYouHours)
                        val total = RoadmapRepository.formatHours(c.youHours)
                        val pace = when {
                            c.passed -> "deadline passed"
                            c.behindHours > 0.25 -> "behind ${RoadmapRepository.formatHours(c.behindHours)}"
                            else -> "on pace"
                        }
                        "${c.title}: $done/$total, $pace"
                    }
                    if (lines.isNotEmpty()) Notifier.roadmapPace(context, view.roadmap.title, lines)
                }
            }
        }
    }
}
