package com.mesbesn.anchor.roadmap

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.getValue
import androidx.compose.runtime.produceState
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.mesbesn.anchor.settings.AppSettings
import com.mesbesn.anchor.ui.LipButton
import com.mesbesn.anchor.ui.theme.AnchorTheme
import com.mesbesn.anchor.ui.theme.QuoteStyle
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking

/**
 * The motto, with nothing else on the screen. The manifest lets it show over
 * the lock screen and light it, gives it a task of its own so closing it goes
 * back to whatever was open, and keeps it out of recents.
 */
class MottoActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        val theme = runBlocking { AppSettings(applicationContext).theme.first() }
        setContent {
            AnchorTheme(choice = theme) {
                val motto by produceState<Motto?>(null) {
                    // Gone since the alarm was set: the plan was removed or its level moved on.
                    value = MottoAlarm.current(applicationContext).also { if (it == null) finish() }
                }
                Column(
                    Modifier
                        .fillMaxSize()
                        .background(MaterialTheme.colorScheme.background)
                        .safeDrawingPadding()
                        .padding(horizontal = 28.dp, vertical = 24.dp),
                ) {
                    Column(
                        Modifier
                            .weight(1f)
                            .fillMaxWidth()
                            .verticalScroll(rememberScrollState()),
                        verticalArrangement = Arrangement.Center,
                    ) {
                        motto?.let {
                            Text(it.sentence, style = QuoteStyle, color = MaterialTheme.colorScheme.onBackground)
                            it.text?.let { text ->
                                Spacer(Modifier.height(20.dp))
                                Text(
                                    text,
                                    style = MaterialTheme.typography.bodyLarge,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                )
                            }
                        }
                    }
                    Spacer(Modifier.height(20.dp))
                    LipButton("Back to my day", onClick = ::finish, modifier = Modifier.fillMaxWidth())
                }
            }
        }
    }
}
