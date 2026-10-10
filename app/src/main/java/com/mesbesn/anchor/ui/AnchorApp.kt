package com.mesbesn.anchor.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Add
import androidx.compose.material.icons.outlined.AccountBalanceWallet
import androidx.compose.material.icons.outlined.FormatQuote
import androidx.compose.material.icons.outlined.Person
import androidx.compose.material.icons.outlined.Repeat
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.navigation.NavHostController
import androidx.navigation.NavType
import kotlinx.coroutines.launch
import androidx.navigation.compose.NavHost
import androidx.navigation.navArgument
import androidx.navigation.compose.composable
import androidx.navigation.compose.currentBackStackEntryAsState
import androidx.navigation.compose.rememberNavController
import com.mesbesn.anchor.ui.screens.AddMoneyScreen
import com.mesbesn.anchor.ui.screens.AddScreen
import com.mesbesn.anchor.ui.screens.AddHabitScreen
import com.mesbesn.anchor.ui.screens.AccountsScreen
import com.mesbesn.anchor.ui.screens.MoneyScreen
import com.mesbesn.anchor.ui.screens.SubscriptionsScreen
import com.mesbesn.anchor.ui.screens.WeekReportScreen
import com.mesbesn.anchor.ui.screens.EntryDetailScreen
import com.mesbesn.anchor.ui.screens.RoadmapActions
import com.mesbesn.anchor.ui.screens.RoadmapScreen
import com.mesbesn.anchor.ui.screens.HabitDetailScreen
import com.mesbesn.anchor.ui.screens.HabitsScreen
import com.mesbesn.anchor.ui.screens.IdeaDetailScreen
import com.mesbesn.anchor.ui.screens.IdeaTestFlow
import com.mesbesn.anchor.ui.screens.IdeasScreen
import com.mesbesn.anchor.ui.screens.LessonsScreen
import com.mesbesn.anchor.ui.screens.GoalsScreen
import com.mesbesn.anchor.ui.screens.PeopleScreen
import com.mesbesn.anchor.ui.screens.SettingsScreen
import com.mesbesn.anchor.ui.screens.ProfileScreen
import com.mesbesn.anchor.ui.screens.RetirementScreen
import com.mesbesn.anchor.ui.screens.ReviewScreen
import com.mesbesn.anchor.ui.screens.WorkScreen
import com.mesbesn.anchor.ui.theme.Gold

object Routes {
    /**
     * Quotes and Lessons were two tabs over one set of entries — the same
     * records, read from either side. That is a way of looking at a list, not
     * a separate place to be, so it has moved inside the tab as a toggle and
     * freed the slot for Habits, which really is a different thing.
     */
    const val ENTRIES = "entries"
    const val HABITS = "habits"
    const val MONEY = "money"
    const val ADD_MONEY = "add-money/{income}"
    const val EDIT_MONEY = "edit-money/{id}"
    const val SUBSCRIPTIONS = "subscriptions"
    const val ACCOUNTS = "accounts"
    const val ADD_TRANSFER = "add-transfer"
    const val WEEK_REPORT = "week-report"

    // Launch targets only, from the home-screen widget: they open the Money
    // tab and then the add screen on top, so Back lands somewhere sensible.
    const val MONEY_INCOME = "money-income"
    const val MONEY_SPEND = "money-spend"
    fun addMoney(income: Boolean) = "add-money/$income"
    fun editMoney(id: Long) = "edit-money/$id"
    const val ADD = "add"
    const val ADD_HABIT = "add-habit"
    const val PROFILE = "profile"
    const val REVIEW = "review"
    const val RETIREMENT = "retirement"
    const val DETAIL = "detail/{id}"
    const val HABIT_DETAIL = "habit/{syncId}"
    const val WORK = "work"
    const val PEOPLE = "people"
    const val GOALS = "goals"
    const val SETTINGS = "settings"
    const val IDEAS = "ideas"
    const val ROADMAP = "roadmap"
    const val IDEA_DETAIL = "idea/{clientId}"
    const val IDEA_TEST = "idea/{clientId}/test"
    fun detail(id: Long) = "detail/$id"
    fun habitDetail(syncId: String) = "habit/$syncId"
    fun idea(clientId: String) = "idea/$clientId"
    fun ideaTest(clientId: String) = "idea/$clientId/test"
}

private val TABBED = setOf(Routes.ENTRIES, Routes.HABITS, Routes.MONEY)

@Composable
fun AnchorApp(
    viewModel: AnchorViewModel,
    startDestination: String?,
    onStartHandled: () -> Unit = {},
) {
    val nav = rememberNavController()
    val ui by viewModel.ui.collectAsStateWithLifecycle()
    val habits by viewModel.habits.collectAsStateWithLifecycle()
    val work by viewModel.work.collectAsStateWithLifecycle()
    val people by viewModel.people.collectAsStateWithLifecycle()
    val goals by viewModel.goals.collectAsStateWithLifecycle()
    val ideas by viewModel.ideas.collectAsStateWithLifecycle()
    val roadmaps by viewModel.roadmaps.collectAsStateWithLifecycle()
    val now by viewModel.now.collectAsStateWithLifecycle()
    val moneyEntries by viewModel.moneyEntries.collectAsStateWithLifecycle()
    val subscriptions by viewModel.subscriptions.collectAsStateWithLifecycle()
    val accounts by viewModel.accounts.collectAsStateWithLifecycle()
    val moneyReminder by viewModel.moneyReminder.collectAsStateWithLifecycle()
    val weeklyBudget by viewModel.weeklyBudget.collectAsStateWithLifecycle()
    val monthlyBudget by viewModel.monthlyBudget.collectAsStateWithLifecycle()
    val context = androidx.compose.ui.platform.LocalContext.current
    val scope = androidx.compose.runtime.rememberCoroutineScope()
    val exportMoney = androidx.activity.compose.rememberLauncherForActivityResult(
        androidx.activity.result.contract.ActivityResultContracts.CreateDocument("application/json"),
    ) { uri ->
        if (uri != null) {
            scope.launch {
                val json = viewModel.exportMoney()
                context.contentResolver.openOutputStream(uri, "wt")?.use { it.write(json.toByteArray()) }
            }
        }
    }
    val backStack by nav.currentBackStackEntryAsState()
    val route = backStack?.destination?.route

    // Which face of an entry leads the list. Kept here rather than in the
    // navigation graph because it is a way of reading the same records, not a
    // different destination.
    var quoteFirst by rememberSaveable { mutableStateOf(true) }

    LaunchedEffect(startDestination) {
        when (startDestination) {
            Routes.REVIEW -> if (ui.state.pendingEntryId != null) nav.navigate(Routes.REVIEW)
            Routes.RETIREMENT -> if (ui.state.pendingRetirementId != null) nav.navigate(Routes.RETIREMENT)
            // Unguarded, unlike the two above: those check that the thing the
            // notification was about still exists, and the ideas list is
            // always somewhere worth landing.
            Routes.IDEAS -> nav.navigate(Routes.IDEAS)
            Routes.PEOPLE -> nav.navigate(Routes.PEOPLE)
            Routes.GOALS -> nav.navigate(Routes.GOALS)
            Routes.ROADMAP -> nav.navigate(Routes.ROADMAP)
            Routes.HABITS -> nav.navigate(Routes.HABITS) {
                popUpTo(Routes.ENTRIES)
                launchSingleTop = true
            }
            Routes.MONEY, Routes.MONEY_INCOME, Routes.MONEY_SPEND -> {
                nav.navigate(Routes.MONEY) {
                    popUpTo(Routes.ENTRIES)
                    launchSingleTop = true
                }
                if (startDestination != Routes.MONEY) {
                    nav.navigate(Routes.addMoney(startDestination == Routes.MONEY_INCOME))
                }
            }
        }
        if (startDestination != null) onStartHandled()
    }

    Scaffold(
        containerColor = MaterialTheme.colorScheme.background,
        contentWindowInsets = WindowInsets(0),
        topBar = {
            if (route in TABBED) {
                TopBar(
                    showToggle = route == Routes.ENTRIES,
                    quoteFirst = quoteFirst,
                    onToggle = { quoteFirst = !quoteFirst },
                    onProfile = { nav.navigate(Routes.PROFILE) },
                )
            }
        },
        bottomBar = {
            if (route in TABBED) {
                BottomBar(
                    current = route,
                    onSelect = { target ->
                        nav.navigate(target) {
                            popUpTo(Routes.ENTRIES) { inclusive = target == Routes.ENTRIES }
                            launchSingleTop = true
                        }
                    },
                    // The + adds whatever the tab you are standing on holds.
                    onAdd = {
                        nav.navigate(
                            when (route) {
                                Routes.HABITS -> Routes.ADD_HABIT
                                Routes.MONEY -> Routes.addMoney(income = false)
                                else -> Routes.ADD
                            },
                        )
                    },
                )
            }
        },
    ) { padding ->
        NavHost(
            navController = nav,
            startDestination = Routes.ENTRIES,
            modifier = Modifier.fillMaxSize(),
        ) {
            composable(Routes.ENTRIES) {
                LessonsScreen(
                    ui = ui,
                    showQuote = quoteFirst,
                    contentPadding = padding,
                    onReview = { nav.navigate(Routes.REVIEW) },
                    onOpen = { nav.navigate(Routes.detail(it)) },
                )
            }
            composable(Routes.HABITS) {
                HabitsScreen(
                    habits = habits,
                    contentPadding = padding,
                    onToggle = { syncId, done -> viewModel.toggleHabit(syncId, done) },
                    onOpen = { nav.navigate(Routes.habitDetail(it)) },
                    onReorder = { viewModel.reorderHabits(it) },
                )
            }
            composable(Routes.MONEY) {
                MoneyScreen(
                    entries = moneyEntries,
                    subscriptions = subscriptions,
                    accounts = accounts,
                    reminderOn = moneyReminder,
                    weeklyBudget = weeklyBudget,
                    monthlyBudget = monthlyBudget,
                    contentPadding = padding,
                    onToggleReminder = { viewModel.setMoneyReminder(it) },
                    onSetBudgets = { weekly, monthly -> viewModel.setBudgets(weekly, monthly) },
                    onEdit = { nav.navigate(Routes.editMoney(it)) },
                    onOpenWeek = { nav.navigate(Routes.WEEK_REPORT) },
                    onExport = { exportMoney.launch("anchor-money-${java.time.LocalDate.now()}.json") },
                    onOpenCalendar = { nav.navigate(Routes.SUBSCRIPTIONS) },
                    onOpenAccounts = { nav.navigate(Routes.ACCOUNTS) },
                    onTransfer = { nav.navigate(Routes.ADD_TRANSFER) },
                    onDelete = { viewModel.deleteMoney(it) },
                )
            }
            composable(
                Routes.ADD_MONEY,
                arguments = listOf(navArgument("income") { type = NavType.BoolType }),
            ) { backStackEntry ->
                AddMoneyScreen(
                    startIncome = backStackEntry.arguments?.getBoolean("income") ?: false,
                    accounts = accounts,
                    onSave = { amount, income, category, account, toAccount, note, date ->
                        viewModel.addMoney(amount, income, category, account, toAccount, note, date)
                        nav.popBackStack()
                    },
                    onCancel = { nav.popBackStack() },
                )
            }
            composable(Routes.ADD_TRANSFER) {
                AddMoneyScreen(
                    startIncome = false,
                    startTransfer = true,
                    accounts = accounts,
                    onSave = { amount, income, category, account, toAccount, note, date ->
                        viewModel.addMoney(amount, income, category, account, toAccount, note, date)
                        nav.popBackStack()
                    },
                    onCancel = { nav.popBackStack() },
                )
            }
            composable(
                Routes.EDIT_MONEY,
                arguments = listOf(navArgument("id") { type = NavType.LongType }),
            ) { backStackEntry ->
                val id = backStackEntry.arguments?.getLong("id")
                val entry = moneyEntries.firstOrNull { it.id == id }
                if (entry == null) {
                    nav.popBackStack()
                } else {
                    AddMoneyScreen(
                        startIncome = entry.income,
                        accounts = accounts,
                        editing = entry,
                        onSave = { amount, income, category, account, toAccount, note, date ->
                            viewModel.updateMoney(entry.id, amount, income, category, account, toAccount, note, date)
                            nav.popBackStack()
                        },
                        onCancel = { nav.popBackStack() },
                    )
                }
            }
            composable(Routes.SUBSCRIPTIONS) {
                SubscriptionsScreen(
                    subscriptions = subscriptions,
                    accounts = accounts,
                    onAdd = { name, amount, interval, start, account ->
                        viewModel.addSubscription(name, amount, interval, start, account)
                    },
                    onEnd = { viewModel.endSubscription(it) },
                    onBack = { nav.popBackStack() },
                )
            }
            composable(Routes.WEEK_REPORT) {
                WeekReportScreen(
                    entries = moneyEntries,
                    limitFor = { com.mesbesn.anchor.money.weekLimit(moneyEntries, weeklyBudget, monthlyBudget, it) },
                    onEdit = { nav.navigate(Routes.editMoney(it)) },
                    onBack = { nav.popBackStack() },
                )
            }
            composable(Routes.ACCOUNTS) {
                AccountsScreen(
                    accounts = accounts,
                    entries = moneyEntries,
                    onSave = { existing, name, kind, opening, percent, done -> viewModel.saveAccount(existing, name, kind, opening, percent, done) },
                    onRemove = { viewModel.removeAccount(it) },
                    onBack = { nav.popBackStack() },
                )
            }
            composable(Routes.ADD_HABIT) {
                AddHabitScreen(
                    entries = ui.entries,
                    onSave = { title, note, entrySyncId, atTime ->
                        viewModel.addHabit(title, note, entrySyncId, atTime)
                        nav.popBackStack()
                    },
                    onCancel = { nav.popBackStack() },
                )
            }
            composable(Routes.HABIT_DETAIL) { backStackEntry ->
                val syncId = backStackEntry.arguments?.getString("syncId")
                HabitDetailScreen(
                    habit = habits.firstOrNull { it.syncId == syncId },
                    onSave = { title, note, bump, atTime ->
                        if (syncId != null) viewModel.editHabit(syncId, title, note, bump, atTime)
                    },
                    onArchive = { archived ->
                        if (syncId != null) viewModel.setHabitArchived(syncId, archived)
                    },
                    onBack = { nav.popBackStack() },
                )
            }
            composable(Routes.ADD) {
                AddScreen(
                    onSave = { lesson, quote, author, happened, felt ->
                        viewModel.add(lesson, quote, author, happened, felt)
                        nav.popBackStack()
                    },
                    onCancel = { nav.popBackStack() },
                )
            }
            composable(Routes.PROFILE) {
                ProfileScreen(
                    ui = ui,
                    work = work,
                    onOpenWork = { nav.navigate(Routes.WORK) },
                    roadmaps = roadmaps,
                    onOpenRoadmap = { nav.navigate(Routes.ROADMAP) },
                    onOpenPeople = { nav.navigate(Routes.PEOPLE) },
                    goals = goals,
                    onOpenGoals = { nav.navigate(Routes.GOALS) },
                    onOpenSettings = { nav.navigate(Routes.SETTINGS) },
                    ideas = ideas,
                    now = now,
                    onOpenIdeas = { nav.navigate(Routes.IDEAS) },
                    people = people,
                    onBack = { nav.popBackStack() },
                )
            }
            composable(Routes.SETTINGS) {
                val theme by viewModel.theme.collectAsStateWithLifecycle()
                val hour by viewModel.reminderHour.collectAsStateWithLifecycle()
                SettingsScreen(
                    theme = theme,
                    reminderHour = hour,
                    onTheme = { viewModel.setTheme(it) },
                    onReminderHour = { viewModel.setReminderHour(it) },
                    onBack = { nav.popBackStack() },
                )
            }
            composable(Routes.GOALS) {
                // Asked for on arrival, like Ideas: the summary is only
                // interesting while you are looking at it, and a stale count
                // of what is underway is worse than a moment's wait.
                LaunchedEffect(Unit) { viewModel.refreshGoals() }
                GoalsScreen(
                    view = goals,
                    onBack = { nav.popBackStack() },
                )
            }
            composable(Routes.PEOPLE) {
                PeopleScreen(
                    view = people,
                    onBack = { nav.popBackStack() },
                )
            }
            composable(Routes.WORK) {
                WorkScreen(
                    view = work,
                    onWeek = { viewModel.shiftWorkWeek(it) },
                    onBack = { nav.popBackStack() },
                )
            }
            composable(Routes.ROADMAP) {
                RoadmapScreen(
                    roadmaps = roadmaps,
                    now = now,
                    actions = RoadmapActions(
                        start = { viewModel.startStep(it) },
                        setAside = { viewModel.setStepAside(it) },
                        done = { viewModel.markStepDone(it) },
                        undo = { viewModel.undoStep(it) },
                        startTimer = { viewModel.startStepTimer(it) },
                        stopTimer = { viewModel.stopStepTimer() },
                    ),
                    onBack = { nav.popBackStack() },
                )
            }
            composable(Routes.IDEAS) {
                // Asked for on arrival rather than on a timer: the state is
                // only interesting while you are looking at it, and a stale
                // countdown is the one thing this screen must not show.
                LaunchedEffect(Unit) { viewModel.refreshIdeas() }
                IdeasScreen(
                    ideas = ideas,
                    now = now,
                    onOpen = { nav.navigate(Routes.idea(it)) },
                    onBack = { nav.popBackStack() },
                )
            }
            composable(Routes.IDEA_DETAIL) { backStackEntry ->
                val clientId = backStackEntry.arguments?.getString("clientId")
                val idea = ideas.firstOrNull { it.clientId == clientId }
                if (idea == null) {
                    LaunchedEffect(Unit) { nav.popBackStack() }
                } else {
                    IdeaDetailScreen(
                        idea = idea,
                        now = now,
                        onStartTest = { nav.navigate(Routes.ideaTest(idea.clientId)) },
                        onBack = { nav.popBackStack() },
                        scroll = rememberScrollState(),
                    )
                }
            }
            composable(Routes.IDEA_TEST) { backStackEntry ->
                val clientId = backStackEntry.arguments?.getString("clientId")
                val idea = ideas.firstOrNull { it.clientId == clientId }
                if (clientId == null || idea == null) {
                    LaunchedEffect(Unit) { nav.popBackStack() }
                } else {
                    IdeaTestFlow(
                        ideaClientId = clientId,
                        title = idea.title,
                        onFinished = {
                            viewModel.refreshIdeas()
                            nav.popBackStack()
                        },
                    )
                }
            }
            composable(Routes.REVIEW) {
                ReviewScreen(
                    entry = ui.pending,
                    onRate = { id, rating ->
                        viewModel.rate(id, rating)
                        nav.popBackStack()
                    },
                    onBack = { nav.popBackStack() },
                )
            }
            composable(Routes.RETIREMENT) {
                RetirementScreen(
                    entry = ui.retiring,
                    onDone = { id, note ->
                        viewModel.completeRetirement(id, note)
                        nav.popBackStack()
                    },
                )
            }
            composable(Routes.DETAIL) { entry ->
                val id = entry.arguments?.getString("id")?.toLongOrNull()
                EntryDetailScreen(
                    entry = ui.entries.firstOrNull { it.id == id },
                    onBack = { nav.popBackStack() },
                )
            }
        }
    }

    // A retirement always takes precedence: close the loop before anything else.
    LaunchedEffect(ui.state.pendingRetirementId) {
        if (ui.state.pendingRetirementId != null && route != Routes.RETIREMENT) {
            nav.navigate(Routes.RETIREMENT)
        }
    }
}

@Composable
private fun TopBar(
    showToggle: Boolean,
    quoteFirst: Boolean,
    onToggle: () -> Unit,
    onProfile: () -> Unit,
) {
    Row(
        Modifier
            .fillMaxWidth()
            .background(MaterialTheme.colorScheme.background)
            .statusBarsPadding()
            .padding(horizontal = 20.dp, vertical = 14.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(
            "Anchor",
            fontFamily = FontFamily.Serif,
            fontSize = 22.sp,
            color = MaterialTheme.colorScheme.onBackground,
        )
        Spacer(Modifier.weight(1f))
        if (showToggle) {
            Text(
                if (quoteFirst) "Quotes" else "Lessons",
                style = MaterialTheme.typography.labelLarge,
                color = Gold,
                modifier = Modifier
                    .clip(RoundedCornerShape(10.dp))
                    .clickable(onClick = onToggle)
                    .padding(horizontal = 10.dp, vertical = 6.dp),
            )
            Spacer(Modifier.width(6.dp))
        }
        Box(
            Modifier
                .size(36.dp)
                .clip(CircleShape)
                .background(MaterialTheme.colorScheme.surfaceVariant)
                .clickable(onClick = onProfile),
            contentAlignment = Alignment.Center,
        ) {
            Icon(
                Icons.Outlined.Person,
                contentDescription = "Profile",
                tint = MaterialTheme.colorScheme.onSurfaceVariant,
                modifier = Modifier.size(19.dp),
            )
        }
    }
}

@Composable
private fun BottomBar(
    current: String?,
    onSelect: (String) -> Unit,
    onAdd: () -> Unit,
) {
    Row(
        Modifier
            .fillMaxWidth()
            .background(MaterialTheme.colorScheme.surface)
            .navigationBarsPadding()
            .padding(horizontal = 24.dp, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.SpaceBetween,
    ) {
        Tab(
            icon = Icons.Outlined.FormatQuote,
            label = "Entries",
            selected = current == Routes.ENTRIES,
            onClick = { onSelect(Routes.ENTRIES) },
            modifier = Modifier.weight(1f),
        )
        Box(
            Modifier
                .size(52.dp)
                .clip(CircleShape)
                .background(Gold)
                .clickable(onClick = onAdd),
            contentAlignment = Alignment.Center,
        ) {
            Icon(
                Icons.Outlined.Add,
                contentDescription = "Add an entry",
                tint = Color.Black,
                modifier = Modifier.size(26.dp),
            )
        }
        Tab(
            icon = Icons.Outlined.Repeat,
            label = "Habits",
            selected = current == Routes.HABITS,
            onClick = { onSelect(Routes.HABITS) },
            modifier = Modifier.weight(1f),
        )
        Tab(
            icon = Icons.Outlined.AccountBalanceWallet,
            label = "Money",
            selected = current == Routes.MONEY,
            onClick = { onSelect(Routes.MONEY) },
            modifier = Modifier.weight(1f),
        )
    }
}

@Composable
private fun Tab(
    icon: ImageVector,
    label: String,
    selected: Boolean,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val tint =
        if (selected) Gold else MaterialTheme.colorScheme.onSurfaceVariant
    Column(
        modifier
            .clip(RoundedCornerShape(12.dp))
            .clickable(onClick = onClick)
            .padding(vertical = 6.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Icon(icon, contentDescription = label, tint = tint, modifier = Modifier.size(22.dp))
        Spacer(Modifier.height(3.dp))
        Text(label, style = MaterialTheme.typography.labelSmall, color = tint)
    }
}
