package com.mesbesn.anchor.money

import android.content.Context
import android.content.Intent
import android.net.Uri
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.glance.Button
import androidx.glance.ButtonDefaults
import androidx.glance.GlanceId
import androidx.glance.GlanceModifier
import androidx.glance.action.clickable
import androidx.glance.appwidget.GlanceAppWidget
import androidx.glance.appwidget.GlanceAppWidgetReceiver
import androidx.glance.appwidget.action.actionStartActivity
import androidx.glance.appwidget.cornerRadius
import androidx.glance.appwidget.provideContent
import androidx.glance.appwidget.updateAll
import androidx.glance.background
import androidx.glance.layout.Alignment
import androidx.glance.layout.Column
import androidx.glance.layout.Row
import androidx.glance.layout.Spacer
import androidx.glance.layout.fillMaxSize
import androidx.glance.layout.fillMaxWidth
import androidx.glance.layout.height
import androidx.glance.layout.padding
import androidx.glance.layout.width
import androidx.glance.text.FontWeight
import androidx.glance.text.Text
import androidx.glance.text.TextStyle
import androidx.glance.unit.ColorProvider
import com.mesbesn.anchor.MainActivity
import com.mesbesn.anchor.data.AnchorDatabase
import com.mesbesn.anchor.notify.Notifier
import com.mesbesn.anchor.settings.AppSettings
import java.time.LocalDate

// The widget is a fixed dark card whatever the app theme is: a widget sits on
// a wallpaper the app does not control, so it carries its own ground.
private val Ground = Color(0xFF1C1A18)
private val Ink = Color(0xFFEDE6DA)
private val Muted = Color(0xFF9A9086)
private val Gold = Color(0xFFD9A441)
private val OnGold = Color(0xFF121110)
private val Over = Color(0xFFE5736A)

/**
 * Two buttons and one line: what today holds so far, and a way to note more.
 *
 * It is the quiet half of the money reminder. It never fires anything itself;
 * it just says "nothing noted today" where you will see it, and the buttons
 * open the add screen already set to income or spend.
 */
class MoneyWidget : GlanceAppWidget() {

    override suspend fun provideGlance(context: Context, id: GlanceId) {
        val dao = AnchorDatabase.get(context).dao()
        val now = LocalDate.now()
        val week = dao.moneyEntriesBetween(now.minusDays(6).toString(), now.toString())
        val budget = budgetFor(week, AppSettings(context).weeklyBudgetNow(), now)
        val today = week.filter { it.localDate == now.toString() }
        val income = today.filter { it.income }.sumOf { it.amountMinor }
        val spent = today.filter { !it.income }.sumOf { it.amountMinor }
        val line = if (today.isEmpty()) "Nothing noted today" else "In ${formatMoney(income)}  ·  Out ${formatMoney(spent)}"
        val left = "Left today ${formatMoney(budget.todayLeft)}  ·  Week ${formatMoney(budget.weekLeft)}"

        provideContent {
            Column(
                GlanceModifier
                    .fillMaxSize()
                    .background(ColorProvider(Ground))
                    .cornerRadius(20.dp)
                    .padding(14.dp)
                    .clickable(actionStartActivity(open(context, Notifier.DESTINATION_MONEY))),
            ) {
                Text("MONEY TODAY", style = TextStyle(color = ColorProvider(Muted), fontSize = 11.sp, fontWeight = FontWeight.Medium))
                Spacer(GlanceModifier.height(4.dp))
                Text(left, style = TextStyle(color = ColorProvider(if (budget.todayLeft < 0) Over else Ink), fontSize = 14.sp, fontWeight = FontWeight.Medium))
                Spacer(GlanceModifier.height(2.dp))
                Text(line, style = TextStyle(color = ColorProvider(Muted), fontSize = 12.sp))
                Spacer(GlanceModifier.height(10.dp))
                Row(GlanceModifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                    Button(
                        text = "+ Income",
                        onClick = actionStartActivity(open(context, Notifier.DESTINATION_MONEY_INCOME)),
                        modifier = GlanceModifier.defaultWeight(),
                        colors = ButtonDefaults.buttonColors(ColorProvider(Gold), ColorProvider(OnGold)),
                    )
                    Spacer(GlanceModifier.width(8.dp))
                    Button(
                        text = "− Spend",
                        onClick = actionStartActivity(open(context, Notifier.DESTINATION_MONEY_SPEND)),
                        modifier = GlanceModifier.defaultWeight(),
                        colors = ButtonDefaults.buttonColors(ColorProvider(Ink), ColorProvider(OnGold)),
                    )
                }
            }
        }
    }

    /**
     * The `data` URI is what keeps the three intents apart: PendingIntents are
     * matched without their extras, so three that differ only in extras would
     * collapse into one and every button would open the same screen.
     */
    private fun open(context: Context, destination: String) =
        Intent(context, MainActivity::class.java).apply {
            data = Uri.parse("anchor://widget/$destination")
            putExtra(Notifier.EXTRA_DESTINATION, destination)
        }

    companion object {
        /** Redraws every placed copy. Cheap, and a no-op when none are placed. */
        suspend fun refresh(context: Context) = MoneyWidget().updateAll(context)
    }
}

class MoneyWidgetReceiver : GlanceAppWidgetReceiver() {
    override val glanceAppWidget: GlanceAppWidget = MoneyWidget()
}
