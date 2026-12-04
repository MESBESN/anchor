package com.mesbesn.anchor.notes

import com.mesbesn.anchor.data.ThoughtNote
import java.net.URLEncoder

data class NoteTopicAnalysis(
    val topicName: String,
    val youtubeQuery: String,
    val yourTake: String,
    val supporting: String,
    val opposing: String,
    val balanced: String,
)

data class NoteAnalysis(
    val topics: List<NoteTopicAnalysis>,
    val provider: String,
    val model: String,
    val analyzedAt: String,
)

/**
 * Deterministic 64-bit FNV-1a (two 32-bit lanes) over UTF-8 bytes of normalized
 * field + body. Matches web/lib/notes.ts `noteContentHash` verbatim.
 */
fun noteContentHash(field: String, body: String): String {
    val normalized = "${field.trim().lowercase()}\n${body.trim()}"
    val bytes = normalized.toByteArray(Charsets.UTF_8)
    var h1 = 0x811c9dc5.toInt()
    var h2 = 0x9e3779b9.toInt()
    for (i in bytes.indices) {
        val b = bytes[i].toInt() and 0xff
        h1 = h1 xor b
        h1 *= 0x01000193
        h2 = h2 xor (b xor (i and 0xff))
        h2 *= 0x01000193
    }
    val p1 = (h1.toLong() and 0xffffffffL).toString(16).padStart(8, '0')
    val p2 = (h2.toLong() and 0xffffffffL).toString(16).padStart(8, '0')
    return "$p1$p2"
}

fun isAnalysisStale(note: ThoughtNote, analysis: NoteAnalysis?): Boolean {
    if (analysis == null || note.analyzedBodyHash.isNullOrBlank()) return false
    return note.analyzedBodyHash != noteContentHash(note.field, note.body)
}

fun youtubeSearchUrl(topic: NoteTopicAnalysis): String {
    val q = topic.youtubeQuery.trim().ifEmpty { topic.topicName.trim() }
    return "https://www.youtube.com/results?search_query=${URLEncoder.encode(q, "UTF-8")}"
}

fun noteDisplayTitle(note: ThoughtNote, analysis: NoteAnalysis?): String {
    val explicit = note.title.trim()
    if (explicit.isNotEmpty()) return explicit
    val firstTopic = analysis?.topics?.firstOrNull()?.topicName?.trim()
    if (!firstTopic.isNullOrEmpty()) return firstTopic
    val firstLine = note.body.lineSequence().map { it.trim() }.firstOrNull { it.isNotEmpty() }
        ?: return "Untitled note"
    return if (firstLine.length > 72) "${firstLine.take(71).trimEnd()}…" else firstLine
}

fun extractFields(notes: List<ThoughtNote>): List<String> {
    val seen = LinkedHashMap<String, String>()
    for (n in notes) {
        val trimmed = n.field.trim()
        if (trimmed.isEmpty()) continue
        val key = trimmed.lowercase()
        if (!seen.containsKey(key)) seen[key] = trimmed
    }
    return seen.values.sortedWith(String.CASE_INSENSITIVE_ORDER)
}

@Suppress("UNCHECKED_CAST")
fun parseNoteAnalysis(json: String?): NoteAnalysis? {
    if (json.isNullOrBlank()) return null
    val parsed = runCatching { MiniJsonParser(json).parseValue() }.getOrNull() as? Map<String, Any?> ?: return null
    val rawTopics = parsed["topics"] as? List<*> ?: return null
    val topics = buildList {
        for (item in rawTopics) {
            val map = item as? Map<String, Any?> ?: continue
            val topicName = (map["topicName"] as? String)?.trim().orEmpty()
            val supporting = (map["supporting"] as? String)?.trim().orEmpty()
            val opposing = (map["opposing"] as? String)?.trim().orEmpty()
            val balanced = (map["balanced"] as? String)?.trim().orEmpty()
            if (topicName.isEmpty() || supporting.isEmpty() || opposing.isEmpty() || balanced.isEmpty()) continue
            val youtubeQuery = (map["youtubeQuery"] as? String)?.trim().orEmpty().ifEmpty { topicName }
            val yourTake = (map["yourTake"] as? String)?.trim().orEmpty()
            add(
                NoteTopicAnalysis(
                    topicName = topicName,
                    youtubeQuery = youtubeQuery,
                    yourTake = yourTake,
                    supporting = supporting,
                    opposing = opposing,
                    balanced = balanced,
                ),
            )
            if (size >= 6) break
        }
    }
    if (topics.isEmpty()) return null
    return NoteAnalysis(
        topics = topics,
        provider = (parsed["provider"] as? String)?.trim().orEmpty().ifEmpty { "AI" },
        model = (parsed["model"] as? String)?.trim().orEmpty(),
        analyzedAt = (parsed["analyzedAt"] as? String)?.trim().orEmpty(),
    )
}

/** Tiny RFC-8259 JSON parser so NotesMath stays pure Kotlin and JVM-testable. */
private class MiniJsonParser(private val src: String) {
    private var i = 0

    fun parseValue(): Any? {
        skipWs()
        if (i >= src.length) throw IllegalArgumentException("Unexpected end")
        return when (src[i]) {
            '{' -> parseObject()
            '[' -> parseArray()
            '"' -> parseString()
            't' -> expectLiteral("true", true)
            'f' -> expectLiteral("false", false)
            'n' -> expectLiteral("null", null)
            else -> parseNumber()
        }
    }

    private fun parseObject(): Map<String, Any?> {
        i++ // '{'
        skipWs()
        val out = LinkedHashMap<String, Any?>()
        if (i < src.length && src[i] == '}') {
            i++
            return out
        }
        while (true) {
            skipWs()
            val key = parseString()
            skipWs()
            if (i >= src.length || src[i] != ':') throw IllegalArgumentException("Expected ':'")
            i++
            out[key] = parseValue()
            skipWs()
            if (i >= src.length) throw IllegalArgumentException("Unterminated object")
            when (src[i]) {
                ',' -> i++
                '}' -> {
                    i++
                    return out
                }
                else -> throw IllegalArgumentException("Expected ',' or '}'")
            }
        }
    }

    private fun parseArray(): List<Any?> {
        i++ // '['
        skipWs()
        val out = ArrayList<Any?>()
        if (i < src.length && src[i] == ']') {
            i++
            return out
        }
        while (true) {
            out.add(parseValue())
            skipWs()
            if (i >= src.length) throw IllegalArgumentException("Unterminated array")
            when (src[i]) {
                ',' -> i++
                ']' -> {
                    i++
                    return out
                }
                else -> throw IllegalArgumentException("Expected ',' or ']'")
            }
        }
    }

    private fun parseString(): String {
        if (i >= src.length || src[i] != '"') throw IllegalArgumentException("Expected '\"'")
        i++
        val sb = StringBuilder()
        while (i < src.length) {
            val c = src[i++]
            if (c == '"') return sb.toString()
            if (c == '\\') {
                if (i >= src.length) throw IllegalArgumentException("Unterminated escape")
                when (val esc = src[i++]) {
                    '"', '\\', '/' -> sb.append(esc)
                    'b' -> sb.append('\b')
                    'f' -> sb.append('\u000C')
                    'n' -> sb.append('\n')
                    'r' -> sb.append('\r')
                    't' -> sb.append('\t')
                    'u' -> {
                        val hex = src.substring(i, i + 4)
                        sb.append(hex.toInt(16).toChar())
                        i += 4
                    }
                    else -> throw IllegalArgumentException("Invalid escape \\$esc")
                }
            } else {
                sb.append(c)
            }
        }
        throw IllegalArgumentException("Unterminated string")
    }

    private fun expectLiteral(word: String, value: Any?): Any? {
        if (!src.startsWith(word, i)) throw IllegalArgumentException("Expected $word")
        i += word.length
        return value
    }

    private fun parseNumber(): Number {
        val start = i
        while (i < src.length && src[i] in "-0123456789.eE+") i++
        val token = src.substring(start, i)
        return token.toLongOrNull() ?: token.toDouble()
    }

    private fun skipWs() {
        while (i < src.length && src[i].isWhitespace()) i++
    }
}
