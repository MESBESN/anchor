package com.mesbesn.anchor.data

import androidx.room.Entity
import androidx.room.Index
import androidx.room.PrimaryKey

/**
 * One income or one spend, as noted.
 *
 * Money lives only on this phone: no syncId, no dirty flag, nothing sent to
 * the website. Amounts are whole minor units (kuruş) so sums are exact.
 */
@Entity(tableName = "money_entries", indices = [Index("localDate")])
data class MoneyEntry(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    val amountMinor: Long,
    val income: Boolean,
    val category: String,

    /** "Cash", or the name of a [Card]. A name rather than an id: cards can be removed, the history should still read. */
    val account: String,
    val note: String?,
    val localDate: String,
    val createdAt: Long,
)

/** A recurring payment. [interval] is one of [Interval]'s names. */
@Entity(tableName = "subscriptions")
data class Subscription(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    val name: String,
    val amountMinor: Long,
    val interval: String,

    /** The first payment day; every later one is derived from it. */
    val startDate: String,
    val account: String,
    val endedAt: Long?,
)

/** A credit card and the flat cashback it earns on what is spent with it. */
@Entity(tableName = "money_cards", indices = [Index("name", unique = true)])
data class Card(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    val name: String,
    val cashbackPercent: Double,
)

enum class Interval { WEEKLY, MONTHLY, YEARLY }

/** Category of an income entry that counts as cashback received. */
const val CASHBACK = "Cashback"
const val BONUS = "Bonus"
const val CASH = "Cash"
