package com.mesbesn.anchor.ui

import com.mesbesn.anchor.ui.theme.Fraunces
import androidx.activity.compose.BackHandler
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.scaleIn
import androidx.compose.animation.scaleOut
import androidx.compose.animation.slideInHorizontally
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutHorizontally
import androidx.compose.animation.slideOutVertically
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.pager.HorizontalPager
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.ChevronLeft
import androidx.compose.material.icons.rounded.ChevronRight
import androidx.compose.material.icons.rounded.Person
import androidx.compose.material.icons.rounded.SwapHoriz
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.unit.dp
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
import com.mesbesn.anchor.ui.screens.GoalsPage
import com.mesbesn.anchor.ui.screens.ThemeActions
import com.mesbesn.anchor.ui.screens.ThemeScreen
import com.mesbesn.anchor.ui.screens.CalendarScreen
import com.mesbesn.anchor.ui.screens.ShelfScreen
import com.mesbesn.anchor.ui.screens.AddScreen
import com.mesbesn.anchor.ui.screens.AddHabitScreen
import com.mesbesn.anchor.ui.screens.AccountsPagerScreen
import com.mesbesn.anchor.ui.screens.MoneyScreen
import com.mesbesn.anchor.ui.screens.MoneyTabs
import com.mesbesn.anchor.ui.screens.JarScreen
import com.mesbesn.anchor.ui.screens.JarGoalScreen
import com.mesbesn.anchor.ui.screens.JarShelfScreen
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
import com.mesbesn.anchor.ui.screens.NoteEditorScreen
import com.mesbesn.anchor.ui.screens.NotesScreen
import com.mesbesn.anchor.ui.screens.GoalsScreen
import com.mesbesn.anchor.ui.screens.PeopleScreen
import com.mesbesn.anchor.ui.screens.SettingsScreen
import com.mesbesn.anchor.ui.screens.ProfileScreen
import com.mesbesn.anchor.ui.screens.RetirementScreen
import com.mesbesn.anchor.ui.screens.ReviewScreen
import com.mesbesn.anchor.ui.screens.WorkScreen
import com.mesbesn.anchor.money.formatMoney
import com.mesbesn.anchor.money.price
import com.mesbesn.anchor.ui.theme.Gold
import com.mesbesn.anchor.ui.theme.GoldFace
import com.mesbesn.anchor.ui.theme.GoldLip
import com.mesbesn.anchor.ui.theme.OnGold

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
    /** A launch target only: Money, opened on the Jar. */
    const val JAR = "jar"
    /** Only as a start destination: the morning summary opens the calendar page. */
    const val CALENDAR = "calendar"
    /** A launch target only: the Goals page of home (Books lived there before the Goals merge). */
    const val BOOKS = "books"
    /** One theme of the Goals page, and a test attached to something in it. */
    const val THEME = "theme/{clientId}"
    fun theme(clientId: String) = "theme/${android.net.Uri.encode(clientId)}"
    const val THEME_TEST = "theme-test/{kind}/{target}"
    fun themeTest(kind: String, target: String) = "theme-test/$kind/${android.net.Uri.encode(target)}"
    const val SHELF = "shelf"
    const val BOOK_EXAM = "book-exam/{slug}"
    fun bookExam(slug: String) = "book-exam/$slug"

    /**
     * Quotes, Habits and Money are one place now: three pages side by side
     * that you swipe between, with the plus under them. The three names above
     * survive as launch targets, each naming a page.
     */
    const val HOME = "home"
    const val ADD_MONEY = "add-money/{income}"
    const val EDIT_MONEY = "edit-money/{id}"
    const val SUBSCRIPTIONS = "subscriptions"
    const val ACCOUNTS = "accounts"

    /** One account, by its syncId so a rename cannot lose it, or by name when no live account has it. */
    const val ACCOUNT = "account/{key}"
    fun account(key: String) = "account/${android.net.Uri.encode(key)}"
    const val ADD_TRANSFER = "add-transfer"
    const val WEEK_REPORT = "week-report"
    const val JAR_GOAL = "jar-goal/{slot}"
    const val JAR_SHELF = "jar-shelf"
    fun jarGoal(slot: Int) = "jar-goal/$slot"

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
    const val NOTES = "notes"
    const val NOTE_NEW = "note-new"
    const val NOTE_DETAIL = "note/{syncId}"
    const val SETTINGS = "settings"
    const val IDEAS = "ideas"
    const val ROADMAP = "roadmap"
    const val IDEA_DETAIL = "idea/{clientId}"
    const val IDEA_TEST = "idea/{clientId}/test"
    fun detail(id: Long) = "detail/$id"
    fun habitDetail(syncId: String) = "habit/$syncId"
    fun noteDetail(syncId: String) = "note/$syncId"
    fun idea(clientId: String) = "idea/$clientId"
    fun ideaTest(clientId: String) = "idea/$clientId/test"
}

private const val QUOTES_PAGE = 0
private const val HABITS_PAGE = 1
private const val MONEY_PAGE = 2
private const val CALENDAR_PAGE = 3
private const val GOALS_PAGE = 4

/** Days in a row worth a burst of paper. Rare on purpose. */
private val MILESTONES = setOf(7, 30, 100, 365)

private fun moneyLine(amount: Long, income: Boolean, account: String, toAccount: String?) = when {
    toAccount != null -> "Moved ${formatMoney(amount)} · $account → $toAccount"
    income -> "Income ${formatMoney(amount)} · $account"
    else -> "Spent ${formatMoney(amount)} · $account"
}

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
    val notes by viewModel.notes.collectAsStateWithLifecycle()
    val ideas by viewModel.ideas.collectAsStateWithLifecycle()
    val roadmaps by viewModel.roadmaps.collectAsStateWithLifecycle()
    val now by viewModel.now.collectAsStateWithLifecycle()
    val moneyEntries by viewModel.moneyEntries.collectAsStateWithLifecycle()
    val subscriptions by viewModel.subscriptions.collectAsStateWithLifecycle()
    val accounts by viewModel.accounts.collectAsStateWithLifecycle()
    val moneyReminder by viewModel.moneyReminder.collectAsStateWithLifecycle()
    val weeklyBudget by viewModel.weeklyBudget.collectAsStateWithLifecycle()
    val monthlyBudget by viewModel.monthlyBudget.collectAsStateWithLifecycle()
    val jar by viewModel.jar.collectAsStateWithLifecycle()
    val calendar by viewModel.calendar.collectAsStateWithLifecycle()
    val books by viewModel.books.collectAsStateWithLifecycle()
    val context = androidx.compose.ui.platform.LocalContext.current
    val themeRepo = remember(context) { com.mesbesn.anchor.themes.ThemeRepository.get(context) }
    val themes by themeRepo.state.collectAsStateWithLifecycle()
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
    var showJar by rememberSaveable { mutableStateOf(false) }

    // Opens on Habits, in the middle: the thing you do every day.
    val pager = rememberPagerState(initialPage = HABITS_PAGE) { 5 }
    // Presses of the plus while on the calendar: the screen opens the hour you are in.
    var calendarAdds by rememberSaveable { mutableIntStateOf(0) }
    val banner = remember { SnackbarHostState() }
    var confetti by remember { mutableIntStateOf(0) }
    fun say(message: String, action: String? = null, onAction: () -> Unit = {}) {
        scope.launch { if (banner.say(message, action)) onAction() }
    }

    // Every Books action answers with a banner: what happened, or the
    // server's reason it did not ("You are already reading Chatter").
    fun bookCall(line: String, done: (Boolean) -> Unit, action: suspend com.mesbesn.anchor.books.BookRepository.() -> Unit) =
        viewModel.bookAction({ failure ->
            say(failure ?: line)
            done(failure == null)
        }, action)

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
            Routes.HABITS -> {
                nav.popBackStack(Routes.HOME, inclusive = false)
                pager.scrollToPage(HABITS_PAGE)
            }
            Routes.BOOKS -> {
                nav.popBackStack(Routes.HOME, inclusive = false)
                pager.scrollToPage(GOALS_PAGE)
            }
            Routes.CALENDAR -> {
                nav.popBackStack(Routes.HOME, inclusive = false)
                pager.scrollToPage(CALENDAR_PAGE)
            }
            Routes.JAR -> {
                nav.popBackStack(Routes.HOME, inclusive = false)
                showJar = true
                pager.scrollToPage(MONEY_PAGE)
            }
            Routes.MONEY, Routes.MONEY_INCOME, Routes.MONEY_SPEND -> {
                nav.popBackStack(Routes.HOME, inclusive = false)
                pager.scrollToPage(MONEY_PAGE)
                if (startDestination != Routes.MONEY) {
                    nav.navigate(Routes.addMoney(startDestination == Routes.MONEY_INCOME))
                }
            }
        }
        if (startDestination != null) onStartHandled()
    }

    @Composable
    fun AccountsRoute(startKey: String?) {
        AccountsPagerScreen(
            startKey = startKey,
            accounts = accounts,
            entries = moneyEntries,
            onAdd = { name, kind, opening, percent, color, done -> viewModel.saveAccount(null, name, kind, opening, percent, color, done) },
            onSave = { existing, name, kind, opening, percent, color, done -> viewModel.saveAccount(existing, name, kind, opening, percent, color, done) },
            onRemove = { account ->
                viewModel.removeAccount(account.id)
                say("Removed ${account.name}", "Undo") { viewModel.restoreAccount(account.id) }
            },
            onEditEntry = { nav.navigate(Routes.editMoney(it)) },
            onBack = { nav.popBackStack() },
        )
    }

    Box(Modifier.fillMaxSize().background(MaterialTheme.colorScheme.background)) {
        NavHost(
            navController = nav,
            startDestination = Routes.HOME,
            modifier = Modifier.fillMaxSize(),
            // Short and directional: forward slides in from the right, back
            // returns it. The default was a 700ms cross-fade on everything.
            enterTransition = {
                fadeIn(tween(220, delayMillis = 40)) +
                    slideInHorizontally(tween(280, easing = FastOutSlowInEasing)) { it / 8 }
            },
            exitTransition = {
                fadeOut(tween(160)) + slideOutHorizontally(tween(280, easing = FastOutSlowInEasing)) { -it / 14 }
            },
            popEnterTransition = {
                fadeIn(tween(220, delayMillis = 40)) +
                    slideInHorizontally(tween(280, easing = FastOutSlowInEasing)) { -it / 14 }
            },
            popExitTransition = {
                fadeOut(tween(160)) + slideOutHorizontally(tween(280, easing = FastOutSlowInEasing)) { it / 8 }
            },
        ) {
            composable(Routes.HOME) {
                // Back walks home to Habits before it leaves the app.
                BackHandler(enabled = pager.currentPage != HABITS_PAGE) {
                    scope.launch { pager.animateScrollToPage(HABITS_PAGE) }
                }
                Column(Modifier.fillMaxSize()) {
                    TopBar(
                        page = pager.currentPage,
                        quoteFirst = quoteFirst,
                        onToggle = { quoteFirst = !quoteFirst },
                        onProfile = { nav.navigate(Routes.PROFILE) },
                    )
                    HorizontalPager(
                        state = pager,
                        modifier = Modifier.weight(1f),
                    ) { page ->
                        when (page) {
                            QUOTES_PAGE -> LessonsScreen(
                                ui = ui,
                                showQuote = quoteFirst,
                                contentPadding = PaddingValues(0.dp),
                                onReview = { nav.navigate(Routes.REVIEW) },
                                onOpen = { nav.navigate(Routes.detail(it)) },
                            )
                            HABITS_PAGE -> HabitsScreen(
                                habits = habits,
                                contentPadding = PaddingValues(0.dp),
                                onToggle = { syncId, done ->
                                    viewModel.toggleHabit(syncId, done)
                                    val habit = habits.firstOrNull { it.syncId == syncId }
                                    if (done && habit != null && !habit.doneToday && habit.streak + 1 in MILESTONES) {
                                        confetti++
                                        say("${habit.streak + 1} days in a row · ${habit.title}")
                                    }
                                },
                                onOpen = { nav.navigate(Routes.habitDetail(it)) },
                                onReorder = { viewModel.reorderHabits(it) },
                                onAmount = { syncId, amount -> viewModel.setHabitAmount(syncId, amount) },
                                onFinish = { habit, next, nextTitle ->
                                    viewModel.finishHabitGoal(habit.syncId, next, nextTitle)
                                    confetti++
                                    say(if (next == null) "Finished · ${habit.title}" else "On to the next one")
                                },
                            )
                            GOALS_PAGE -> GoalsPage(
                                state = themes,
                                contentPadding = PaddingValues(0.dp),
                                onRefresh = { scope.launch { themeRepo.refresh() } },
                                onOpen = { nav.navigate(Routes.theme(it.clientId)) },
                            )
                            CALENDAR_PAGE -> CalendarScreen(
                                week = calendar,
                                contentPadding = PaddingValues(0.dp),
                                addRequests = calendarAdds,
                                onShiftWeek = { viewModel.shiftCalendarWeek(it) },
                                onThisWeek = { viewModel.calendarThisWeek() },
                                onSave = { date, hour, plan, actual ->
                                    viewModel.saveCalendarSlot(date, hour, plan, actual)
                                    say(if (hour == null) "Day saved" else "Saved ${com.mesbesn.anchor.calendar.hourRange(hour)}")
                                },
                                onSetDone = { date, hour, done -> viewModel.setCalendarDone(date, hour, done) },
                                onDayDone = {
                                    confetti++
                                    say("Day done · every planned hour happened")
                                },
                            )
                            else -> MoneyTabs(
                                showJar = showJar,
                                onShowJar = { showJar = it },
                                spending = {
                                MoneyScreen(
                                    entries = moneyEntries,
                                    subscriptions = subscriptions,
                                    accounts = accounts,
                                    reminderOn = moneyReminder,
                                    weeklyBudget = weeklyBudget,
                                    monthlyBudget = monthlyBudget,
                                    contentPadding = PaddingValues(0.dp),
                                    onToggleReminder = { viewModel.setMoneyReminder(it) },
                                    onSetBudgets = { weekly, monthly ->
                                        viewModel.setBudgets(weekly, monthly)
                                        say("Budget saved")
                                    },
                                    onEdit = { nav.navigate(Routes.editMoney(it)) },
                                    onOpenWeek = { nav.navigate(Routes.WEEK_REPORT) },
                                    onExport = { exportMoney.launch("anchor-money-${java.time.LocalDate.now()}.json") },
                                    onOpenCalendar = { nav.navigate(Routes.SUBSCRIPTIONS) },
                                    onOpenAccounts = { nav.navigate(Routes.ACCOUNTS) },
                                    onOpenAccount = { name -> nav.navigate(Routes.account(accounts.firstOrNull { it.name == name }?.syncId ?: name)) },
                                    onTransfer = { nav.navigate(Routes.ADD_TRANSFER) },
                                    onDelete = { id ->
                                        val gone = moneyEntries.firstOrNull { it.id == id }
                                        viewModel.deleteMoney(id)
                                        say(
                                            gone?.let { "Deleted ${it.category} · ${formatMoney(it.amountMinor)}" } ?: "Deleted",
                                            "Undo",
                                        ) { viewModel.restoreMoney(id) }
                                    },
                                )
                                },
                                jar = {
                                    JarScreen(
                                        jar = jar,
                                        contentPadding = PaddingValues(0.dp),
                                        onSettle = { viewModel.settleJar() },
                                        onAddGoal = { nav.navigate(Routes.jarGoal(it)) },
                                        onEditGoal = { nav.navigate(Routes.jarGoal(it.slot)) },
                                        onClaim = { goal, reset ->
                                            viewModel.claimJarGoal(goal)
                                            if (reset) viewModel.resetJarGoals()
                                            confetti++
                                            say(
                                                if (reset) "Got the ${goal.name} · pick three new goals" else "Got the ${goal.name} · keep going",
                                                if (reset) null else "Undo",
                                            ) { viewModel.unclaimJarGoal(goal.id) }
                                        },
                                        onReset = {
                                            viewModel.resetJarGoals()
                                            say("Goals cleared · the Jar keeps its money")
                                        },
                                        onOpenShelf = { nav.navigate(Routes.JAR_SHELF) },
                                    )
                                },
                            )
                        }
                    }
                    PlusBar(
                        page = pager.currentPage,
                        quoteFirst = quoteFirst,
                        onPage = { scope.launch { pager.animateScrollToPage(it) } },
                        // The + adds whatever the page you are standing on holds.
                        onAdd = {
                            if (pager.currentPage == CALENDAR_PAGE) {
                                calendarAdds++
                            } else if (pager.currentPage == GOALS_PAGE) {
                                // The + on Goals opens the roadmap and its timer: the
                                // way to work a step.
                                nav.navigate(Routes.ROADMAP)
                            } else {
                                nav.navigate(
                                    when (pager.currentPage) {
                                        HABITS_PAGE -> Routes.ADD_HABIT
                                        MONEY_PAGE -> Routes.addMoney(income = false)
                                        else -> Routes.ADD
                                    },
                                )
                            }
                        },
                    )
                }
            }
            composable(Routes.THEME, arguments = listOf(navArgument("clientId") { type = NavType.StringType })) { entry ->
                val clientId = entry.arguments?.getString("clientId") ?: return@composable
                fun themeCall(line: String?, done: (Boolean) -> Unit = {}, action: suspend com.mesbesn.anchor.themes.ThemeRepository.() -> Unit) {
                    scope.launch {
                        val failure = try {
                            themeRepo.action()
                            null
                        } catch (e: com.mesbesn.anchor.sync.SyncApiException) {
                            e.message ?: "That did not save."
                        }
                        if (failure != null) say(failure) else if (line != null) say(line)
                        done(failure == null)
                    }
                }
                val theme = themes.themes.firstOrNull { it.clientId == clientId }
                ThemeScreen(
                    theme = theme,
                    full = themes.full,
                    actions = ThemeActions(
                        back = { nav.popBackStack() },
                        openRoadmap = { nav.navigate(Routes.ROADMAP) },
                        toggle = { item, done -> themeCall(null) { setDone(item, done) } },
                        test = { test, _ -> nav.navigate(Routes.themeTest(test.kind, test.target)) },
                        retire = { done -> themeCall("${theme?.title ?: "Theme"} is on the shelf", done) { retire(clientId) } },
                        bringBack = { themeCall("${theme?.title ?: "Theme"} is active again") { bringBack(clientId) } },
                    ),
                )
            }
            composable(
                Routes.THEME_TEST,
                arguments = listOf(
                    navArgument("kind") { type = NavType.StringType },
                    navArgument("target") { type = NavType.StringType },
                ),
            ) { entry ->
                val kind = entry.arguments?.getString("kind") ?: return@composable
                val target = entry.arguments?.getString("target") ?: return@composable
                IdeaTestFlow(
                    source = remember(kind, target) { themeRepo.testSource(kind, target) },
                    key = "theme:$kind:$target",
                    title = "Test",
                    onFinished = {
                        scope.launch { themeRepo.refresh() }
                        nav.popBackStack()
                    },
                )
            }
            composable(Routes.SHELF) {
                ShelfScreen(
                    shelf = books.shelf,
                    onBack = { nav.popBackStack() },
                    onStart = { book ->
                        bookCall("Reading ${book.title}", { ok ->
                            if (ok) {
                                nav.popBackStack(Routes.HOME, inclusive = false)
                                scope.launch { pager.scrollToPage(GOALS_PAGE) }
                            }
                        }) { start(book.slug) }
                    },
                    onSetAside = { book -> bookCall("Set ${book.title} aside", {}) { setAside(book.slug) } },
                    onExam = { nav.navigate(Routes.bookExam(it.slug)) },
                )
            }
            composable(Routes.BOOK_EXAM, arguments = listOf(navArgument("slug") { type = NavType.StringType })) { entry ->
                val slug = entry.arguments?.getString("slug") ?: return@composable
                IdeaTestFlow(
                    source = remember(slug) { com.mesbesn.anchor.books.BookRepository.get(context).examSource(slug) },
                    key = "book:$slug",
                    title = books.shelf.firstOrNull { it.slug == slug }?.title ?: "Exam",
                    onFinished = {
                        viewModel.refreshBooks()
                        nav.popBackStack()
                    },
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
                        val target = jar.nextGoal
                        say(
                            if (!income && toAccount == null && category == com.mesbesn.anchor.money.FAST_FOOD && target != null) {
                                "Fast food −${formatMoney(amount)} · that's ${com.mesbesn.anchor.money.shareOf(amount, target)}% of your ${target.name}"
                            } else {
                                moneyLine(amount, income, account, toAccount)
                            },
                        )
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
                        say(moneyLine(amount, income, account, toAccount))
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
                            say("Updated · ${formatMoney(amount)}")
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
                    onEnd = { id ->
                        val name = subscriptions.firstOrNull { it.id == id }?.name
                        viewModel.endSubscription(id)
                        say(name?.let { "Ended $it" } ?: "Ended", "Undo") { viewModel.reopenSubscription(id) }
                    },
                    onBack = { nav.popBackStack() },
                )
            }
            composable(
                Routes.JAR_GOAL,
                arguments = listOf(navArgument("slot") { type = NavType.IntType }),
            ) { backStackEntry ->
                val slot = backStackEntry.arguments?.getInt("slot") ?: 1
                val editing = jar.path.firstOrNull { it.goal.slot == slot && it.status != com.mesbesn.anchor.money.GoalStatus.CLAIMED }?.goal
                val before = jar.path.filter { it.goal.slot < slot }.sumOf {
                    if (it.status == com.mesbesn.anchor.money.GoalStatus.CLAIMED) it.margin else it.goal.price + it.margin
                }
                JarGoalScreen(
                    slot = slot,
                    editing = editing,
                    stackedBefore = before,
                    onSave = { name, price, link, photo ->
                        viewModel.saveJarGoal(editing, slot, name, price, link, photo) {
                            nav.popBackStack()
                            say(if (editing == null) "Goal added · $name" else "Saved · $name")
                        }
                    },
                    onRemove = editing?.let { goal ->
                        {
                            viewModel.deleteJarGoal(goal)
                            nav.popBackStack()
                            say("Removed ${goal.name}")
                        }
                    },
                    onBack = { nav.popBackStack() },
                )
            }
            composable(Routes.JAR_SHELF) {
                JarShelfScreen(shelf = jar.shelf, onBack = { nav.popBackStack() })
            }
            composable(Routes.WEEK_REPORT) {
                WeekReportScreen(
                    entries = moneyEntries,
                    limitFor = { com.mesbesn.anchor.money.weekLimit(moneyEntries, weeklyBudget, monthlyBudget, it) },
                    onEdit = { nav.navigate(Routes.editMoney(it)) },
                    onBack = { nav.popBackStack() },
                )
            }
            // Accounts: a pager, one page per account under its colour card.
            // Routes.ACCOUNT opens the same pager on one account.
            composable(Routes.ACCOUNTS) { AccountsRoute(null) }
            composable(
                Routes.ACCOUNT,
                arguments = listOf(navArgument("key") { type = NavType.StringType }),
            ) { backStackEntry ->
                AccountsRoute(backStackEntry.arguments?.getString("key"))
            }
            composable(Routes.ADD_HABIT) {
                AddHabitScreen(
                    entries = ui.entries,
                    onSave = { title, note, entrySyncId, atTime, goal ->
                        viewModel.addHabit(title, note, entrySyncId, atTime, goal)
                        nav.popBackStack()
                        say("Habit added · $title")
                    },
                    onCancel = { nav.popBackStack() },
                )
            }
            composable(Routes.HABIT_DETAIL) { backStackEntry ->
                val syncId = backStackEntry.arguments?.getString("syncId")
                HabitDetailScreen(
                    habit = habits.firstOrNull { it.syncId == syncId },
                    onSave = { title, note, bump, atTime, goal ->
                        if (syncId != null) {
                            viewModel.editHabit(syncId, title, note, bump, atTime, goal)
                            say("Saved · $title")
                        }
                    },
                    onArchive = { archived ->
                        if (syncId != null) {
                            viewModel.setHabitArchived(syncId, archived)
                            say(if (archived) "Stopped. It stays in your history" else "Started again")
                        }
                    },
                    onBack = { nav.popBackStack() },
                )
            }
            composable(Routes.ADD) {
                AddScreen(
                    onSave = { lesson, quote, author, happened, felt, photo ->
                        viewModel.add(lesson, quote, author, happened, felt, photo)
                        nav.popBackStack()
                        say("Kept. It will find its way back to you")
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
                    notes = notes,
                    onOpenNotes = { nav.navigate(Routes.NOTES) },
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
                val morningOn by viewModel.morningSummary.collectAsStateWithLifecycle()
                val morningMinute by viewModel.morningMinute.collectAsStateWithLifecycle()
                SettingsScreen(
                    theme = theme,
                    reminderHour = hour,
                    onTheme = { viewModel.setTheme(it) },
                    onReminderHour = { viewModel.setReminderHour(it) },
                    onBack = { nav.popBackStack() },
                    morningOn = morningOn,
                    morningMinute = morningMinute,
                    onMorningOn = { viewModel.setMorningSummary(it) },
                    onMorningMinute = { viewModel.setMorningMinute(it) },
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
            composable(Routes.NOTES) {
                NotesScreen(
                    notes = notes,
                    onNew = { nav.navigate(Routes.NOTE_NEW) },
                    onOpen = { nav.navigate(Routes.noteDetail(it)) },
                    onBack = { nav.popBackStack() },
                )
            }
            composable(Routes.NOTE_NEW) {
                val allFields = remember(notes) { com.mesbesn.anchor.notes.extractFields(notes) }
                var createdSyncId by rememberSaveable { mutableStateOf<String?>(null) }
                val createdNote = createdSyncId?.let { id -> notes.firstOrNull { it.syncId == id } }
                NoteEditorScreen(
                    existing = createdNote,
                    allFields = allFields,
                    onSave = { id, field, title, body, done ->
                        viewModel.saveNote(id, field, title, body) { savedId ->
                            say("Note saved")
                            done(savedId)
                        }
                    },
                    onAnalyze = { id, field, title, body, done ->
                        viewModel.analyzeNote(id, field, title, body) { savedId, err ->
                            if (err == null) say("Perspectives ready")
                            done(savedId, err)
                        }
                    },
                    onDelete = {
                        viewModel.deleteNote(it)
                        say("Note deleted")
                    },
                    onOpenSaved = { savedId -> createdSyncId = savedId },
                    onBack = { nav.popBackStack() },
                )
            }
            composable(Routes.NOTE_DETAIL) { backStackEntry ->
                val syncId = backStackEntry.arguments?.getString("syncId")
                val note = notes.firstOrNull { it.syncId == syncId }
                val allFields = remember(notes) { com.mesbesn.anchor.notes.extractFields(notes) }
                if (note == null) {
                    if (notes.isNotEmpty()) {
                        LaunchedEffect(Unit) { nav.popBackStack() }
                    }
                } else {
                    NoteEditorScreen(
                        existing = note,
                        allFields = allFields,
                        onSave = { id, field, title, body, done ->
                            viewModel.saveNote(id, field, title, body) { savedId ->
                                say("Note saved")
                                done(savedId)
                            }
                        },
                        onAnalyze = { id, field, title, body, done ->
                            viewModel.analyzeNote(id, field, title, body) { savedId, err ->
                                if (err == null) say("Perspectives ready")
                                done(savedId, err)
                            }
                        },
                        onDelete = {
                            viewModel.deleteNote(it)
                            say("Note deleted")
                        },
                        onOpenSaved = {},
                        onBack = { nav.popBackStack() },
                    )
                }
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
                        source = remember(clientId) { com.mesbesn.anchor.ideas.IdeaRepository.get(context).testSource(clientId) },
                        key = clientId,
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
                    onPickPhoto = { id, uri -> viewModel.attachPhoto(id, uri) },
                )
            }
            composable(Routes.RETIREMENT) {
                RetirementScreen(
                    entry = ui.retiring,
                    onDone = { id, note ->
                        viewModel.completeRetirement(id, note)
                        nav.popBackStack()
                        say("Part of you now")
                    },
                )
            }
            composable(Routes.DETAIL) { entry ->
                val id = entry.arguments?.getString("id")?.toLongOrNull()
                EntryDetailScreen(
                    entry = ui.entries.firstOrNull { it.id == id },
                    onBack = { nav.popBackStack() },
                    onPickPhoto = { uri -> id?.let { viewModel.attachPhoto(it, uri) } },
                )
            }
        }

        BannerHost(
            banner,
            Modifier
                .align(Alignment.BottomCenter)
                .navigationBarsPadding()
                // Clear of the plus on the home pages; low everywhere else.
                .padding(bottom = if (route == Routes.HOME) 92.dp else 20.dp),
        )
        Confetti(confetti)
    }

    // A retirement always takes precedence: close the loop before anything else.
    LaunchedEffect(ui.state.pendingRetirementId) {
        if (ui.state.pendingRetirementId != null && route != Routes.RETIREMENT) {
            nav.navigate(Routes.RETIREMENT)
        }
    }
}

private fun pageName(page: Int, quoteFirst: Boolean) = when (page) {
    QUOTES_PAGE -> if (quoteFirst) "Quotes" else "Lessons"
    HABITS_PAGE -> "Habits"
    MONEY_PAGE -> "Money"
    CALENDAR_PAGE -> "Calendar"
    else -> "Goals"
}

/** The page's name, big, and the way to Profile. The name rolls as you swipe. */
@Composable
private fun TopBar(
    page: Int,
    quoteFirst: Boolean,
    onToggle: () -> Unit,
    onProfile: () -> Unit,
) {
    Row(
        Modifier
            .fillMaxWidth()
            .statusBarsPadding()
            .padding(start = 20.dp, end = 16.dp, top = 10.dp, bottom = 6.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        AnimatedContent(
            targetState = pageName(page, quoteFirst),
            transitionSpec = {
                (fadeIn(tween(180)) + slideInVertically(Motion.settle()) { it / 2 }) togetherWith
                    (fadeOut(tween(120)) + slideOutVertically(Motion.settle()) { -it / 2 })
            },
            label = "page-title",
        ) { name ->
            Text(
                name,
                style = MaterialTheme.typography.headlineLarge,
                color = MaterialTheme.colorScheme.onBackground,
            )
        }
        Spacer(Modifier.weight(1f))
        AnimatedVisibility(
            visible = page == QUOTES_PAGE,
            enter = fadeIn(tween(150)) + scaleIn(Motion.pop(), initialScale = 0.8f),
            exit = fadeOut(tween(120)) + scaleOut(tween(120), targetScale = 0.8f),
        ) {
            // Which face of the pair leads: the same entries, read from the other side.
            Row(
                Modifier
                    .padding(end = 8.dp)
                    .clip(CircleShape)
                    .border(1.5.dp, MaterialTheme.colorScheme.outline, CircleShape)
                    .clickable(onClick = onToggle)
                    .padding(horizontal = 12.dp, vertical = 8.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Icon(
                    Icons.Rounded.SwapHoriz,
                    contentDescription = null,
                    tint = Gold,
                    modifier = Modifier.size(18.dp),
                )
                Spacer(Modifier.width(6.dp))
                Text(
                    if (quoteFirst) "Lessons" else "Quotes",
                    style = MaterialTheme.typography.labelLarge,
                    color = Gold,
                )
            }
        }
        Box(
            Modifier
                .size(44.dp)
                .clip(CircleShape)
                .background(MaterialTheme.colorScheme.surfaceVariant)
                .border(1.5.dp, MaterialTheme.colorScheme.outline, CircleShape)
                .clickable(onClick = onProfile),
            contentAlignment = Alignment.Center,
        ) {
            Icon(
                Icons.Rounded.Person,
                contentDescription = "Profile",
                tint = MaterialTheme.colorScheme.onSurfaceVariant,
                modifier = Modifier.size(22.dp),
            )
        }
    }
}

/**
 * Only the plus, dead centre, with the neighbouring pages named faintly on
 * either side: tap a name to go there, or swipe.
 */
@Composable
private fun PlusBar(
    page: Int,
    quoteFirst: Boolean,
    onPage: (Int) -> Unit,
    onAdd: () -> Unit,
) {
    val line = MaterialTheme.colorScheme.outlineVariant
    Row(
        Modifier
            .fillMaxWidth()
            .drawBehind { drawLine(line, Offset(0f, 0f), Offset(size.width, 0f), 1.5.dp.toPx()) }
            .navigationBarsPadding()
            .padding(horizontal = 12.dp, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        SideLabel(
            target = (page - 1).takeIf { it >= 0 },
            quoteFirst = quoteFirst,
            leading = true,
            onPage = onPage,
            modifier = Modifier.weight(1f),
        )
        PlusButton(onAdd)
        SideLabel(
            target = (page + 1).takeIf { it <= GOALS_PAGE },
            quoteFirst = quoteFirst,
            leading = false,
            onPage = onPage,
            modifier = Modifier.weight(1f),
        )
    }
}

@Composable
private fun SideLabel(
    target: Int?,
    quoteFirst: Boolean,
    leading: Boolean,
    onPage: (Int) -> Unit,
    modifier: Modifier = Modifier,
) {
    Box(modifier, contentAlignment = if (leading) Alignment.CenterStart else Alignment.CenterEnd) {
        AnimatedContent(
            targetState = target,
            transitionSpec = { fadeIn(tween(200)) togetherWith fadeOut(tween(120)) },
            label = "side",
        ) { t ->
            if (t != null) {
                val tint = MaterialTheme.colorScheme.onSurfaceVariant
                Row(
                    Modifier
                        .clip(CircleShape)
                        .clickable { onPage(t) }
                        .padding(horizontal = 10.dp, vertical = 12.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    if (leading) {
                        Icon(Icons.Rounded.ChevronLeft, contentDescription = null, tint = tint, modifier = Modifier.size(20.dp))
                    }
                    Text(pageName(t, quoteFirst), style = MaterialTheme.typography.labelLarge, color = tint)
                    if (!leading) {
                        Icon(Icons.Rounded.ChevronRight, contentDescription = null, tint = tint, modifier = Modifier.size(20.dp))
                    }
                }
            }
        }
    }
}

/** Gold on a darker gold. Pressed, it sinks onto the lip and the cross turns a quarter. */
@Composable
private fun PlusButton(onAdd: () -> Unit) {
    val source = remember { MutableInteractionSource() }
    val pressed by source.collectIsPressedAsState()
    val turn by animateFloatAsState(if (pressed) 90f else 0f, Motion.press(), label = "turn")
    Lip(
        Modifier.size(width = 64.dp, height = 63.dp),
        face = GoldFace,
        edge = GoldLip,
        shape = RoundedCornerShape(20.dp),
        depth = 5.dp,
        outlined = false,
        onClick = onAdd,
        buzz = Buzz.Tap,
        source = source,
        contentAlignment = Alignment.Center,
    ) {
        Icon(
            Icons.Rounded.Add,
            contentDescription = "Add",
            tint = OnGold,
            modifier = Modifier.size(32.dp).graphicsLayer { rotationZ = turn },
        )
    }
}
