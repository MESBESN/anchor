package com.mesbesn.anchor.themes

import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** The phone reads GET /api/themes the way lib/themes.ts writes it. */
class ThemeParseTest {

    private val reply = """
        {"maxActive":3,"themes":[
          {"clientId":"sketch","title":"Sketching","color":"#4f7cac","status":"active","waiting":false,
           "retiredAt":null,"progress":0.4,"summary":"1 of 2 steps","blockTitle":"Block 1",
           "roadmap":{"levels":[{"title":"Block 1","motto":"Draw what is there."}],
             "nodes":[{"clientId":"s1","title":"Contour","state":"done","bonus":false},
                      {"clientId":"s2","title":"Values","state":"available","bonus":false}]},
           "stepTests":{"s1":{"kind":"step","target":"s1","questionCount":1,"state":"ready","nextAvailableAt":null,
             "testsTaken":0,"rung":1,"lastScore":null,"lastOutOf":null,"passScore":1}},
           "books":[{"clientId":"b","kind":"book","title":"Seeing","author":"An Author","url":null,"minutes":null,
             "week":null,"done":false,"doneOn":null,"test":null,
             "chapters":[{"clientId":"b1","kind":"chapter","title":"Edges","author":null,"url":null,"minutes":null,
               "week":1,"done":true,"doneOn":"2027-01-05","test":{"kind":"chapter","target":"b1","questionCount":2,
               "state":"waiting","nextAvailableAt":1800000000000,"testsTaken":1,"rung":2,"lastScore":2,"lastOutOf":2,
               "passScore":2}}]}],
           "videos":[{"clientId":"v","kind":"video","title":"Values","author":null,"url":"https://example.com",
             "minutes":10,"week":10,"done":false,"doneOn":null,"test":null}]},
          {"clientId":"old","title":"Old","color":"#777777","status":"retired","waiting":false,
           "retiredAt":"2026-12-01T00:00:00Z","progress":1,"summary":"","blockTitle":null,
           "roadmap":{"levels":[],"nodes":[]},"stepTests":{},"books":[],"videos":[]}
        ]}
    """.trimIndent()

    @Test
    fun readsThemesBooksVideosAndTests() {
        val state = ThemesState(loaded = true, themes = ThemeRepository.parseThemes(JSONObject(reply)))
        assertEquals(listOf("sketch"), state.active.map { it.clientId })
        assertEquals(listOf("old"), state.retired.map { it.clientId })
        assertFalse(state.full)

        val theme = state.active.single()
        assertEquals("Draw what is there.", theme.motto)
        assertEquals(1, theme.books.single().chaptersDone)
        val chapterTest = theme.books.single().chapters.single().test!!
        assertFalse(chapterTest.ready)
        assertEquals(1_800_000_000_000L, chapterTest.nextAvailableAt)
        assertTrue(theme.steps.first().test!!.ready)
        assertNull(theme.steps.last().test)
        assertEquals(10, theme.videos.single().week)
        assertEquals(listOf("Contour", "Seeing: Edges"), theme.tests.map { it.first })
    }

    @Test
    fun threeActiveIsFull() {
        val one = ThemeRepository.parseThemes(JSONObject(reply)).first()
        val state = ThemesState(true, listOf(one, one.copy(clientId = "b"), one.copy(clientId = "c")))
        assertTrue(state.full)
    }
}
