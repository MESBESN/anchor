package com.mesbesn.anchor.notes

import com.mesbesn.anchor.data.ThoughtNote
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class NotesMathTest {

    @Test
    fun contentHashMatchesWebGoldenVector() {
        assertEquals(
            "40d48365e06ad005",
            noteContentHash("Economics", "Inflation is driven by demand and expectations."),
        )
        assertEquals(
            noteContentHash(" Philosophy ", "  Stoicism teaches control. "),
            noteContentHash("philosophy", "Stoicism teaches control."),
        )
    }

    @Test
    fun parseAnalysisSupportsSingleAndMultipleTopics() {
        val json = """
            {
              "provider": "Gemini",
              "model": "gemini-2.5-flash",
              "analyzedAt": "2026-12-04T12:00:00Z",
              "topics": [
                {
                  "topicName": "Demand-Pull Inflation",
                  "youtubeQuery": "",
                  "yourTake": "Excess demand lifts prices.",
                  "supporting": "Low rates boost spending past capacity.",
                  "opposing": "Supply shocks often dominate price spikes.",
                  "balanced": "Demand and supply interact over a cycle."
                },
                {
                  "topicName": "Central Bank Credibility",
                  "youtubeQuery": "Central bank credibility inflation",
                  "yourTake": "Expectations anchor future inflation.",
                  "supporting": "Credible targeting mutes wage-price spirals.",
                  "opposing": "Fiscal dominance can override forward guidance.",
                  "balanced": "Credibility helps alongside fiscal discipline."
                }
              ]
            }
        """.trimIndent()

        val analysis = parseNoteAnalysis(json)
        assertNotNull(analysis)
        assertEquals("Gemini", analysis!!.provider)
        assertEquals(2, analysis.topics.size)
        assertEquals("Demand-Pull Inflation", analysis.topics[0].youtubeQuery)
        assertEquals("Central bank credibility inflation", analysis.topics[1].youtubeQuery)
    }

    @Test
    fun parseAnalysisRejectsInvalidPayloads() {
        assertNull(parseNoteAnalysis(null))
        assertNull(parseNoteAnalysis("not json"))
        assertNull(parseNoteAnalysis("""{"topics":[{"topicName":"Incomplete"}]}"""))
    }

    @Test
    fun youtubeUrlAndStalenessWork() {
        val topic = NoteTopicAnalysis(
            topicName = "Supply & Demand",
            youtubeQuery = "Supply & demand 101",
            yourTake = "Price clears markets.",
            supporting = "Matches empirical elasticity.",
            opposing = "Sticky wages slow clearing.",
            balanced = "Works best in competitive markets.",
        )
        assertEquals(
            "https://www.youtube.com/results?search_query=Supply+%26+demand+101",
            youtubeSearchUrl(topic),
        )

        val analysis = NoteAnalysis(listOf(topic), "Gemini", "gemini-2.5-flash", "2026-12-04T12:00:00Z")
        val note = ThoughtNote(
            field = "Economics",
            body = "Inflation is driven by demand and expectations.",
            analyzedBodyHash = "40d48365e06ad005",
        )
        assertFalse(isAnalysisStale(note, analysis))
        assertTrue(isAnalysisStale(note.copy(body = "Edited text"), analysis))
    }

    @Test
    fun displayTitleAndFieldsWork() {
        val topic = NoteTopicAnalysis(
            topicName = "Dichotomy of Control",
            youtubeQuery = "Dichotomy of control",
            yourTake = "Focus on what is yours.",
            supporting = "Reduces anxiety.",
            opposing = "Can underplay external change.",
            balanced = "Pair agency with action.",
        )
        val analysis = NoteAnalysis(listOf(topic), "Gemini", "gemini-2.5-flash", "")
        assertEquals("My Note", noteDisplayTitle(ThoughtNote(title = " My Note ", body = "abc"), analysis))
        assertEquals("Dichotomy of Control", noteDisplayTitle(ThoughtNote(title = "", body = "abc"), analysis))
        assertEquals("First line", noteDisplayTitle(ThoughtNote(title = "", body = "\n  First line\nSecond"), null))
        assertEquals("Untitled note", noteDisplayTitle(ThoughtNote(title = "", body = "   "), null))

        assertEquals(
            listOf("Art", "Philosophy"),
            extractFields(
                listOf(
                    ThoughtNote(field = " Philosophy "),
                    ThoughtNote(field = "philosophy"),
                    ThoughtNote(field = "Art"),
                    ThoughtNote(field = ""),
                ),
            ),
        )
    }
}
