package com.mesbesn.anchor.photos

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** The same cases as web/scripts/check-entry-photo.mjs. */
class PhotoPaletteTest {

    private fun solid(r: Int, g: Int, b: Int, n: Int = 100) =
        IntArray(n) { (0xFF shl 24) or (r shl 16) or (g shl 8) or b }

    @Test
    fun solidColourFallsBackForEveryRole() {
        assertEquals(listOf("#ff0000", "#ff0000", "#ff0000", "#660000", "#ff9999"), PhotoPalette.extract(solid(255, 0, 0)))
    }

    @Test
    fun paleCornerBecomesTheLightRole() {
        assertEquals(
            listOf("#141ec8", "#141ec8", "#141ec8", "#080c50", "#f0f0eb"),
            PhotoPalette.extract(solid(20, 30, 200, 60) + solid(240, 240, 235, 40)),
        )
    }

    @Test
    fun transparentPixelsAreIgnored() {
        val pixels = intArrayOf(0x00000000, (0xFF shl 24) or (10 shl 16) or (200 shl 8) or 10)
        assertEquals("#0ac80a", PhotoPalette.extract(pixels)[0])
    }

    @Test
    fun exactThemesMatchTheWebsite() {
        assertEquals(PhotoPalette.Theme("#ffffff", "#111111", "#585858", "#888888", "#000000"), PhotoPalette.theme(listOf("#ffffff")))
        assertEquals(PhotoPalette.Theme("#000000", "#ffffff", "#b3b3b3", "#666666", "#ffffff"), PhotoPalette.theme(listOf("#000000")))
        assertEquals(
            PhotoPalette.Theme("#1a2b4c", "#ffffff", "#c6cad2", "#e0a030", "#000000"),
            PhotoPalette.theme(listOf("#1a2b4c", "#e0a030")),
        )
        assertEquals("#999999", PhotoPalette.theme(listOf("#808080")).card)
    }

    @Test
    fun readableWhateverThePhoto() {
        fun hex(a: Int, b: Int, c: Int) = "#" + listOf(a, b, c).joinToString("") { it.toString(16).padStart(2, '0') }
        for (r in 0..255 step 51) for (g in 0..255 step 51) for (b in 0..255 step 51) {
            val theme = PhotoPalette.theme(listOf(hex(r, g, b), hex(b, r, g)))
            assertTrue("text on ${hex(r, g, b)}", PhotoPalette.textContrast(theme) >= 4.5)
            assertTrue("subtle on ${hex(r, g, b)}", PhotoPalette.subtleContrast(theme) >= 4.5)
            val accent = PhotoPalette.parseHex(theme.accent)!!
            assertTrue("accent on ${hex(r, g, b)}", PhotoPalette.contrast(accent, PhotoPalette.parseHex(theme.card)!!) >= 3.0)
            assertTrue("label on ${hex(r, g, b)}", PhotoPalette.contrast(PhotoPalette.parseHex(theme.onAccent)!!, accent) >= 4.5)
        }
        assertTrue(PhotoPalette.textContrast(PhotoPalette.theme(null)) >= 4.5)
    }

    @Test
    fun readsStoredPalettes() {
        assertEquals(List(5) { "#abcdef" }, PhotoPalette.read("[\"#ABCDEF\"]"))
        assertNull(PhotoPalette.read("nope"))
        assertNull(PhotoPalette.read("[\"#12345g\"]"))
        assertEquals("[\"#010203\",\"#ffffff\"]", PhotoPalette.toJson(listOf("#010203", "#ffffff")))
    }
}
