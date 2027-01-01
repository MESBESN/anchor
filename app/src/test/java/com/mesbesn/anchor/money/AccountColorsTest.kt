package com.mesbesn.anchor.money

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class AccountColorsTest {
    @Test fun tenColoursAndKindDefaults() {
        assertEquals(10, ACCOUNT_COLORS.size)
        assertEquals("#c9a227", accountColor(null, "CARD"))
        assertEquals("#2f6fde", accountColor(null, "BANK"))
        assertEquals("#123456", accountColor("#123456", "BANK"))
        assertEquals("#2f6fde", accountColor("red", "BANK"))
    }

    @Test fun normalising() {
        assertEquals("#1f9d8b", normalColor("#1F9D8B"))
        assertNull(normalColor("#12345"))
        assertNull(normalColor(null))
        assertEquals(0xFF1F9D8BL, colorArgb("#1f9d8b"))
    }

    @Test fun shadingMatchesTheWebsite() {
        assertEquals("#ffffff", shade("#000000", 1.0))
        assertEquals("#000000", shade("#ffffff", -1.0))
        assertEquals("#808080", shade("#000000", 0.5))
    }

    @Test fun hsv() {
        assertEquals("#ff0000", hsvColor(0f, 1f, 1f))
        assertEquals("#00ff00", hsvColor(120f, 1f, 1f))
        assertEquals("#0000ff", hsvColor(240f, 1f, 1f))
    }

    @Test fun debt() {
        assertEquals(1500L, accountDebt(-1500))
        assertEquals(0L, accountDebt(200))
    }
}
