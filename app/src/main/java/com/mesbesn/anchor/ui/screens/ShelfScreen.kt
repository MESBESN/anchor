package com.mesbesn.anchor.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.mesbesn.anchor.books.BookSummary
import com.mesbesn.anchor.books.ExamState
import com.mesbesn.anchor.ui.AnchorCard
import com.mesbesn.anchor.ui.LipButton
import com.mesbesn.anchor.ui.ScreenHeader
import com.mesbesn.anchor.ui.SectionLabel
import com.mesbesn.anchor.ui.theme.Gold

private val LEVELS = listOf("foundation" to "Foundation", "intermediate" to "Intermediate", "advanced" to "Advanced")

/**
 * Every book, easiest tier first. One is read at a time, so Start appears only
 * while nothing is open; the open book can be set aside, and a finished one
 * shows its exam when it has come back round.
 */
@Composable
fun ShelfScreen(
    shelf: List<BookSummary>,
    onBack: () -> Unit,
    onStart: (BookSummary) -> Unit,
    onSetAside: (BookSummary) -> Unit,
    onExam: (BookSummary) -> Unit,
) {
    val anyOpen = shelf.any { it.reading }
    LazyColumn(
        modifier = Modifier.fillMaxSize().background(MaterialTheme.colorScheme.background).statusBarsPadding(),
        contentPadding = PaddingValues(horizontal = 20.dp, vertical = 16.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        item { ScreenHeader("Shelf", onBack, subtitle = "One book at a time.") }
        LEVELS.forEach { (level, name) ->
            val books = shelf.filter { it.level == level }.sortedBy { it.number }
            if (books.isEmpty()) return@forEach
            item(key = level) { SectionLabel(name, Modifier.padding(top = 12.dp, bottom = 2.dp)) }
            items(books, key = { it.slug }) { book ->
                ShelfRow(book, canStart = !anyOpen && book.startable, onStart, onSetAside, onExam)
            }
        }
    }
}

@Composable
private fun ShelfRow(
    book: BookSummary,
    canStart: Boolean,
    onStart: (BookSummary) -> Unit,
    onSetAside: (BookSummary) -> Unit,
    onExam: (BookSummary) -> Unit,
) {
    AnchorCard(Modifier.fillMaxWidth(), padding = 14.dp) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f)) {
                Text(book.title, style = MaterialTheme.typography.titleMedium, color = MaterialTheme.colorScheme.onSurface)
                Text(book.author, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                Spacer(Modifier.height(4.dp))
                val state = when {
                    book.pendingContents != null -> "contents pending"
                    book.status == "finished" -> when (book.exam.state) {
                        ExamState.READY -> "finished · exam ready"
                        ExamState.COMING -> "finished · exam coming"
                        ExamState.WAITING -> "finished · last exam ${book.exam.lastScore} of 10"
                        ExamState.LOCKED -> "finished"
                    }
                    book.reading -> "reading · ${book.completedCount} of ${book.sectionCount}"
                    book.status == "set_aside" -> "set aside · ${book.completedCount} of ${book.sectionCount}"
                    else -> "${book.sectionCount} ${book.unit}s"
                }
                Text(
                    state,
                    style = MaterialTheme.typography.labelMedium,
                    color = if (book.reading || book.exam.state == ExamState.READY) Gold else MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
            Spacer(Modifier.width(10.dp))
            when {
                book.exam.state == ExamState.READY -> LipButton("Exam", { onExam(book) })
                book.reading -> LipButton("Set aside", { onSetAside(book) }, secondary = true)
                canStart -> LipButton(if (book.status == "set_aside") "Resume" else "Start", { onStart(book) }, secondary = true)
            }
        }
    }
}
