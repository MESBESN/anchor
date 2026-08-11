package com.mesbesn.anchor.ui.theme

import android.content.Context
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.stringPreferencesKey
import androidx.datastore.preferences.preferencesDataStore
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.map

private val Context.appearanceDataStore by preferencesDataStore("anchor_appearance")

/**
 * Which theme the user picked, kept in its own store so a preference about how
 * the app looks never sits next to credentials or sync bookkeeping.
 *
 * Stored as the enum name rather than an ordinal: ordinals are positional, and
 * adding a value to [ThemePreference] later would silently reinterpret every
 * saved choice.
 */
class AppearanceSettings(private val context: Context) {

    private val key = stringPreferencesKey("theme_preference")

    val preference: Flow<ThemePreference> = context.appearanceDataStore.data.map { prefs ->
        when (prefs[key]) {
            ThemePreference.LIGHT.name -> ThemePreference.LIGHT
            ThemePreference.DARK.name -> ThemePreference.DARK
            else -> ThemePreference.SYSTEM
        }
    }

    suspend fun set(preference: ThemePreference) {
        context.appearanceDataStore.edit { it[key] = preference.name }
    }
}
