package com.mesbesn.anchor.ocr

import kotlin.math.min

/** A label written on the page, and the field it fills. */
enum class PageField(val keyword: String) {
    QUOTE("QUOTE"),
    AUTHOR("AUTHOR"),
    LESSON("LESSON"),
    HAPPENED("HAPPENED"),
    FELT("FELT"),
}

/**
 * What a photographed page turned into. Nothing here is an entry yet: it is a
 * draft to be corrected on screen, because a misread word saved into an entry
 * could never be fixed afterwards.
 */
data class ParsedPage(
    val quote: String = "",
    val author: String = "",
    val lesson: String = "",
    val happened: String = "",
    val felt: String = "",
    /** Text that belonged to no label. Shown rather than dropped. */
    val leftovers: String = "",
) {
    val foundNoLabels: Boolean
        get() = quote.isBlank() && author.isBlank() && lesson.isBlank() &&
            happened.isBlank() && felt.isBlank()

    /** Field names that were actually found, for telling you what it read. */
    val filled: List<String>
        get() = buildList {
            if (quote.isNotBlank()) add("quote")
            if (author.isNotBlank()) add("author")
            if (lesson.isNotBlank()) add("lesson")
            if (happened.isNotBlank()) add("what happened")
            if (felt.isNotBlank()) add("what you felt")
        }
}

/**
 * Splits a page of recognised text on its labels.
 *
 * The labels are matched *approximately*. Handwriting recognition mangles
 * characters, and a label is worth nothing if one bad stroke loses the field
 * under it, so `LESSQN:` and `QU0TE:` still bind. That tolerance is also why
 * the labels are words rather than single letters: there has to be enough of
 * the word left to be sure which one it was.
 *
 * Everything after a label belongs to it until the next label appears, so
 * values can run over as many lines as they like, and the labels can be
 * written on the page in any order.
 *
 * Splitting on a drawn divider line was considered and rejected: the
 * recogniser returns text, not strokes, and on ruled paper every printed rule
 * would read as a divider.
 */
object PageParser {

    /** A colon this far into a line is a label separator, not punctuation. */
    private const val MAX_LABEL_LENGTH = 14

    fun parse(raw: String): ParsedPage {
        val collected = linkedMapOf<PageField, StringBuilder>()
        val leftovers = StringBuilder()
        var current: PageField? = null

        for (line in raw.lines()) {
            val hit = labelOn(line)
            if (hit != null) {
                current = hit.field
                val target = collected.getOrPut(hit.field) { StringBuilder() }
                if (hit.rest.isNotBlank()) target.appendLine(hit.rest)
            } else {
                val target = current?.let { collected.getValue(it) } ?: leftovers
                target.appendLine(line)
            }
        }

        fun value(field: PageField) = collected[field]?.toString().orEmpty().tidy()

        return ParsedPage(
            quote = value(PageField.QUOTE).unquote(),
            author = value(PageField.AUTHOR).undash(),
            lesson = value(PageField.LESSON),
            happened = value(PageField.HAPPENED),
            felt = value(PageField.FELT),
            leftovers = leftovers.toString().tidy(),
        )
    }

    private data class Hit(val field: PageField, val rest: String)

    private fun labelOn(line: String): Hit? {
        val trimmed = line.trim()
        if (trimmed.isEmpty()) return null

        val colon = trimmed.indexOf(':')
        if (colon in 1..MAX_LABEL_LENGTH) {
            val field = match(trimmed.substring(0, colon), tolerant = true)
            if (field != null) return Hit(field, trimmed.substring(colon + 1).trim())
        }

        // The colon itself can be lost in the scan. Accept a bare label word,
        // but only on an exact match: without the colon there is nothing to
        // distinguish a label from a line that merely opens with the word.
        val firstSpace = trimmed.indexOf(' ')
        val head = if (firstSpace == -1) trimmed else trimmed.substring(0, firstSpace)
        if (head.length > MAX_LABEL_LENGTH) return null
        val field = match(head, tolerant = false) ?: return null
        return Hit(field, if (firstSpace == -1) "" else trimmed.substring(firstSpace + 1).trim())
    }

    private fun match(head: String, tolerant: Boolean): PageField? {
        val cleaned = head.uppercase().filter { it.isLetter() }
        if (cleaned.isEmpty()) return null
        return PageField.entries
            .map { it to distance(cleaned, it.keyword) }
            .minByOrNull { it.second }
            ?.takeIf { (field, d) -> d <= tolerance(field.keyword.length, tolerant) }
            ?.first
    }

    private fun tolerance(length: Int, tolerant: Boolean): Int = when {
        !tolerant -> 0
        length >= 6 -> 2
        else -> 1
    }

    /** Levenshtein distance, two rows at a time. */
    private fun distance(a: String, b: String): Int {
        if (a == b) return 0
        if (a.isEmpty()) return b.length
        if (b.isEmpty()) return a.length

        var previous = IntArray(b.length + 1) { it }
        var current = IntArray(b.length + 1)

        for (i in 1..a.length) {
            current[0] = i
            for (j in 1..b.length) {
                val substitution = previous[j - 1] + if (a[i - 1] == b[j - 1]) 0 else 1
                current[j] = min(min(current[j - 1] + 1, previous[j] + 1), substitution)
            }
            val swap = previous
            previous = current
            current = swap
        }
        return previous[b.length]
    }

    /** Drops blank lines at the edges and collapses runs of them inside. */
    private fun String.tidy(): String = trim()
        .lines()
        .joinToString("\n") { it.trim() }
        .replace(Regex("\n{3,}"), "\n\n")

    /** Quotation marks are on the page for you, not for the database. */
    private fun String.unquote(): String =
        trim().trim('"', '\'', '“', '”', '‘', '’', '«', '»').trim()

    /** An attribution often gets a dash in front of it by hand. */
    private fun String.undash(): String =
        trim().trimStart('-', '–', '—', '―').trim()
}
