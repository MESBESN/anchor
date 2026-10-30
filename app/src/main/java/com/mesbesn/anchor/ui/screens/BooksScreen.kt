package com.mesbesn.anchor.ui.screens

import androidx.compose.animation.animateContentSize
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.CheckCircle
import androidx.compose.material.icons.rounded.RadioButtonUnchecked
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.unit.dp
import com.mesbesn.anchor.books.BookDetail
import com.mesbesn.anchor.books.BookSummary
import com.mesbesn.anchor.books.BooksState
import com.mesbesn.anchor.books.Chapter
import com.mesbesn.anchor.ui.AnchorBar
import com.mesbesn.anchor.ui.AnchorCard
import com.mesbesn.anchor.ui.AnchorField
import com.mesbesn.anchor.ui.HeaderAction
import com.mesbesn.anchor.ui.LipButton
import com.mesbesn.anchor.ui.Motion
import com.mesbesn.anchor.ui.RollingText
import com.mesbesn.anchor.ui.SectionLabel
import com.mesbesn.anchor.ui.theme.Gold
import com.mesbesn.anchor.ui.theme.GoldFace

/**
 * What the Books page can ask for. Each action reports back whether it went
 * through (`done(true)`), so the page can clear a field or move on; the
 * banner saying so, or saying why not, is the caller's.
 */
class BookActions(
    val refresh: () -> Unit,
    val openShelf: () -> Unit,
    val openExam: (BookSummary) -> Unit,
    val start: (slug: String, done: (Boolean) -> Unit) -> Unit,
    val markRead: (slug: String, ordinal: Int, done: (Boolean) -> Unit) -> Unit,
    val saveLesson: (slug: String, ordinal: Int, lesson: String, quote: String, done: (Boolean) -> Unit) -> Unit,
    val makeHabit: (slug: String, ordinal: Int, cue: String, response: String, done: (Boolean) -> Unit) -> Unit,
    /** [done] gets what to read next, or null when finishing failed. */
    val finish: (slug: String, note: String, done: (List<BookSummary>?) -> Unit) -> Unit,
)

/**
 * The fifth page: the book you are reading. Its next chapter is the big card
 * -- tap Read, write the one lesson it left, done -- with the chapters below
 * and the shelf a tap away. Exams that have come back round sit on top.
 *
 * [addRequests] counts presses of the home plus: it marks the next chapter
 * read, or puts the cursor in its lesson once it is.
 */
@Composable
fun BooksScreen(
    state: BooksState,
    contentPadding: PaddingValues,
    addRequests: Int,
    actions: BookActions,
) {
    LaunchedEffect(Unit) { actions.refresh() }

    // The chapter whose lesson was just saved: it stays on screen for a
    // moment, offering the habit, while the next chapter takes the big card.
    var justDone by rememberSaveable { mutableStateOf<Int?>(null) }
    var suggestions by remember { mutableStateOf<List<BookSummary>?>(null) }
    val lessonFocus = remember { FocusRequester() }

    val open = state.open
    var handled by rememberSaveable { mutableIntStateOf(addRequests) }
    LaunchedEffect(addRequests) {
        if (addRequests <= handled) return@LaunchedEffect
        handled = addRequests
        val next = open?.nextChapter ?: return@LaunchedEffect
        if (next.step == null || next.step == "read") actions.markRead(open.book.slug, next.ordinal) {}
        else runCatching { lessonFocus.requestFocus() }
    }

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(
            start = 20.dp,
            end = 20.dp,
            top = contentPadding.calculateTopPadding() + 8.dp,
            bottom = contentPadding.calculateBottomPadding() + 240.dp,
        ),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        item(key = "head") {
            Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                SectionLabel(if (open != null) "Reading" else "Books", Modifier.weight(1f))
                HeaderAction("Shelf", actions.openShelf)
            }
        }

        items(state.readyExams, key = { "exam-${it.slug}" }) { book ->
            AnchorCard(Modifier.fillMaxWidth(), onClick = { actions.openExam(book) }, face = MaterialTheme.colorScheme.primaryContainer) {
                SectionLabel("Exam ready")
                Spacer(Modifier.height(4.dp))
                Text(book.title, style = MaterialTheme.typography.titleMedium, color = MaterialTheme.colorScheme.onSurface)
                Text(
                    if (book.exam.testsTaken == 0) "Ten questions on the whole book." else "Back again. Last time ${book.exam.lastScore} of 10.",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
        }

        suggestions?.let { next ->
            item(key = "next") {
                NextBooks(next) { slug -> actions.start(slug) { ok -> if (ok) suggestions = null } }
            }
        }

        when {
            !state.loaded -> item(key = "loading") {
                Text("Loading…", style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
            open == null && suggestions == null -> item(key = "none") {
                AnchorCard(Modifier.fillMaxWidth()) {
                    Text("No book open", style = MaterialTheme.typography.titleMedium, color = MaterialTheme.colorScheme.onSurface)
                    Spacer(Modifier.height(4.dp))
                    Text(
                        "One book at a time. Pick one from the shelf.",
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                    Spacer(Modifier.height(14.dp))
                    LipButton("Open the shelf", actions.openShelf)
                }
            }
            open != null -> {
                item(key = "book") { BookHeader(open) }
                justDone?.let { ordinal ->
                    open.chapters.firstOrNull { it.ordinal == ordinal && it.complete }?.let { chapter ->
                        item(key = "done-${chapter.ordinal}") {
                            JustDone(
                                chapter = chapter,
                                onHabit = { cue, response, done -> actions.makeHabit(open.book.slug, chapter.ordinal, cue, response, done) },
                                onDismiss = { justDone = null },
                            )
                        }
                    }
                }
                val next = open.nextChapter
                if (next != null) {
                    item(key = "next-${next.ordinal}") {
                        NextChapter(
                            book = open.book,
                            chapter = next,
                            lessonFocus = lessonFocus,
                            onRead = { done -> actions.markRead(open.book.slug, next.ordinal, done) },
                            onLesson = { lesson, quote, done ->
                                actions.saveLesson(open.book.slug, next.ordinal, lesson, quote) { ok ->
                                    if (ok) justDone = next.ordinal
                                    done(ok)
                                }
                            },
                        )
                    }
                } else {
                    item(key = "finish") {
                        FinishBook(open) { note, done ->
                            actions.finish(open.book.slug, note) { next ->
                                if (next != null) {
                                    suggestions = next
                                    justDone = null
                                }
                                done(next != null)
                            }
                        }
                    }
                }
                item(key = "contents") { SectionLabel("Contents", Modifier.padding(top = 10.dp)) }
                items(open.chapters, key = { "ch-${it.ordinal}" }) { chapter ->
                    ChapterRow(
                        chapter = chapter,
                        isNext = chapter.ordinal == open.nextOrdinal,
                        onHabit = { cue, response, done -> actions.makeHabit(open.book.slug, chapter.ordinal, cue, response, done) },
                    )
                }
            }
        }
    }
}

@Composable
private fun BookHeader(open: BookDetail) {
    val book = open.book
    AnchorCard(Modifier.fillMaxWidth()) {
        Text(book.title, style = MaterialTheme.typography.headlineSmall, color = MaterialTheme.colorScheme.onSurface)
        Text(book.author, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
        Spacer(Modifier.height(12.dp))
        RollingText(
            "${book.completedCount} of ${book.sectionCount} ${book.unit}s",
            style = MaterialTheme.typography.labelLarge,
            color = Gold,
        )
        Spacer(Modifier.height(6.dp))
        AnchorBar(if (book.sectionCount == 0) 0f else book.completedCount.toFloat() / book.sectionCount)
    }
}

private fun chapterName(book: BookSummary, chapter: Chapter): String =
    listOf(book.unit.replaceFirstChar { it.uppercase() }, chapter.label).filter { it.isNotBlank() }.joinToString(" ")

/** The big card: the chapter to do next, and the one thing it asks for now. */
@Composable
private fun NextChapter(
    book: BookSummary,
    chapter: Chapter,
    lessonFocus: FocusRequester,
    onRead: (done: (Boolean) -> Unit) -> Unit,
    onLesson: (lesson: String, quote: String, done: (Boolean) -> Unit) -> Unit,
) {
    var lesson by rememberSaveable(chapter.ordinal) { mutableStateOf("") }
    var quote by rememberSaveable(chapter.ordinal) { mutableStateOf("") }
    var busy by remember(chapter.ordinal, chapter.step) { mutableStateOf(false) }
    AnchorCard(Modifier.fillMaxWidth().animateContentSize(Motion.settle()), face = MaterialTheme.colorScheme.surface) {
        SectionLabel("Next · ${chapterName(book, chapter)}")
        Spacer(Modifier.height(6.dp))
        Text(chapter.title, style = MaterialTheme.typography.titleLarge, color = MaterialTheme.colorScheme.onSurface)
        if (chapter.blurb.isNotBlank()) {
            Spacer(Modifier.height(4.dp))
            Text(chapter.blurb, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
        Spacer(Modifier.height(16.dp))
        if (chapter.step == null || chapter.step == "read") {
            LipButton(
                "I've read it",
                { busy = true; onRead { busy = false } },
                modifier = Modifier.fillMaxWidth(),
                loading = busy,
                buzz = com.mesbesn.anchor.ui.Buzz.Confirm,
            )
        } else {
            SectionLabel("The lesson, from memory")
            Spacer(Modifier.height(6.dp))
            AnchorField(
                lesson,
                { lesson = it },
                modifier = Modifier.focusRequester(lessonFocus),
                placeholder = "The one thing it left you",
                lines = 2,
            )
            Spacer(Modifier.height(10.dp))
            AnchorField(quote, { quote = it }, placeholder = "A quote, if a line landed", lines = 2)
            Spacer(Modifier.height(14.dp))
            LipButton(
                "Save the lesson",
                {
                    busy = true
                    onLesson(lesson, quote) { ok ->
                        busy = false
                        if (ok) { lesson = ""; quote = "" }
                    }
                },
                modifier = Modifier.fillMaxWidth(),
                enabled = lesson.isNotBlank(),
                loading = busy,
                buzz = com.mesbesn.anchor.ui.Buzz.Confirm,
            )
        }
    }
}

/** The chapter just finished: its lesson, and the offer to make it a habit. */
@Composable
private fun JustDone(chapter: Chapter, onHabit: (String, String, (Boolean) -> Unit) -> Unit, onDismiss: () -> Unit) {
    AnchorCard(Modifier.fillMaxWidth().animateContentSize(Motion.settle()), face = MaterialTheme.colorScheme.primaryContainer) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            SectionLabel("Done · ${chapter.title}", Modifier.weight(1f))
            HeaderAction("Close", onDismiss)
        }
        chapter.lesson?.let { Text(it, style = MaterialTheme.typography.bodyLarge, color = MaterialTheme.colorScheme.onSurface) }
        Spacer(Modifier.height(10.dp))
        if (chapter.habit != null) {
            Text("Habit: ${chapter.habit}", style = MaterialTheme.typography.bodyMedium, color = Gold)
        } else {
            HabitOffer(chapter.commitKind, onHabit)
        }
    }
}

/** "Make it a habit": a link that opens two fields, When and I. */
@Composable
private fun HabitOffer(commitKind: String, onHabit: (String, String, (Boolean) -> Unit) -> Unit) {
    var open by rememberSaveable { mutableStateOf(false) }
    var cue by rememberSaveable { mutableStateOf("") }
    var response by rememberSaveable { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    if (!open) {
        LipButton("Make it a habit", { open = true }, secondary = true)
        return
    }
    SectionLabel("When…")
    Spacer(Modifier.height(6.dp))
    AnchorField(cue, { cue = it }, placeholder = "I sit down to work")
    Spacer(Modifier.height(10.dp))
    SectionLabel(if (commitKind == "act") "…I" else "…I see it as")
    Spacer(Modifier.height(6.dp))
    AnchorField(response, { response = it }, placeholder = if (commitKind == "act") "write one line first" else "a chance, not a test")
    Spacer(Modifier.height(14.dp))
    Row(verticalAlignment = Alignment.CenterVertically) {
        HeaderAction("Not now", { open = false })
        Spacer(Modifier.weight(1f))
        LipButton(
            "Make the habit",
            { busy = true; onHabit(cue, response) { ok -> busy = false; if (ok) open = false } },
            enabled = cue.isNotBlank() && response.isNotBlank(),
            loading = busy,
            buzz = com.mesbesn.anchor.ui.Buzz.Confirm,
        )
    }
}

@Composable
private fun ChapterRow(chapter: Chapter, isNext: Boolean, onHabit: (String, String, (Boolean) -> Unit) -> Unit) {
    if (chapter.isGroup) {
        Text(
            listOf(chapter.label, chapter.title).filter { it.isNotBlank() }.joinToString(" · "),
            style = MaterialTheme.typography.labelLarge,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            modifier = Modifier.padding(top = 8.dp),
        )
        return
    }
    var expanded by rememberSaveable(chapter.ordinal) { mutableStateOf(false) }
    AnchorCard(
        Modifier.fillMaxWidth().animateContentSize(Motion.settle()),
        onClick = if (chapter.complete) ({ expanded = !expanded }) else null,
        padding = 14.dp,
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Icon(
                if (chapter.complete) Icons.Rounded.CheckCircle else Icons.Rounded.RadioButtonUnchecked,
                contentDescription = if (chapter.complete) "Done" else null,
                tint = if (chapter.complete) GoldFace else if (isNext) Gold else MaterialTheme.colorScheme.outline,
                modifier = Modifier.size(22.dp),
            )
            Spacer(Modifier.width(12.dp))
            Column(Modifier.weight(1f)) {
                Text(
                    listOf(chapter.label, chapter.title).filter { it.isNotBlank() }.joinToString(". "),
                    style = MaterialTheme.typography.bodyLarge,
                    color = MaterialTheme.colorScheme.onSurface,
                )
                if (chapter.lesson != null) {
                    Text(chapter.lesson, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
            }
        }
        if (expanded && chapter.complete) {
            Spacer(Modifier.height(10.dp))
            if (chapter.habit != null) {
                Text("Habit: ${chapter.habit}", style = MaterialTheme.typography.bodyMedium, color = Gold)
            } else {
                HabitOffer(chapter.commitKind, onHabit)
            }
        }
    }
}

@Composable
private fun FinishBook(open: BookDetail, onFinish: (String, (Boolean) -> Unit) -> Unit) {
    var note by rememberSaveable { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    AnchorCard(Modifier.fillMaxWidth(), face = MaterialTheme.colorScheme.primaryContainer) {
        SectionLabel("That was the last one")
        Spacer(Modifier.height(6.dp))
        Text(
            "Every ${open.book.unit} of ${open.book.title} has its lesson. Anything to say before it closes?",
            style = MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.onSurface,
        )
        Spacer(Modifier.height(10.dp))
        AnchorField(note, { note = it }, placeholder = "A closing word, if you like", lines = 3)
        Spacer(Modifier.height(14.dp))
        LipButton(
            "Finish the book",
            { busy = true; onFinish(note) { busy = false } },
            modifier = Modifier.fillMaxWidth(),
            loading = busy,
            buzz = com.mesbesn.anchor.ui.Buzz.Confirm,
        )
    }
}

@Composable
private fun NextBooks(next: List<BookSummary>, onStart: (String) -> Unit) {
    AnchorCard(Modifier.fillMaxWidth()) {
        SectionLabel("Finished. What next?")
        Spacer(Modifier.height(8.dp))
        if (next.isEmpty()) {
            Text("That was the last unread book on the shelf.", style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
        next.forEach { book ->
            Row(Modifier.fillMaxWidth().padding(vertical = 6.dp), verticalAlignment = Alignment.CenterVertically) {
                Column(Modifier.weight(1f)) {
                    Text(book.title, style = MaterialTheme.typography.titleMedium, color = MaterialTheme.colorScheme.onSurface)
                    Text(book.author, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
                LipButton("Start", { onStart(book.slug) }, secondary = true)
            }
        }
    }
}
