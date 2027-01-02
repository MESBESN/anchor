package com.mesbesn.anchor.ui

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.mesbesn.anchor.data.AppState
import com.mesbesn.anchor.data.Entry
import com.mesbesn.anchor.habits.Bump
import com.mesbesn.anchor.money.JarUi
import com.mesbesn.anchor.habits.HabitRepository
import com.mesbesn.anchor.habits.HabitView
import com.mesbesn.anchor.review.ReviewEngine
import com.mesbesn.anchor.sync.SyncManager
import com.mesbesn.anchor.work.WorkRepository
import com.mesbesn.anchor.work.WorkView
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.flatMapLatest
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch

data class AnchorUiState(
    val entries: List<Entry> = emptyList(),
    val state: AppState = AppState(),
) {
    val pending: Entry? get() = entries.firstOrNull { it.id == state.pendingEntryId }
    val retiring: Entry? get() = entries.firstOrNull { it.id == state.pendingRetirementId }
    val active: List<Entry> get() = entries.filter { !it.retired }
    val retired: List<Entry> get() = entries.filter { it.retired }
}

class AnchorViewModel(app: Application) : AndroidViewModel(app) {

    private val engine = ReviewEngine.get(app)
    private val habitRepository = HabitRepository.get(app)

    val ui: StateFlow<AnchorUiState> =
        combine(engine.entries, engine.state) { entries, state ->
            AnchorUiState(entries, state)
        }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), AnchorUiState())

    private val workRepository = WorkRepository.get(app)

    /**
     * Which week the Work screen is looking at, as a Friday. Held here rather
     * than in the screen so paging back and forth does not re-subscribe the
     * whole app, and so the choice survives a rotation.
     */
    private val workWeek = MutableStateFlow(WorkRepository.weekStart(WorkRepository.todayLocalDate()))

    @OptIn(kotlinx.coroutines.ExperimentalCoroutinesApi::class)
    val work: StateFlow<WorkView> =
        workWeek.flatMapLatest { workRepository.week(it) }
            .stateIn(
                viewModelScope,
                SharingStarted.WhileSubscribed(5_000),
                WorkView(friday = workWeek.value),
            )

    fun shiftWorkWeek(weeks: Long) {
        workWeek.value = WorkRepository.shiftWeeks(workWeek.value, weeks)
    }

    // ---- calendar ------------------------------------------------------

    private val calendarRepository = com.mesbesn.anchor.calendar.CalendarRepository.get(app)

    /** Which week the calendar is on, as a Friday. Held here for the same reasons as [workWeek]. */
    private val calendarWeek = MutableStateFlow(WorkRepository.weekStart(WorkRepository.todayLocalDate()))

    @OptIn(kotlinx.coroutines.ExperimentalCoroutinesApi::class)
    val calendar: StateFlow<com.mesbesn.anchor.calendar.CalendarWeek> =
        calendarWeek.flatMapLatest { calendarRepository.week(it) }
            .stateIn(
                viewModelScope,
                SharingStarted.WhileSubscribed(5_000),
                com.mesbesn.anchor.calendar.CalendarWeek(friday = calendarWeek.value),
            )

    fun shiftCalendarWeek(weeks: Long) {
        calendarWeek.value = WorkRepository.shiftWeeks(calendarWeek.value, weeks)
    }

    fun calendarThisWeek() {
        calendarWeek.value = WorkRepository.weekStart(WorkRepository.todayLocalDate())
    }

    fun saveCalendarSlot(date: String, hour: Int?, plan: String, actual: String) =
        viewModelScope.launch { calendarRepository.save(date, hour, plan, actual) }

    fun setCalendarDone(date: String, hour: Int, done: Boolean) =
        viewModelScope.launch { calendarRepository.setDone(date, hour, done) }

    // ---- books -----------------------------------------------------------

    private val bookRepository = com.mesbesn.anchor.books.BookRepository.get(app)

    val books: StateFlow<com.mesbesn.anchor.books.BooksState> = bookRepository.state

    fun refreshBooks() = viewModelScope.launch { bookRepository.refresh() }

    /** Runs one Books action; [done] hears null when it went through, or the server's reason when not. */
    fun bookAction(done: (String?) -> Unit, action: suspend com.mesbesn.anchor.books.BookRepository.() -> Unit) =
        viewModelScope.launch {
            done(
                try {
                    bookRepository.action()
                    null
                } catch (e: com.mesbesn.anchor.sync.SyncApiException) {
                    e.message ?: "That did not go through."
                },
            )
        }

    /** Closes the open book; [done] hears what to read next, or why it failed. */
    fun finishBook(slug: String, note: String, done: (List<com.mesbesn.anchor.books.BookSummary>, String?) -> Unit) =
        viewModelScope.launch {
            try {
                done(bookRepository.finish(slug, note), null)
            } catch (e: com.mesbesn.anchor.sync.SyncApiException) {
                done(emptyList(), e.message ?: "That did not go through.")
            }
        }

    // ---- goals (roadmaps) ----------------------------------------------

    private val roadmapRepository = com.mesbesn.anchor.roadmap.RoadmapRepository.get(app)

    val roadmaps: StateFlow<List<com.mesbesn.anchor.roadmap.RoadmapView>> =
        roadmapRepository.roadmaps()
            .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), emptyList())

    fun startStep(clientId: String) = viewModelScope.launch { roadmapRepository.start(clientId) }
    fun setStepAside(clientId: String) = viewModelScope.launch { roadmapRepository.setAside(clientId) }
    fun markStepDone(clientId: String) = viewModelScope.launch { roadmapRepository.done(clientId) }
    fun undoStep(clientId: String) = viewModelScope.launch { roadmapRepository.undo(clientId) }
    fun startStepTimer(clientId: String) = viewModelScope.launch { roadmapRepository.startTimer(clientId) }
    fun stopStepTimer() = viewModelScope.launch { roadmapRepository.stopTimer() }
    // ---- people ------------------------------------------------------

    private val peopleRepository = com.mesbesn.anchor.people.PeopleRepository.get(app)

    /**
     * Read-only, like Work. There is no week to page through and no state to
     * hold, so this is the repository's flow with nothing added to it.
     */
    val people: StateFlow<com.mesbesn.anchor.people.PeopleView> =
        peopleRepository.view.stateIn(
            viewModelScope,
            SharingStarted.WhileSubscribed(5_000),
            com.mesbesn.anchor.people.PeopleView(emptyList()),
        )

    // ---- settings ----------------------------------------------------

    private val appSettings = com.mesbesn.anchor.settings.AppSettings(app)

    val theme: StateFlow<com.mesbesn.anchor.settings.ThemeChoice> =
        appSettings.theme.stateIn(
            viewModelScope,
            SharingStarted.Eagerly,
            com.mesbesn.anchor.settings.ThemeChoice.DARK,
        )

    val reminderHour: StateFlow<Int> =
        appSettings.reminderHour.stateIn(
            viewModelScope,
            SharingStarted.WhileSubscribed(5_000),
            com.mesbesn.anchor.settings.AppSettings.DEFAULT_REMINDER_HOUR,
        )

    fun setTheme(choice: com.mesbesn.anchor.settings.ThemeChoice) = viewModelScope.launch {
        appSettings.setTheme(choice)
    }

    /**
     * Moving the hour re-arms the alarm immediately.
     *
     * Without that, a change made at nine in the morning would not take effect
     * until the following day -- the alarm already sitting there still points
     * at the old hour -- and the setting would look broken in exactly the way
     * that makes people stop trusting settings.
     */
    fun setReminderHour(hour: Int) = viewModelScope.launch {
        appSettings.setReminderHour(hour)
        com.mesbesn.anchor.people.PersonReminderAlarm.scheduleNext(getApplication())
    }

    // ---- calendar morning summary -------------------------------------

    val morningSummary: StateFlow<Boolean> =
        appSettings.morningSummary.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), true)

    val morningMinute: StateFlow<Int> =
        appSettings.morningMinute.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), com.mesbesn.anchor.calendar.DEFAULT_MORNING_MINUTE)

    /** Re-arms at once, like the person reminder's hour. */
    fun setMorningSummary(on: Boolean) = viewModelScope.launch {
        appSettings.setMorningSummary(on)
        com.mesbesn.anchor.calendar.MorningSummaryAlarm.scheduleNext(getApplication())
    }

    fun setMorningMinute(minute: Int) = viewModelScope.launch {
        appSettings.setMorningMinute(minute)
        com.mesbesn.anchor.calendar.MorningSummaryAlarm.scheduleNext(getApplication())
    }

    // ---- goals -------------------------------------------------------

    private val goalsRepository = com.mesbesn.anchor.goals.GoalsRepository.get(app)

    /**
     * A cached summary the website computes. The phone writes nothing here,
     * so there is no state to hold beyond the flow itself.
     */
    val goals: StateFlow<com.mesbesn.anchor.goals.GoalsView> =
        goalsRepository.view.stateIn(
            viewModelScope,
            SharingStarted.WhileSubscribed(5_000),
            com.mesbesn.anchor.goals.GoalsView(emptyList()),
        )

    /** Asked for on arrival at the screen: a stale count is worse than a wait. */
    fun refreshGoals() = viewModelScope.launch {
        SyncManager.get(getApplication()).refreshGoals()
    }

    // ---- ideas -------------------------------------------------------

    private val ideaRepository = com.mesbesn.anchor.ideas.IdeaRepository.get(app)

    val ideas: StateFlow<List<com.mesbesn.anchor.data.Idea>> =
        ideaRepository.ideas()
            .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), emptyList())

    /**
     * Ticks while an Ideas screen is open so a countdown stays honest.
     *
     * A minute is as fine as the wait is ever shown, and a screen that is not
     * being looked at should not be waking anything up — [SharingStarted] does
     * that part, since nothing collects this unless a screen is subscribed.
     */
    val now: StateFlow<Long> = kotlinx.coroutines.flow.flow {
        while (true) {
            emit(System.currentTimeMillis())
            kotlinx.coroutines.delay(60_000)
        }
    }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), System.currentTimeMillis())

    /** Takes the server's view of the ideas. Quiet when offline: the copy stands. */
    fun refreshIdeas() = viewModelScope.launch { ideaRepository.refresh() }

    // ---- money -------------------------------------------------------

    private val moneyRepository = com.mesbesn.anchor.money.MoneyRepository.get(app)

    val moneyEntries: StateFlow<List<com.mesbesn.anchor.data.MoneyEntry>> =
        moneyRepository.entries.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), emptyList())

    val subscriptions: StateFlow<List<com.mesbesn.anchor.data.Subscription>> =
        moneyRepository.subscriptions.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), emptyList())

    val accounts: StateFlow<List<com.mesbesn.anchor.data.Account>> =
        moneyRepository.accounts.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), emptyList())

    val moneyReminder: StateFlow<Boolean> =
        appSettings.moneyReminder.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), false)

    fun addMoney(amountMinor: Long, income: Boolean, category: String, account: String, toAccount: String?, note: String?, localDate: String) =
        viewModelScope.launch { moneyRepository.add(amountMinor, income, category, account, toAccount, note, localDate) }

    val weeklyBudget: StateFlow<Long> =
        appSettings.weeklyBudget.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), com.mesbesn.anchor.money.DEFAULT_WEEKLY_BUDGET)

    val monthlyBudget: StateFlow<Long> =
        appSettings.monthlyBudget.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), 0L)

    fun setBudgets(weekly: Long, monthly: Long) = viewModelScope.launch { moneyRepository.setBudgets(weekly, monthly) }

    suspend fun exportMoney(): String = moneyRepository.exportJson()

    fun updateMoney(id: Long, amountMinor: Long, income: Boolean, category: String, account: String, toAccount: String?, note: String?, localDate: String) =
        viewModelScope.launch { moneyRepository.update(id, amountMinor, income, category, account, toAccount, note, localDate) }

    fun deleteMoney(id: Long) = viewModelScope.launch { moneyRepository.delete(id) }
    fun restoreMoney(id: Long) = viewModelScope.launch { moneyRepository.restore(id) }

    fun addSubscription(
        name: String,
        amountMinor: Long,
        interval: com.mesbesn.anchor.data.Interval,
        start: java.time.LocalDate,
        account: String,
    ) = viewModelScope.launch { moneyRepository.addSubscription(name, amountMinor, interval, start, account) }

    fun endSubscription(id: Long) = viewModelScope.launch { moneyRepository.endSubscription(id) }
    fun reopenSubscription(id: Long) = viewModelScope.launch { moneyRepository.reopenSubscription(id) }

    /** Calls back with false, and saves nothing, if a live account already has the name. */
    fun saveAccount(
        existing: com.mesbesn.anchor.data.Account?,
        name: String,
        kind: com.mesbesn.anchor.data.AccountKind,
        openingMinor: Long,
        percent: Double,
        color: String?,
        done: (Boolean) -> Unit,
    ) = viewModelScope.launch {
        done(
            if (existing == null) moneyRepository.addAccount(name, kind, openingMinor, percent, color)
            else moneyRepository.updateAccount(existing, name, kind, openingMinor, percent, color),
        )
    }

    fun removeAccount(id: Long) = viewModelScope.launch { moneyRepository.removeAccount(id) }
    fun restoreAccount(id: Long) = viewModelScope.launch { moneyRepository.restoreAccount(id) }

    fun setMoneyReminder(on: Boolean) = viewModelScope.launch { appSettings.setMoneyReminder(on) }

    // ---- the jar -----------------------------------------------------

    private val jarRepository = com.mesbesn.anchor.money.JarRepository.get(app)

    /**
     * Everything the Jar shows, read fresh from the entries, the weeks, the
     * claims and the budget. Today is read at each change, so a week that
     * closed while the app was open counts on the next one.
     */
    val jar: StateFlow<JarUi> = kotlinx.coroutines.flow.combine(
        kotlinx.coroutines.flow.combine(moneyRepository.entries, jarRepository.goals, jarRepository.claimed, ::Triple),
        kotlinx.coroutines.flow.combine(jarRepository.weekLimits, jarRepository.start, ::Pair),
        kotlinx.coroutines.flow.combine(appSettings.weeklyBudget, appSettings.monthlyBudget, ::Pair),
    ) { (entries, goals, claimed), (limits, start), (weekly, monthly) ->
        JarUi.from(entries, goals, claimed, limits, start, weekly, monthly, java.time.LocalDate.now())
    }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), JarUi.EMPTY)

    /** Writes down the limits of weeks that closed since the Jar was last looked at. */
    fun settleJar() = viewModelScope.launch { jarRepository.settleWeeks() }

    fun saveJarGoal(
        existing: com.mesbesn.anchor.data.JarGoal?,
        slot: Int,
        name: String,
        priceMinor: Long,
        link: String?,
        photo: android.net.Uri?,
        done: () -> Unit,
    ) = viewModelScope.launch {
        jarRepository.saveGoal(existing, slot, name, priceMinor, link, photo)
        done()
    }

    fun claimJarGoal(goal: com.mesbesn.anchor.data.JarGoal) = viewModelScope.launch { jarRepository.claim(goal) }
    fun unclaimJarGoal(id: Long) = viewModelScope.launch { jarRepository.unclaim(id) }
    fun resetJarGoals() = viewModelScope.launch { jarRepository.resetGoals() }
    fun deleteJarGoal(goal: com.mesbesn.anchor.data.JarGoal) = viewModelScope.launch { jarRepository.deleteGoal(goal) }

    val habits: StateFlow<List<HabitView>> =
        habitRepository.habits()
            .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), emptyList())

    fun addHabit(title: String, note: String?, entrySyncId: String?, atTime: String?, goal: com.mesbesn.anchor.habits.GoalInput? = null) =
        viewModelScope.launch {
            habitRepository.create(title, note, entrySyncId, atTime, goal)
        }

    fun editHabit(habitSyncId: String, title: String, note: String?, bump: Bump, atTime: String?, goal: com.mesbesn.anchor.habits.GoalInput? = null) =
        viewModelScope.launch {
            habitRepository.edit(habitSyncId, title, note, bump, atTime, goal)
        }

    fun setHabitAmount(habitSyncId: String, amount: Int) = viewModelScope.launch {
        habitRepository.setAmount(habitSyncId, amount)
    }

    fun finishHabitGoal(habitSyncId: String, next: com.mesbesn.anchor.habits.GoalInput?, nextTitle: String?) = viewModelScope.launch {
        habitRepository.finishGoal(habitSyncId, next, nextTitle)
    }

    fun setHabitArchived(habitSyncId: String, archived: Boolean) = viewModelScope.launch {
        habitRepository.setArchived(habitSyncId, archived)
    }

    fun reorderHabits(orderedSyncIds: List<String>) = viewModelScope.launch {
        habitRepository.reorder(orderedSyncIds)
    }

    fun toggleHabit(habitSyncId: String, done: Boolean) = viewModelScope.launch {
        habitRepository.setDone(habitSyncId, done)
    }

    fun add(
        lesson: String,
        quote: String,
        author: String?,
        whatHappened: String?,
        whatIFelt: String?,
        photo: android.net.Uri? = null,
    ) = viewModelScope.launch {
        val id = engine.addEntry(lesson, quote, author, whatHappened, whatIFelt)
        if (photo != null) attachPhotoNow(id, photo)
    }

    /** A photo for a lesson, picked in Review or on its detail page. */
    fun attachPhoto(entryId: Long, uri: android.net.Uri) = viewModelScope.launch { attachPhotoNow(entryId, uri) }

    private suspend fun attachPhotoNow(entryId: Long, uri: android.net.Uri) {
        if (com.mesbesn.anchor.photos.EntryPhotos(getApplication()).attach(entryId, uri)) {
            SyncManager.get(getApplication()).syncNowAsync()
        }
    }

    fun rate(entryId: Long, rating: Int) = viewModelScope.launch {
        engine.rate(entryId, rating)
    }

    fun completeRetirement(entryId: Long, note: String) = viewModelScope.launch {
        engine.completeRetirement(entryId, note)
    }

    // ---- thought notes ------------------------------------------------

    private val notesRepository = com.mesbesn.anchor.notes.NotesRepository.get(app)

    val notes: StateFlow<List<com.mesbesn.anchor.data.ThoughtNote>> =
        notesRepository.notes.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), emptyList())

    fun saveNote(
        syncId: String?,
        field: String,
        title: String,
        body: String,
        done: (String) -> Unit = {},
    ) = viewModelScope.launch {
        val id = notesRepository.save(syncId, field, title, body)
        done(id)
    }

    fun deleteNote(syncId: String) = viewModelScope.launch {
        notesRepository.delete(syncId)
    }

    fun analyzeNote(
        syncId: String?,
        field: String,
        title: String,
        body: String,
        done: (String?, String?) -> Unit,
    ) = viewModelScope.launch {
        val result = notesRepository.analyze(syncId, field, title, body)
        done(result.getOrNull(), result.exceptionOrNull()?.message)
    }

    /** Called when the app comes to the foreground, in case an alarm was missed. */
    fun refresh() = viewModelScope.launch {
        engine.advance()
        SyncManager.get(getApplication()).syncNowAsync()
    }
}
