package com.mesbesn.anchor.ui.screens

import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.Logout
import androidx.compose.material.icons.outlined.Person
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import coil.compose.AsyncImage
import com.mesbesn.anchor.auth.AuthApi
import com.mesbesn.anchor.auth.AuthApiException
import com.mesbesn.anchor.auth.AuthSettings
import com.mesbesn.anchor.data.Entry
import com.mesbesn.anchor.notify.NotificationStatus
import com.mesbesn.anchor.work.WorkRepository
import com.mesbesn.anchor.work.WorkView
import com.mesbesn.anchor.review.Schedule
import com.mesbesn.anchor.sync.SyncManager
import com.mesbesn.anchor.sync.SyncOutcome
import com.mesbesn.anchor.ui.AnchorUiState
import com.mesbesn.anchor.ui.SectionLabel
import com.mesbesn.anchor.ui.theme.Ember
import com.mesbesn.anchor.ui.theme.Gold
import kotlinx.coroutines.launch

/**
 * The dashboard. Entries are ranked by their average rating, so the ones still
 * cutting deepest sit at the top and the settled ones sink.
 */
@Composable
fun ProfileScreen(
    ui: AnchorUiState,
    work: WorkView,
    onOpenWork: () -> Unit,
    roadmaps: List<com.mesbesn.anchor.roadmap.RoadmapView>,
    onOpenRoadmap: () -> Unit,
    ideas: List<com.mesbesn.anchor.data.Idea>,
    now: Long,
    onOpenIdeas: () -> Unit,
    people: com.mesbesn.anchor.people.PeopleView,
    onOpenPeople: () -> Unit,
    goals: com.mesbesn.anchor.goals.GoalsView,
    onOpenGoals: () -> Unit,
    onOpenSettings: () -> Unit,
    pile: List<com.mesbesn.anchor.data.Entry>,
    onOpenPile: () -> Unit,
    onBack: () -> Unit,
) {
    val rated = ui.entries.filter { it.appearances > 0 }
        .sortedBy { it.scoreSum.toFloat() / it.appearances }

    val context = LocalContext.current
    val lifecycleOwner = LocalLifecycleOwner.current
    var exactAlarmsBlocked by remember { mutableStateOf(NotificationStatus.exactAlarmsBlocked(context)) }
    DisposableEffect(lifecycleOwner) {
        val observer = LifecycleEventObserver { _, event ->
            if (event == Lifecycle.Event.ON_RESUME) {
                exactAlarmsBlocked = NotificationStatus.exactAlarmsBlocked(context)
            }
        }
        lifecycleOwner.lifecycle.addObserver(observer)
        onDispose { lifecycleOwner.lifecycle.removeObserver(observer) }
    }

    LazyColumn(
        Modifier
            .fillMaxSize()
            .background(MaterialTheme.colorScheme.background)
            .statusBarsPadding(),
        contentPadding = PaddingValues(horizontal = 20.dp, vertical = 12.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        item {
            Row(verticalAlignment = Alignment.CenterVertically) {
                TextButton(onClick = onBack) {
                    Text("← Back", color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
            }
            Spacer(Modifier.height(8.dp))
            Text(
                "Where things stand",
                fontFamily = FontFamily.Serif,
                fontSize = 30.sp,
                color = MaterialTheme.colorScheme.onBackground,
            )
            Spacer(Modifier.height(20.dp))
        }

        item {
            // Above the account, because it is the thing you came here for on
            // a working day. The profile picture keeps its own tap — that
            // opens the picker — so Work needs a card of its own rather than
            // borrowing the avatar.
            WorkCard(work, onOpenWork)
            Spacer(Modifier.height(12.dp))
            RoadmapCard(roadmaps, onOpenRoadmap)
            Spacer(Modifier.height(12.dp))
            IdeasCard(ideas, now, onOpenIdeas)
            Spacer(Modifier.height(12.dp))
            PeopleCard(people, onOpenPeople)
            Spacer(Modifier.height(12.dp))
            GoalsCard(goals, onOpenGoals)
            Spacer(Modifier.height(12.dp))
            PileCard(pile, onOpenPile)
            Spacer(Modifier.height(28.dp))
        }

        item {
            Text(
                "Settings",
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                modifier = Modifier.clickable(onClick = onOpenSettings),
            )
            Spacer(Modifier.height(20.dp))
            AccountSection()
            Spacer(Modifier.height(28.dp))
        }

        item {
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                Stat("Kept", ui.entries.size.toString(), Modifier.weight(1f))
                Stat("Reviews", ui.state.globalCount.toString(), Modifier.weight(1f))
                Stat("Part of you", ui.retired.size.toString(), Modifier.weight(1f))
            }
            Spacer(Modifier.height(28.dp))
        }

        item {
            SectionLabel("Still cutting deepest")
            Spacer(Modifier.height(4.dp))
            Text(
                "1 means it still hits hard, 3 means it has become part of you.",
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            Spacer(Modifier.height(16.dp))
        }

        if (rated.isEmpty()) {
            item {
                Text(
                    "Nothing rated yet. The chart fills in as lessons come back to you.",
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
        }

        items(rated, key = { it.id }) { entry -> ScoreRow(entry) }

        if (exactAlarmsBlocked) {
            item {
                Spacer(Modifier.height(4.dp))
                Column(
                    Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(16.dp))
                        .background(MaterialTheme.colorScheme.surface)
                        .border(1.dp, MaterialTheme.colorScheme.outlineVariant, RoundedCornerShape(16.dp))
                        .clickable { NotificationStatus.openExactAlarmSettings(context) }
                        .padding(16.dp),
                ) {
                    Text(
                        "Reviews may arrive late",
                        style = MaterialTheme.typography.titleSmall,
                        color = MaterialTheme.colorScheme.onSurface,
                    )
                    Spacer(Modifier.height(4.dp))
                    Text(
                        "Android is allowed to batch the hourly alarm to save battery. " +
                            "Tap to allow Alarms & reminders so timing stays tight.",
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
            }
        }

        item {
            Spacer(Modifier.height(32.dp))
            SectionLabel("How the schedule works")
            Spacer(Modifier.height(10.dp))
            Text(
                buildScheduleExplainer(),
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            Spacer(Modifier.height(40.dp))
        }
    }
}

/**
 * Identity: the picture and email tied to the account signed in on
 * [com.mesbesn.anchor.auth.LoginScreen], plus manual sync/sign-out controls.
 * Nothing here is optional the way sync used to be — signing in already
 * happened before this screen is reachable at all.
 */
@Composable
private fun AccountSection() {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val authSettings = remember { AuthSettings(context) }

    val email by authSettings.email.collectAsState(initial = "")
    val storedPictureUrl by authSettings.pictureUrl.collectAsState(initial = null)
    var pictureUrl by remember { mutableStateOf<String?>(null) }
    LaunchedEffect(storedPictureUrl) { pictureUrl = storedPictureUrl }
    var uploading by remember { mutableStateOf(false) }
    var status by remember { mutableStateOf<String?>(null) }
    var syncing by remember { mutableStateOf(false) }

    val pickImage = rememberLauncherForActivityResult(
        ActivityResultContracts.PickVisualMedia(),
    ) { uri ->
        if (uri == null) return@rememberLauncherForActivityResult
        scope.launch {
            uploading = true
            status = null
            try {
                val auth = authSettings.snapshot()
                val url = AuthApi(auth.serverUrl).uploadProfilePicture(auth.token, context.contentResolver, uri)
                pictureUrl = url
                authSettings.setPictureUrl(url)
            } catch (e: AuthApiException) {
                status = e.message
            } finally {
                uploading = false
            }
        }
    }

    suspend fun runSync() {
        syncing = true
        status = when (val outcome = SyncManager.get(context).syncNow()) {
            is SyncOutcome.NotConfigured -> "Not signed in."
            is SyncOutcome.Success ->
                if (outcome.pushedEntries == 0 && outcome.pushedReviews == 0 && outcome.pulledEntries == 0) {
                    "Already up to date."
                } else {
                    "Synced: sent ${outcome.pushedEntries} entr" +
                        (if (outcome.pushedEntries == 1) "y" else "ies") +
                        ", received ${outcome.pulledEntries}."
                }
            is SyncOutcome.Failed -> outcome.reason
        }
        syncing = false
    }

    SectionLabel("Account")
    Spacer(Modifier.height(12.dp))

    Row(verticalAlignment = Alignment.CenterVertically) {
        Box(
            Modifier
                .size(56.dp)
                .clip(CircleShape)
                .background(MaterialTheme.colorScheme.surfaceVariant)
                .border(1.dp, MaterialTheme.colorScheme.outlineVariant, CircleShape)
                .clickable(enabled = !uploading) {
                    pickImage.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly))
                },
            contentAlignment = Alignment.Center,
        ) {
            when {
                uploading -> CircularProgressIndicator(modifier = Modifier.size(20.dp), strokeWidth = 2.dp)
                pictureUrl != null -> AsyncImage(
                    model = pictureUrl,
                    contentDescription = "Profile picture",
                    contentScale = ContentScale.Crop,
                    modifier = Modifier.fillMaxSize().clip(CircleShape),
                )
                else -> Icon(
                    Icons.Outlined.Person,
                    contentDescription = "Add a profile picture",
                    tint = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
        }
        Spacer(Modifier.width(14.dp))
        Column {
            Text(
                email.ifBlank { "Signed in" },
                style = MaterialTheme.typography.bodyLarge,
                color = MaterialTheme.colorScheme.onSurface,
            )
            Spacer(Modifier.height(2.dp))
            Text(
                "Tap the picture to change it",
                style = MaterialTheme.typography.labelSmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
    }

    Spacer(Modifier.height(16.dp))

    Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
        TextButton(onClick = { scope.launch { runSync() } }, enabled = !syncing) {
            Text(if (syncing) "Syncing…" else "Sync now")
        }
        TextButton(onClick = { scope.launch { authSettings.signOut() } }) {
            Icon(Icons.AutoMirrored.Outlined.Logout, contentDescription = null, modifier = Modifier.size(16.dp))
            Spacer(Modifier.width(6.dp))
            Text("Sign out")
        }
    }

    status?.let {
        Spacer(Modifier.height(8.dp))
        Text(it, style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
    }
}

private fun buildScheduleExplainer(): String {
    val ladder = Schedule.ladder().take(8).joinToString(", ")
    return "One lesson arrives at a time, never more than one per hour, and the " +
        "next one only unlocks once you have rated the last. Reappearances are " +
        "counted in reviews rather than in days: $ladder, and so on, growing by " +
        "half again each round until the twentieth, when the lesson retires."
}

@Composable
private fun Stat(label: String, value: String, modifier: Modifier = Modifier) {
    Column(
        modifier
            .clip(RoundedCornerShape(16.dp))
            .background(MaterialTheme.colorScheme.surface)
            .border(1.dp, MaterialTheme.colorScheme.outlineVariant, RoundedCornerShape(16.dp))
            .padding(vertical = 16.dp, horizontal = 12.dp),
    ) {
        Text(
            value,
            fontFamily = FontFamily.Serif,
            fontSize = 26.sp,
            color = Gold,
        )
        Spacer(Modifier.height(4.dp))
        Text(
            label,
            style = MaterialTheme.typography.labelSmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
    }
}

/** A horizontal bar: shorter and warmer means the lesson still stings. */
@Composable
private fun ScoreRow(entry: Entry) {
    val average = entry.scoreSum.toFloat() / entry.appearances
    val fraction = ((average - 1f) / 2f).coerceIn(0f, 1f)

    Column(Modifier.fillMaxWidth()) {
        Text(
            entry.lesson,
            style = MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.onSurface,
            maxLines = 2,
        )
        Spacer(Modifier.height(8.dp))
        Row(verticalAlignment = Alignment.CenterVertically) {
            Box(
                Modifier
                    .weight(1f)
                    .height(8.dp)
                    .clip(RoundedCornerShape(4.dp))
                    .background(MaterialTheme.colorScheme.surfaceVariant),
            ) {
                Box(
                    Modifier
                        .fillMaxWidth(0.08f + 0.92f * fraction)
                        .height(8.dp)
                        .clip(RoundedCornerShape(4.dp))
                        .background(if (fraction < 0.5f) Ember else Gold),
                )
            }
            Spacer(Modifier.width(12.dp))
            Text(
                String.format("%.1f", average),
                style = MaterialTheme.typography.labelSmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
        Spacer(Modifier.height(14.dp))
    }
}

/**
 * The way in to Work from the phone.
 *
 * It shows the week you are standing in and how much of it has closed, and
 * nothing else — the detail is one tap away and this is a doorway, not a
 * dashboard. Empty is a legitimate state and says so plainly rather than
 * hiding: a week with nothing in it is information.
 */
/**
 * Ideas, reduced to the only question the profile needs to answer: is there
 * anything to sit down to. The list itself says the rest.
 */
/**
 * The pile, from the profile.
 *
 * A count and nothing else, and no badge anywhere on the way in. The pile is
 * deliberately silent: the failure mode of learning from other people is
 * hoarding, and a pile that nagged would be one you emptied carelessly to make
 * it stop.
 */
@Composable
private fun PileCard(
    pile: List<com.mesbesn.anchor.data.Entry>,
    onOpen: () -> Unit,
) {
    Column(
        Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(12.dp))
            .background(MaterialTheme.colorScheme.surface)
            .clickable(onClick = onOpen)
            .padding(16.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            SectionLabel("Pile", Modifier.weight(1f))
            Text(
                "${pile.size}",
                style = MaterialTheme.typography.labelSmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
        Spacer(Modifier.height(12.dp))
        Text(
            if (pile.isEmpty()) "Nothing waiting." else "Written down, not taken on.",
            style = MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
    }
}

/**
 * Goals, from the profile.
 *
 * Two numbers, and neither is a percentage: what is underway, and how many
 * problems are still standing. The second is the one that should make you
 * uncomfortable, which is why it is not hidden behind a tap.
 */
@Composable
private fun GoalsCard(
    goals: com.mesbesn.anchor.goals.GoalsView,
    onOpen: () -> Unit,
) {
    Column(
        Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(12.dp))
            .background(MaterialTheme.colorScheme.surface)
            .clickable(onClick = onOpen)
            .padding(16.dp),
    ) {
        val active = goals.goals.sumOf { it.active.size }
        Row(verticalAlignment = Alignment.CenterVertically) {
            SectionLabel("Goals", Modifier.weight(1f))
            Text(
                "${goals.goals.size}",
                style = MaterialTheme.typography.labelSmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
        Spacer(Modifier.height(12.dp))
        Text(
            when {
                goals.goals.isEmpty() -> "Nothing here yet."
                active == 0 -> "Nothing underway."
                goals.starred.isEmpty() -> "$active underway."
                else -> "$active underway · ${goals.starred.size} problems still standing."
            },
            style = MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
    }
}

/**
 * People, from the profile.
 *
 * The count that matters is not how many people you keep a map of but how
 * many of those maps can actually reach you. A map with no marked line is one
 * you will never be reminded of, and it will sit there being silently useless
 * unless something says so.
 */
@Composable
private fun PeopleCard(
    people: com.mesbesn.anchor.people.PeopleView,
    onOpen: () -> Unit,
) {
    Column(
        Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(12.dp))
            .background(MaterialTheme.colorScheme.surface)
            .clickable(onClick = onOpen)
            .padding(16.dp),
    ) {
        val active = people.active
        Row(verticalAlignment = Alignment.CenterVertically) {
            SectionLabel("People", Modifier.weight(1f))
            Text(
                "${active.size}",
                style = MaterialTheme.typography.labelSmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
        Spacer(Modifier.height(12.dp))

        val silent = active.count { it.reminderCount == 0 }
        Text(
            when {
                active.isEmpty() -> "Nobody here yet."
                silent == 0 -> "One of them comes back to you each day."
                silent == active.size -> "No line marked, so none of them come back to you."
                else -> "$silent with no line marked."
            },
            style = MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
    }
}

@Composable
private fun IdeasCard(
    ideas: List<com.mesbesn.anchor.data.Idea>,
    now: Long,
    onOpen: () -> Unit,
) {
    Column(
        Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(12.dp))
            .background(MaterialTheme.colorScheme.surface)
            .clickable(onClick = onOpen)
            .padding(16.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            SectionLabel("Ideas", Modifier.weight(1f))
            Text(
                "${ideas.size}",
                style = MaterialTheme.typography.labelSmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
        Spacer(Modifier.height(12.dp))

        val ready = ideas.filter { it.availableAt(now) }
        if (ideas.isEmpty()) {
            Text(
                "Nothing here yet.",
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        } else if (ready.isEmpty()) {
            val soonest = ideas.mapNotNull { it.nextAvailableAt }.filter { it > now }.minOrNull()
            Text(
                if (soonest == null) {
                    "Nothing ready."
                } else {
                    "Next " + com.mesbesn.anchor.ideas.IdeaRepository.waitLabel(soonest - now) + "."
                },
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        } else {
            Text(
                if (ready.size == 1) "1 ready to answer for" else "${ready.size} ready to answer for",
                style = MaterialTheme.typography.bodyLarge,
                color = Gold,
            )
            Spacer(Modifier.height(6.dp))
            Text(
                ready.take(3).joinToString(" · ") { it.title },
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
    }
}

/** The long road in one line: what is in progress and how far along it is. */
@Composable
private fun RoadmapCard(roadmaps: List<com.mesbesn.anchor.roadmap.RoadmapView>, onOpen: () -> Unit) {
    Column(
        Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(12.dp))
            .background(MaterialTheme.colorScheme.surface)
            .clickable(onClick = onOpen)
            .padding(16.dp),
    ) {
        SectionLabel("Goals")
        Spacer(Modifier.height(12.dp))
        val view = roadmaps.firstOrNull()
        if (view == null) {
            Text(
                "No roadmap yet.",
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        } else {
            val format = com.mesbesn.anchor.roadmap.RoadmapRepository.Companion::formatHours
            Text(
                "${format(view.doneYouHours)} of ${format(view.youHours)} done",
                style = MaterialTheme.typography.bodyLarge,
                color = MaterialTheme.colorScheme.onSurface,
            )
            Spacer(Modifier.height(6.dp))
            Text(
                if (view.active.isEmpty()) "Nothing in progress." else view.active.joinToString(" · ") { it.title },
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
    }
}

@Composable
private fun WorkCard(work: WorkView, onOpen: () -> Unit) {
    Column(
        Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(12.dp))
            .background(MaterialTheme.colorScheme.surface)
            .clickable(onClick = onOpen)
            .padding(16.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            SectionLabel("Work", Modifier.weight(1f))
            Text(
                WorkRepository.weekLabel(work.monday),
                style = MaterialTheme.typography.labelSmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
        Spacer(Modifier.height(12.dp))

        if (work.total == 0) {
            Text(
                "Nothing placed in this week.",
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        } else {
            Text(
                "${work.cleared} of ${work.total} cleared",
                style = MaterialTheme.typography.bodyLarge,
                color = MaterialTheme.colorScheme.onSurface,
            )
            Spacer(Modifier.height(6.dp))
            Text(
                work.thisWeek.joinToString(" · ") { it.name },
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }

        Spacer(Modifier.height(14.dp))
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            work.days.forEach { day ->
                Box(
                    Modifier
                        .size(if (day.worked) 8.dp else 4.dp)
                        .clip(CircleShape)
                        .background(
                            when {
                                day.worked -> Gold
                                day.isToday -> Gold.copy(alpha = 0.45f)
                                else -> MaterialTheme.colorScheme.outline
                            },
                        ),
                )
            }
        }
    }
}
