package com.mesbesn.anchor.ui.screens

import androidx.compose.animation.animateContentSize
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.KeyboardArrowDown
import androidx.compose.material.icons.rounded.KeyboardArrowRight
import androidx.compose.material.icons.rounded.KeyboardArrowUp
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import com.mesbesn.anchor.data.Routine
import com.mesbesn.anchor.habits.HabitView
import com.mesbesn.anchor.habits.RoutineItemKind
import com.mesbesn.anchor.habits.RoutineLineView
import com.mesbesn.anchor.habits.RoutineMath
import com.mesbesn.anchor.habits.RoutineRepository
import com.mesbesn.anchor.habits.RoutineTime
import com.mesbesn.anchor.habits.RoutineView
import com.mesbesn.anchor.habits.isValidTime
import com.mesbesn.anchor.ui.AnchorCard
import com.mesbesn.anchor.ui.AnchorField
import com.mesbesn.anchor.ui.Buzz
import com.mesbesn.anchor.ui.Confetti
import com.mesbesn.anchor.ui.LipButton
import com.mesbesn.anchor.ui.SectionLabel
import com.mesbesn.anchor.ui.SelectChip
import com.mesbesn.anchor.ui.rememberBuzz
import com.mesbesn.anchor.ui.theme.Gold
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.launch

// Routines on the Habits page: a section of one-line rows at the top, each
// opening its checklist full screen. Self-contained (it reads the repository
// itself) so the shared app scaffolding needs no new wiring.

/** The routines as a state, with today's view; shared by the section and the checklist. */
@Composable
internal fun rememberRoutines(): List<RoutineView> {
    val context = LocalContext.current
    val flow: Flow<List<RoutineView>> = remember(context) { RoutineRepository.get(context).routines() }
    val routines by flow.collectAsState(initial = emptyList())
    return routines
}

/** The Routines section's header: the label and a quiet "New". */
@Composable
internal fun RoutinesHeader(onNew: () -> Unit, modifier: Modifier = Modifier) {
    Row(modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
        SectionLabel("Routines", Modifier.weight(1f))
        Text(
            "+ New",
            style = MaterialTheme.typography.labelLarge,
            color = Gold,
            modifier = Modifier
                .clip(RoundedCornerShape(10.dp))
                .clickable(onClick = onNew)
                .padding(horizontal = 10.dp, vertical = 6.dp),
        )
    }
}

/** One routine, one line: its flame and streak, its name, what is left. */
@Composable
internal fun RoutineRow(routine: RoutineView, onOpen: () -> Unit, modifier: Modifier = Modifier) {
    AnchorCard(modifier.animateContentSize(), onClick = onOpen, padding = 12.dp) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Box(
                Modifier
                    .size(46.dp)
                    .clip(CircleShape)
                    .background(MaterialTheme.colorScheme.surfaceVariant),
                contentAlignment = Alignment.Center,
            ) {
                StreakFlame(routine.streak, lit = routine.doneToday, size = 30.dp)
            }
            Spacer(Modifier.size(12.dp))
            Column(Modifier.weight(1f)) {
                Text(
                    routine.name,
                    style = MaterialTheme.typography.titleMedium,
                    color = if (routine.archived) MaterialTheme.colorScheme.onSurfaceVariant else MaterialTheme.colorScheme.onSurface,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
                Text(
                    buildString {
                        append(routine.time.label)
                        routine.remindAt?.let { append(" · $it") }
                        if (routine.streak > 0) append(" · ${routine.streak} day${if (routine.streak == 1) "" else "s"}")
                        if (routine.archived) append(" · stopped")
                    },
                    style = MaterialTheme.typography.labelMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    maxLines = 1,
                )
            }
            Spacer(Modifier.size(8.dp))
            Text(
                RoutineMath.leftLabel(routine.left, routine.total),
                style = MaterialTheme.typography.labelMedium,
                color = if (routine.doneToday) Gold else MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
    }
}

/** Naming a new routine; it then opens straight into editing. */
@Composable
internal fun NewRoutineDialog(onDismiss: () -> Unit, onCreate: (String, RoutineTime) -> Unit) {
    var name by remember { mutableStateOf("") }
    var time by remember { mutableStateOf(RoutineTime.MORNING) }
    Dialog(onDismissRequest = onDismiss) {
        Column(
            Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(28.dp))
                .background(MaterialTheme.colorScheme.surface)
                .padding(24.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            Text("New routine", style = MaterialTheme.typography.titleLarge, color = MaterialTheme.colorScheme.onSurface)
            Spacer(Modifier.height(16.dp))
            AnchorField(name, { name = it.take(80) }, placeholder = "Morning")
            Spacer(Modifier.height(12.dp))
            TimeChips(time) { time = it }
            Spacer(Modifier.height(16.dp))
            LipButton(
                "Create",
                onClick = { onCreate(name.trim(), time) },
                enabled = name.isNotBlank(),
                buzz = Buzz.Confirm,
                modifier = Modifier.fillMaxWidth(),
            )
            TextButton(onClick = onDismiss, modifier = Modifier.padding(top = 4.dp)) { Text("Cancel") }
        }
    }
}

@Composable
private fun TimeChips(time: RoutineTime, onPick: (RoutineTime) -> Unit) {
    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        RoutineTime.entries.forEach { t -> SelectChip(t.label, selected = t == time, onClick = { onPick(t) }) }
    }
}

/**
 * A routine's checklist, full screen. Tick steps and habits; a nested
 * routine opens in place. "Edit" turns the same list into its editor.
 */
@Composable
internal fun RoutineSheet(
    startId: String,
    routines: List<RoutineView>,
    habits: List<HabitView>,
    startEditing: Boolean,
    onClose: () -> Unit,
) {
    val context = LocalContext.current
    val repo = remember(context) { RoutineRepository.get(context) }
    val scope = rememberCoroutineScope()
    val buzz = rememberBuzz()
    val trail = remember { mutableStateListOf(startId) }
    var editing by remember { mutableStateOf(startEditing) }
    var celebrate by remember { mutableIntStateOf(0) }
    val routine = routines.firstOrNull { it.syncId == trail.last() }

    fun back() {
        if (trail.size > 1) trail.removeAt(trail.lastIndex) else onClose()
    }

    Dialog(
        onDismissRequest = ::back,
        properties = DialogProperties(usePlatformDefaultWidth = false, decorFitsSystemWindows = false),
    ) {
        Box(
            Modifier
                .fillMaxSize()
                .background(MaterialTheme.colorScheme.background)
                .statusBarsPadding()
                .navigationBarsPadding()
                .imePadding(),
        ) {
            if (routine == null) {
                LaunchedEffect(Unit) { onClose() }
                return@Box
            }
            // The whole routine done: one burst, the moment it happens.
            var wasDone by remember(routine.syncId) { mutableStateOf(routine.doneToday) }
            LaunchedEffect(routine.doneToday) {
                if (routine.doneToday && !wasDone) {
                    buzz(Buzz.Confirm)
                    if (RoutineMath.isMilestone(routine.streak)) celebrate++
                }
                wasDone = routine.doneToday
            }

            LazyColumn(
                Modifier.fillMaxSize(),
                contentPadding = androidx.compose.foundation.layout.PaddingValues(20.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                item(key = "head") {
                    Column(Modifier.fillMaxWidth()) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Box(
                                Modifier.size(44.dp).clip(CircleShape).clickable(onClick = ::back),
                                contentAlignment = Alignment.Center,
                            ) {
                                Icon(Icons.Rounded.Close, contentDescription = if (trail.size > 1) "Back" else "Close")
                            }
                            Spacer(Modifier.weight(1f))
                            Text(
                                if (editing) "Done" else "Edit",
                                style = MaterialTheme.typography.labelLarge,
                                color = Gold,
                                modifier = Modifier
                                    .clip(RoundedCornerShape(10.dp))
                                    .clickable { editing = !editing }
                                    .padding(horizontal = 12.dp, vertical = 8.dp),
                            )
                        }
                        Column(Modifier.fillMaxWidth().padding(vertical = 12.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                            StreakFlame(routine.streak, lit = routine.doneToday, size = 84.dp)
                            Spacer(Modifier.height(6.dp))
                            StreakBadge(
                                routine.streak,
                                lit = routine.doneToday,
                                style = MaterialTheme.typography.titleLarge,
                                color = if (routine.doneToday) Gold else MaterialTheme.colorScheme.onSurfaceVariant,
                                showFlame = false,
                            )
                            Text(
                                routine.name,
                                style = MaterialTheme.typography.headlineMedium,
                                color = MaterialTheme.colorScheme.onBackground,
                                textAlign = TextAlign.Center,
                            )
                            Text(
                                "${routine.time.label} · ${RoutineMath.leftLabel(routine.left, routine.total)}",
                                style = MaterialTheme.typography.bodyMedium,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                        }
                    }
                }

                if (editing) {
                    item(key = "editor") {
                        RoutineEditor(routine, onDelete = {
                            scope.launch { repo.delete(routine.syncId) }
                            back()
                        })
                    }
                }

                itemsIndexed(routine.lines, key = { _, line -> line.syncId }) { index, line ->
                    RoutineLineRow(
                        line = line,
                        editing = editing,
                        onTick = { done -> scope.launch { repo.tick(line, done) } },
                        onOpen = { line.childSyncId?.let { trail.add(it); editing = false } },
                        onRename = { title -> scope.launch { repo.renameStep(line.syncId, title) } },
                        onRemove = { scope.launch { repo.removeLine(line.syncId) } },
                        onMoveUp = if (index > 0) {
                            { scope.launch { repo.reorderLines(routine.lines.map { it.syncId }.moved(index, index - 1)) } }
                        } else null,
                        onMoveDown = if (index < routine.lines.lastIndex) {
                            { scope.launch { repo.reorderLines(routine.lines.map { it.syncId }.moved(index, index + 1)) } }
                        } else null,
                        modifier = Modifier.animateItem(),
                    )
                }

                if (routine.lines.isEmpty() && !editing) {
                    item(key = "empty") {
                        Text(
                            "Nothing in it yet. Tap Edit to add steps, habits or other routines.",
                            style = MaterialTheme.typography.bodyMedium,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            textAlign = TextAlign.Center,
                            modifier = Modifier.fillMaxWidth().padding(24.dp),
                        )
                    }
                }

                if (editing) {
                    item(key = "adders") { LineAdders(routine, habits) }
                }
            }
            Confetti(celebrate, Modifier.fillMaxSize())
        }
    }
}

/** One line of the checklist: a soft tick, the title, its own small streak. */
@Composable
private fun RoutineLineRow(
    line: RoutineLineView,
    editing: Boolean,
    onTick: (Boolean) -> Unit,
    onOpen: () -> Unit,
    onRename: (String) -> Unit,
    onRemove: () -> Unit,
    onMoveUp: (() -> Unit)?,
    onMoveDown: (() -> Unit)?,
    modifier: Modifier = Modifier,
) {
    var done by remember(line.done) { mutableStateOf(line.done) }
    val streak = when {
        line.kind == RoutineItemKind.ROUTINE || done == line.done -> line.streak
        done -> line.streak + 1
        else -> (line.streak - 1).coerceAtLeast(0)
    }
    val buzz = rememberBuzz()
    var renaming by remember { mutableStateOf<String?>(null) }

    AnchorCard(
        modifier,
        onClick = if (line.kind == RoutineItemKind.ROUTINE && !editing) onOpen else null,
        padding = 10.dp,
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            if (line.kind == RoutineItemKind.ROUTINE) {
                Box(Modifier.size(46.dp), contentAlignment = Alignment.Center) {
                    StreakFlame(line.streak, lit = line.done, size = 26.dp)
                }
            } else {
                Check(
                    done = done,
                    enabled = !editing,
                    description = if (done) "${line.title} done" else "Tick ${line.title}",
                    onClick = {
                        done = !done
                        buzz(if (done) Buzz.Confirm else Buzz.Tap)
                        onTick(done)
                    },
                )
            }
            Spacer(Modifier.size(12.dp))
            Column(Modifier.weight(1f)) {
                val edit = renaming
                if (edit != null) {
                    AnchorField(edit, { renaming = it.take(120) })
                } else {
                    Text(
                        line.title,
                        style = MaterialTheme.typography.titleMedium,
                        color = MaterialTheme.colorScheme.onSurface,
                        maxLines = 2,
                        overflow = TextOverflow.Ellipsis,
                        modifier = if (editing && line.kind == RoutineItemKind.STEP) {
                            Modifier.clickable { renaming = line.title }
                        } else Modifier,
                    )
                }
                val kindLine = when (line.kind) {
                    RoutineItemKind.HABIT -> "Habit"
                    RoutineItemKind.ROUTINE -> "Routine · ${RoutineMath.leftLabel(line.left, line.total)}"
                    RoutineItemKind.STEP -> null
                }
                if (kindLine != null) {
                    Text(kindLine, style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
            }
            Spacer(Modifier.size(8.dp))
            when {
                renaming != null -> LipButton("Save", onClick = {
                    renaming?.takeIf { it.isNotBlank() }?.let(onRename)
                    renaming = null
                })
                editing -> {
                    SmallIcon(Icons.Rounded.KeyboardArrowUp, "Move up", onMoveUp)
                    SmallIcon(Icons.Rounded.KeyboardArrowDown, "Move down", onMoveDown)
                    SmallIcon(Icons.Rounded.Close, "Remove", onRemove)
                }
                line.kind == RoutineItemKind.ROUTINE -> {
                    if (line.streak > 0) {
                        Text("${line.streak}", style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                    Icon(Icons.Rounded.KeyboardArrowRight, contentDescription = "Open", tint = MaterialTheme.colorScheme.onSurfaceVariant)
                }
                streak > 0 -> StreakBadge(
                    streak,
                    lit = done,
                    style = MaterialTheme.typography.labelMedium,
                    color = if (done) Gold else MaterialTheme.colorScheme.onSurfaceVariant,
                    size = 16.dp,
                )
            }
        }
    }
}

@Composable
private fun SmallIcon(icon: androidx.compose.ui.graphics.vector.ImageVector, label: String, onClick: (() -> Unit)?) {
    Box(
        Modifier
            .padding(start = 4.dp)
            .size(32.dp)
            .clip(RoundedCornerShape(10.dp))
            .background(MaterialTheme.colorScheme.surfaceVariant)
            .clickable(enabled = onClick != null) { onClick?.invoke() },
        contentAlignment = Alignment.Center,
    ) {
        Icon(
            icon,
            contentDescription = label,
            tint = if (onClick != null) MaterialTheme.colorScheme.onSurfaceVariant else MaterialTheme.colorScheme.outline,
            modifier = Modifier.size(20.dp),
        )
    }
}

/** Name, time of day, reminder, and stopping or deleting the routine. */
@Composable
private fun RoutineEditor(routine: RoutineView, onDelete: () -> Unit) {
    val context = LocalContext.current
    val repo = remember(context) { RoutineRepository.get(context) }
    val scope = rememberCoroutineScope()
    var name by remember(routine.syncId) { mutableStateOf(routine.name) }
    var time by remember(routine.syncId) { mutableStateOf(routine.time) }
    var remind by remember(routine.syncId) { mutableStateOf(routine.remindAt.orEmpty()) }
    var confirmDelete by remember { mutableStateOf(false) }
    val remindOk = remind.isEmpty() || isValidTime(remind)
    val changed = name.trim() != routine.name || time != routine.time || remind != routine.remindAt.orEmpty()

    AnchorCard(padding = 16.dp) {
        AnchorField(name, { name = it.take(80) }, placeholder = "Name")
        Spacer(Modifier.height(10.dp))
        TimeChips(time) { time = it }
        Spacer(Modifier.height(10.dp))
        AnchorField(remind, { remind = it.take(5) }, placeholder = "Reminder, HH:MM (optional)")
        Text(
            if (remindOk) "One reminder at this time, with the steps left. None once it is done." else "Use a 24-hour time, like 07:30.",
            style = MaterialTheme.typography.labelMedium,
            color = if (remindOk) MaterialTheme.colorScheme.onSurfaceVariant else MaterialTheme.colorScheme.error,
            modifier = Modifier.padding(top = 4.dp),
        )
        Spacer(Modifier.height(12.dp))
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
            LipButton(
                "Save",
                enabled = changed && remindOk && name.isNotBlank(),
                onClick = { scope.launch { repo.edit(routine.syncId, name, time, remind.ifEmpty { null }) } },
                buzz = Buzz.Confirm,
            )
            LipButton(
                if (routine.archived) "Restart" else "Stop",
                secondary = true,
                onClick = { scope.launch { repo.setArchived(routine.syncId, !routine.archived) } },
            )
            Spacer(Modifier.weight(1f))
            TextButton(onClick = { if (confirmDelete) onDelete() else confirmDelete = true }) {
                Text(if (confirmDelete) "Really delete" else "Delete", color = MaterialTheme.colorScheme.error)
            }
        }
    }
}

/** Add a step, pick a habit, pick a routine. */
@Composable
private fun LineAdders(routine: RoutineView, habits: List<HabitView>) {
    val context = LocalContext.current
    val repo = remember(context) { RoutineRepository.get(context) }
    val scope = rememberCoroutineScope()
    var step by remember { mutableStateOf("") }
    var picking by remember { mutableStateOf<String?>(null) }
    var nestable by remember { mutableStateOf<List<Routine>>(emptyList()) }
    var refused by remember { mutableStateOf(false) }
    val inside = routine.lines.mapNotNull { it.habitSyncId }.toSet()
    val pickableHabits = habits.filter { !it.archived && it.syncId !in inside }

    LaunchedEffect(routine.syncId, routine.lines.size, picking) {
        nestable = repo.nestable(routine.syncId).filter { r -> routine.lines.none { it.childSyncId == r.syncId } }
    }

    Column(Modifier.fillMaxWidth().padding(top = 8.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Box(Modifier.weight(1f)) { AnchorField(step, { step = it.take(120) }, placeholder = "Add a step") }
            Spacer(Modifier.size(8.dp))
            LipButton("Add", enabled = step.isNotBlank(), onClick = {
                val title = step
                step = ""
                scope.launch { repo.addStep(routine.syncId, title) }
            })
        }
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            LipButton("Pick a habit", secondary = true, enabled = pickableHabits.isNotEmpty(), onClick = {
                picking = if (picking == "habit") null else "habit"
            })
            LipButton("Pick a routine", secondary = true, enabled = nestable.isNotEmpty(), onClick = {
                picking = if (picking == "routine") null else "routine"
            })
        }
        if (refused) {
            Text(
                "That routine already holds this one, so it can't go inside it.",
                style = MaterialTheme.typography.labelMedium,
                color = MaterialTheme.colorScheme.error,
            )
        }
        when (picking) {
            "habit" -> Column(Modifier.heightIn(max = 360.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                pickableHabits.forEach { habit ->
                    PickRow(habit.title) {
                        picking = null
                        scope.launch { repo.addHabit(routine.syncId, habit.syncId) }
                    }
                }
            }
            "routine" -> Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                nestable.forEach { child ->
                    PickRow(child.name) {
                        picking = null
                        scope.launch { refused = !repo.addRoutine(routine.syncId, child.syncId) }
                    }
                }
            }
        }
    }
}

@Composable
private fun PickRow(title: String, onClick: () -> Unit) {
    Text(
        title,
        style = MaterialTheme.typography.bodyLarge,
        color = MaterialTheme.colorScheme.onSurface,
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(12.dp))
            .background(MaterialTheme.colorScheme.surfaceVariant)
            .clickable(onClick = onClick)
            .padding(horizontal = 14.dp, vertical = 12.dp),
    )
}

private fun List<String>.moved(from: Int, to: Int): List<String> =
    toMutableList().also { it.add(to, it.removeAt(from)) }
