package com.mesbesn.anchor

import android.Manifest
import android.app.Application
import android.content.Intent
import android.os.Build
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.lifecycle.lifecycleScope
import androidx.lifecycle.viewmodel.compose.viewModel
import com.mesbesn.anchor.auth.AuthSettings
import com.mesbesn.anchor.auth.LoginScreen
import com.mesbesn.anchor.notify.Notifier
import com.mesbesn.anchor.notify.ReviewWorker
import com.mesbesn.anchor.people.PersonReminderAlarm
import com.mesbesn.anchor.review.ReviewEngine
import com.mesbesn.anchor.settings.AppSettings
import com.mesbesn.anchor.sync.SyncManager
import com.mesbesn.anchor.ui.AnchorApp
import com.mesbesn.anchor.ui.AnchorViewModel
import com.mesbesn.anchor.ui.Routes
import com.mesbesn.anchor.ui.theme.AnchorTheme
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking

class AnchorApplication : Application() {
    override fun onCreate() {
        super.onCreate()
        Notifier.createChannels(this)
        // Re-established on every launch, and by WorkManager itself after a
        // reboot, so the queue keeps advancing even if the alarm is lost.
        ReviewWorker.schedule(this)
        // Armed on every launch as well as after it fires, so a missed alarm
        // costs one day rather than every day after it.
        kotlinx.coroutines.CoroutineScope(kotlinx.coroutines.Dispatchers.IO).launch {
            runCatching { PersonReminderAlarm.scheduleNext(this@AnchorApplication) }
            runCatching { com.mesbesn.anchor.habits.HabitAlarm.scheduleNext(this@AnchorApplication) }
            runCatching { com.mesbesn.anchor.roadmap.MottoAlarm.scheduleNext(this@AnchorApplication) }
            runCatching { com.mesbesn.anchor.calendar.MorningSummaryAlarm.scheduleNext(this@AnchorApplication) }
        }
    }
}

class MainActivity : ComponentActivity() {

    private var startDestination by mutableStateOf<String?>(null)

    private val requestNotifications =
        registerForActivityResult(ActivityResultContracts.RequestPermission()) { }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        startDestination = destinationFrom(intent)

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            requestNotifications.launch(Manifest.permission.POST_NOTIFICATIONS)
        }

        // Read before anything is drawn, so the app does not flash the dark
        // ramp on every cold start in light mode. One small file, read once.
        val settings = AppSettings(applicationContext)
        val firstTheme = runBlocking { settings.theme.first() }

        setContent {
            val choice by settings.theme.collectAsState(initial = firstTheme)
            AnchorTheme(choice = choice) {
                val authSettings = remember { AuthSettings(applicationContext) }
                // Signing in only obtains the credential the website/sync features need —
                // it never gates the local review data itself, which lives in Room either way.
                val loggedIn by authSettings.isLoggedIn.collectAsState(initial = false)
                val serverUrl by authSettings.serverUrl.collectAsState(initial = "")

                if (loggedIn) {
                    val viewModel: AnchorViewModel = viewModel()
                    AnchorApp(
                        viewModel = viewModel,
                        startDestination = startDestination,
                        // Cleared once acted on, so tapping the same widget button
                        // again sets the same value afresh instead of being ignored.
                        onStartHandled = { startDestination = null },
                    )
                } else {
                    LoginScreen(authSettings = authSettings, initialServerUrl = serverUrl)
                }
            }
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        startDestination = destinationFrom(intent)
    }

    override fun onResume() {
        super.onResume()
        // In case an alarm was missed while the app was away — and to pull
        // down anything written elsewhere. Opening the app is the moment you
        // expect it to be current, and nothing else was asking for a sync
        // here: it only ran when this device itself wrote something, so an
        // entry added on the website sat there until you happened to rate.
        lifecycleScope.launch {
            ReviewEngine.get(applicationContext).advance()
            ReviewEngine.get(applicationContext).announcePending()
        }
        SyncManager.get(applicationContext).syncNowAsync()
    }

    private fun destinationFrom(intent: Intent?): String? =
        when (intent?.getStringExtra(Notifier.EXTRA_DESTINATION)) {
            Notifier.DESTINATION_REVIEW -> Routes.REVIEW
            Notifier.DESTINATION_RETIREMENT -> Routes.RETIREMENT
            // The list rather than one idea: several can be ready at once, and
            // the notification collapses them, so it cannot name a single one
            // to open without guessing which was meant.
            Notifier.DESTINATION_IDEAS -> Routes.IDEAS
            Notifier.DESTINATION_GOALS -> Routes.GOALS
            Notifier.DESTINATION_ROADMAP -> Routes.ROADMAP
            Notifier.DESTINATION_PEOPLE -> Routes.PEOPLE
            Notifier.DESTINATION_HABITS -> Routes.HABITS
            Notifier.DESTINATION_MONEY -> Routes.MONEY
            Notifier.DESTINATION_BOOKS -> Routes.BOOKS
            Notifier.DESTINATION_JAR -> Routes.JAR
            Notifier.DESTINATION_CALENDAR -> Routes.CALENDAR
            Notifier.DESTINATION_MONEY_INCOME -> Routes.MONEY_INCOME
            Notifier.DESTINATION_MONEY_SPEND -> Routes.MONEY_SPEND
            else -> null
        }
}
