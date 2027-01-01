package com.mesbesn.anchor.data

import androidx.room.ColumnInfo
import androidx.room.Entity
import androidx.room.Index
import androidx.room.PrimaryKey
import java.util.UUID

/*
 * Money syncs with the website, and unlike lessons and habits it is edited
 * after it is written, from either side. So each of the three tables carries
 * the same four columns:
 *
 *  - syncId: identity shared with the website, never reassigned.
 *  - updatedAt: when this side last changed the row. The newer edit wins, on
 *    both ends; see MoneySync.
 *  - deletedAt: a removal is a tombstone, so the other side hears about it.
 *    Every query that lists money leaves tombstones out.
 *  - dirty: changed here and not yet pushed. Cleared only once the server has
 *    taken the row, and only if the row has not changed again meanwhile.
 *
 * The defaults are what the migration gave rows that already existed; a row
 * made in code always supplies real values.
 */

/**
 * One income, one spend, or one transfer between two of your accounts.
 *
 * Amounts are whole minor units (kuruş) so sums are exact. A transfer has
 * [toAccount] set: money leaves [account] and lands there, and it is neither
 * income nor spending (see isSpend in MoneyMath).
 */
@Entity(tableName = "money_entries", indices = [Index("localDate"), Index("syncId", unique = true)])
data class MoneyEntry(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    val amountMinor: Long,
    val income: Boolean,
    val category: String,

    /** The name of an [Account] ("Cash" before there are any). A name rather than an id: accounts can be removed, the history should still read. */
    val account: String,
    val note: String?,
    val localDate: String,
    val createdAt: Long,
    @ColumnInfo(defaultValue = "''") val syncId: String = UUID.randomUUID().toString(),
    @ColumnInfo(defaultValue = "0") val updatedAt: Long = System.currentTimeMillis(),
    @ColumnInfo(defaultValue = "NULL") val deletedAt: Long? = null,
    @ColumnInfo(defaultValue = "1") val dirty: Boolean = true,
    @ColumnInfo(defaultValue = "NULL") val toAccount: String? = null,
)

/** A recurring payment. [interval] is one of [Interval]'s names. */
@Entity(tableName = "subscriptions", indices = [Index("syncId", unique = true)])
data class Subscription(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    val name: String,
    val amountMinor: Long,
    val interval: String,

    /** The first payment day; every later one is derived from it. */
    val startDate: String,
    val account: String,
    val endedAt: Long?,
    @ColumnInfo(defaultValue = "''") val syncId: String = UUID.randomUUID().toString(),
    @ColumnInfo(defaultValue = "0") val updatedAt: Long = System.currentTimeMillis(),
    @ColumnInfo(defaultValue = "NULL") val deletedAt: Long? = null,
    @ColumnInfo(defaultValue = "1") val dirty: Boolean = true,
)

/**
 * Somewhere money sits: cash, a bank account, a credit card. [kind] is one of
 * [AccountKind]'s names.
 *
 * A balance is never stored: it is [openingMinor] plus everything noted
 * against the name since (see balances in MoneyMath), so it cannot drift from
 * the entries. A card opens at what is owed on it, as a minus, and earns
 * [cashbackPercent] on what is spent with it. Uniqueness of a name among live
 * accounts is checked where accounts are added and renamed; a removed one is
 * a tombstone that keeps its name.
 */
@Entity(tableName = "money_accounts", indices = [Index("name"), Index("syncId", unique = true)])
data class Account(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    val name: String,
    val kind: String,
    val openingMinor: Long,
    val cashbackPercent: Double,
    @ColumnInfo(defaultValue = "''") val syncId: String = UUID.randomUUID().toString(),
    @ColumnInfo(defaultValue = "0") val updatedAt: Long = System.currentTimeMillis(),
    @ColumnInfo(defaultValue = "NULL") val deletedAt: Long? = null,
    @ColumnInfo(defaultValue = "1") val dirty: Boolean = true,
    /** The card colour on the accounts pager, "#rrggbb", or null for its kind's default (see AccountColors). Version 27. */
    @ColumnInfo(defaultValue = "NULL") val color: String? = null,
)

enum class Interval { WEEKLY, MONTHLY, YEARLY }

enum class AccountKind(val label: String) { CASH("Cash"), BANK("Bank account"), CARD("Credit card") }

/** Category of an income entry that counts as cashback received. */
const val CASHBACK = "Cashback"
const val BONUS = "Bonus"
const val CASH = "Cash"
const val TRANSFER = "Transfer"
