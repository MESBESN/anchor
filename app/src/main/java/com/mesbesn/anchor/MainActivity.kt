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
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.lifecycle.lifecycleScope
import androidx.lifecycle.viewmodel.compose.viewModel
import com.mesbesn.anchor.notify.Notifier
import com.mesbesn.anchor.review.ReviewEngine
import com.mesbesn.anchor.ui.AnchorApp
import com.mesbesn.anchor.ui.AnchorViewModel
import com.mesbesn.anchor.ui.Routes
import com.mesbesn.anchor.ui.theme.AnchorTheme
import kotlinx.coroutines.launch

class AnchorApplication : Application() {
    override fun onCreate() {
        super.onCreate()
        Notifier.createChannels(this)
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

        setContent {
            AnchorTheme {
                val viewModel: AnchorViewModel = viewModel()
                AnchorApp(viewModel = viewModel, startDestination = startDestination)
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
        // In case an alarm was missed while the app was away.
        lifecycleScope.launch { ReviewEngine.get(applicationContext).advance() }
    }

    private fun destinationFrom(intent: Intent?): String? =
        when (intent?.getStringExtra(Notifier.EXTRA_DESTINATION)) {
            Notifier.DESTINATION_REVIEW -> Routes.REVIEW
            Notifier.DESTINATION_RETIREMENT -> Routes.RETIREMENT
            else -> null
        }
}
