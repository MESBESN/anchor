package com.mesbesn.anchor.ocr

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * The label splitting has to survive handwriting recognition, so most of these
 * feed it text that has already been mangled the way a real scan mangles it.
 */
class PageParserTest {

    @Test
    fun `reads a clean page`() {
        val page = PageParser.parse(
            """
            QUOTE:
            A soft answer turneth away wrath
            AUTHOR:
            Proverbs
            LESSON:
            Do not answer anger with anger
            HAPPENED:
            Argued with dad about the car
            FELT:
            Ashamed an hour later
            """.trimIndent(),
        )

        assertEquals("A soft answer turneth away wrath", page.quote)
        assertEquals("Proverbs", page.author)
        assertEquals("Do not answer anger with anger", page.lesson)
        assertEquals("Argued with dad about the car", page.happened)
        assertEquals("Ashamed an hour later", page.felt)
        assertEquals("", page.leftovers)
    }

    @Test
    fun `takes the value on the same line as the label`() {
        val page = PageParser.parse("QUOTE: Know thyself\nLESSON: Stop pretending")
        assertEquals("Know thyself", page.quote)
        assertEquals("Stop pretending", page.lesson)
    }

    @Test
    fun `survives misread labels`() {
        val page = PageParser.parse(
            """
            QU0TE:
            Know thyself
            LESSQN:
            Stop pretending otherwise
            HAPPEMED:
            A long argument
            """.trimIndent(),
        )
        assertEquals("Know thyself", page.quote)
        assertEquals("Stop pretending otherwise", page.lesson)
        assertEquals("A long argument", page.happened)
    }

    @Test
    fun `order on the page does not matter`() {
        val page = PageParser.parse("LESSON:\nBe slower\nQUOTE:\nFestina lente")
        assertEquals("Festina lente", page.quote)
        assertEquals("Be slower", page.lesson)
    }

    @Test
    fun `keeps values that run over several lines`() {
        val page = PageParser.parse(
            """
            QUOTE:
            Rather than love, than money,
            than fame, give me truth
            LESSON:
            Say the hard thing early
            """.trimIndent(),
        )
        assertEquals("Rather than love, than money,\nthan fame, give me truth", page.quote)
        assertEquals("Say the hard thing early", page.lesson)
    }

    @Test
    fun `text before any label becomes leftovers rather than vanishing`() {
        val page = PageParser.parse("28 July, raining\nQUOTE:\nKnow thyself")
        assertEquals("Know thyself", page.quote)
        assertEquals("28 July, raining", page.leftovers)
    }

    @Test
    fun `a page with no labels at all keeps every word`() {
        val page = PageParser.parse("Just some writing\nwith no labels on it")
        assertTrue(page.foundNoLabels)
        assertEquals("Just some writing\nwith no labels on it", page.leftovers)
    }

    @Test
    fun `strips quotation marks and a leading dash from the attribution`() {
        val page = PageParser.parse("QUOTE:\n“Know thyself”\nAUTHOR:\n— Socrates")
        assertEquals("Know thyself", page.quote)
        assertEquals("Socrates", page.author)
    }

    @Test
    fun `accepts a label whose colon was lost`() {
        val page = PageParser.parse("QUOTE\nKnow thyself\nLESSON\nStop pretending")
        assertEquals("Know thyself", page.quote)
        assertEquals("Stop pretending", page.lesson)
    }

    @Test
    fun `does not mistake ordinary prose for a label`() {
        // Without a colon the match has to be exact, so a line that merely
        // opens with a near-miss word stays part of the value above it.
        val page = PageParser.parse("LESSON:\nThe lessons I keep relearning\nQuoted people are not always right")
        assertEquals(
            "The lessons I keep relearning\nQuoted people are not always right",
            page.lesson,
        )
    }

    @Test
    fun `reports which fields it filled`() {
        val page = PageParser.parse("QUOTE: Know thyself\nLESSON: Stop pretending")
        assertEquals(listOf("quote", "lesson"), page.filled)
    }

    @Test
    fun `empty input yields nothing`() {
        assertTrue(PageParser.parse("").foundNoLabels)
        assertTrue(PageParser.parse("   \n  \n").foundNoLabels)
    }
}
