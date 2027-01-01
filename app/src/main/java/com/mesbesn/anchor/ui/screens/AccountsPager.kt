package com.mesbesn.anchor.ui.screens

import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.pager.HorizontalPager
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Slider
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.mesbesn.anchor.data.Account
import com.mesbesn.anchor.data.AccountKind
import com.mesbesn.anchor.data.MoneyEntry
import com.mesbesn.anchor.money.ACCOUNT_COLORS
import com.mesbesn.anchor.money.accountColor
import com.mesbesn.anchor.money.balances
import com.mesbesn.anchor.money.colorArgb
import com.mesbesn.anchor.money.hsvColor
import com.mesbesn.anchor.money.shade
import com.mesbesn.anchor.ui.theme.GoldFace
import kotlin.math.absoluteValue

/**
 * Every account, one page each: swipe between them. The top of each page is
 * a plain colour card (the colour is yours, picked when the account is added
 * or edited), and under it the account's own page: balance, debt, type, and
 * what moved it. Opens on [startKey] (a syncId, or a bare name for money
 * still noted against a removed account), or on the first account.
 */
@Composable
fun AccountsPagerScreen(
    startKey: String?,
    accounts: List<Account>,
    entries: List<MoneyEntry>,
    onAdd: (name: String, kind: AccountKind, openingMinor: Long, percent: Double, color: String?, done: (Boolean) -> Unit) -> Unit,
    onSave: (existing: Account, name: String, kind: AccountKind, openingMinor: Long, percent: Double, color: String?, done: (Boolean) -> Unit) -> Unit,
    onRemove: (Account) -> Unit,
    onEditEntry: (Long) -> Unit,
    onBack: () -> Unit,
) {
    var adding by remember { mutableStateOf(false) }
    // Live accounts first, in their order, then names entries still use.
    val pages = remember(accounts, entries) {
        balances(accounts, entries).map { b ->
            val live = accounts.firstOrNull { it.name == b.name }
            AccountPage(key = live?.syncId ?: b.name, name = b.name, kind = live?.kind, color = accountColor(live?.color, live?.kind ?: "BANK"))
        }
    }
    val start = pages.indexOfFirst { it.key == startKey }.coerceAtLeast(0)
    val pager = rememberPagerState(initialPage = start) { pages.size }
    val context = LocalContext.current
    val reduceMotion = remember { reducedMotion(context) }

    Column(Modifier.fillMaxSize().background(MaterialTheme.colorScheme.background).statusBarsPadding()) {
        Box(Modifier.padding(start = 20.dp, end = 20.dp, top = 16.dp)) {
            MoneyHeader(back = "Back", onBack = onBack, action = "Add account", onAction = { adding = true })
        }
        if (pages.isEmpty()) {
            Text(
                "No accounts yet. Tap Add account: Cash, Bank A, Bank B, a card.",
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                modifier = Modifier.padding(20.dp),
            )
        } else {
            Dots(pages, pager.currentPage)
            HorizontalPager(state = pager, modifier = Modifier.fillMaxSize(), beyondViewportPageCount = 1, key = { pages[it].key }) { index ->
                val page = pages[index]
                AccountScreen(
                    key = page.key,
                    accounts = accounts,
                    entries = entries,
                    onSave = onSave,
                    onRemove = onRemove,
                    onEditEntry = onEditEntry,
                    onBack = onBack,
                    top = {
                        AccountCard(
                            name = page.name,
                            kind = page.kind,
                            color = page.color,
                            modifier = Modifier.graphicsLayer {
                                // The card leans away and shrinks a little as it leaves the middle.
                                val offset = ((pager.currentPage - index) + pager.currentPageOffsetFraction).coerceIn(-1f, 1f)
                                if (!reduceMotion) {
                                    rotationY = offset * 14f
                                    val scale = 1f - offset.absoluteValue * 0.1f
                                    scaleX = scale
                                    scaleY = scale
                                    cameraDistance = 12f * density
                                }
                                alpha = 1f - offset.absoluteValue * 0.45f
                            },
                        )
                    },
                )
            }
        }
    }

    if (adding) {
        AccountDialog(taken = accounts.map { it.name }, onDismiss = { adding = false }) { name, kind, opening, percent, color ->
            onAdd(name, kind, opening, percent, color) { adding = !it }
        }
    }
}

private data class AccountPage(val key: String, val name: String, val kind: String?, val color: String)

/** Android's "remove animations" setting: the card then slides without leaning. */
private fun reducedMotion(context: android.content.Context): Boolean =
    runCatching {
        android.provider.Settings.Global.getFloat(context.contentResolver, android.provider.Settings.Global.ANIMATOR_DURATION_SCALE, 1f) == 0f
    }.getOrDefault(false)

@Composable
private fun Dots(pages: List<AccountPage>, current: Int) {
    Row(
        Modifier.fillMaxWidth().padding(vertical = 10.dp),
        horizontalArrangement = Arrangement.spacedBy(8.dp, Alignment.CenterHorizontally),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        pages.forEachIndexed { i, page ->
            val on = i == current
            val width by animateDpAsState(if (on) 22.dp else 8.dp, tween(200), label = "dot")
            val color by animateColorAsState(
                if (on) Color(colorArgb(page.color)) else MaterialTheme.colorScheme.outlineVariant,
                tween(200),
                label = "dotColor",
            )
            Box(Modifier.height(8.dp).width(width).clip(CircleShape).background(color))
        }
    }
}

/**
 * The plain colour card: one colour as a soft diagonal gradient, the name and
 * the kind. The dots are decoration; no real card details are asked for or shown.
 */
@Composable
fun AccountCard(name: String, kind: String?, color: String, modifier: Modifier = Modifier) {
    val brush = Brush.linearGradient(
        listOf(Color(colorArgb(shade(color, 0.28))), Color(colorArgb(color)), Color(colorArgb(shade(color, -0.35)))),
    )
    val kindLabel = kind?.let { runCatching { AccountKind.valueOf(it).label }.getOrDefault(it) } ?: "Old account"
    Box(Modifier.fillMaxWidth().padding(vertical = 6.dp), contentAlignment = Alignment.Center) {
        Box(
            modifier
                .fillMaxWidth(0.92f)
                .aspectRatio(1.586f)
                .shadow(14.dp, RoundedCornerShape(20.dp))
                .clip(RoundedCornerShape(20.dp))
                .background(brush)
                .semantics { contentDescription = "$name, $kindLabel" },
        ) {
            // A soft light in the corner, so the colour reads as a surface rather than a fill.
            Box(
                Modifier
                    .fillMaxSize()
                    .background(Brush.radialGradient(listOf(Color.White.copy(alpha = 0.22f), Color.Transparent), radius = 420f, center = androidx.compose.ui.geometry.Offset(900f, 0f))),
            )
            Column(Modifier.fillMaxSize().padding(22.dp), verticalArrangement = Arrangement.SpaceBetween) {
                Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                    Box(
                        Modifier
                            .size(width = 40.dp, height = 30.dp)
                            .clip(RoundedCornerShape(6.dp))
                            .background(Brush.linearGradient(listOf(Color.White.copy(alpha = 0.7f), Color.White.copy(alpha = 0.25f)))),
                    )
                    Spacer(Modifier.weight(1f))
                    Text(kindLabel.uppercase(), color = Color.White.copy(alpha = 0.9f), fontSize = 12.sp, letterSpacing = 1.sp)
                }
                Text("••••  ••••  ••••  ••••", color = Color.White.copy(alpha = 0.75f), fontSize = 17.sp, letterSpacing = 2.sp)
                Text(name, color = Color.White, fontSize = 21.sp, fontWeight = FontWeight.SemiBold, maxLines = 1)
            }
        }
    }
}

/**
 * Ten colours, the kind's default, and a custom colour from two sliders (hue
 * and depth). [value] null is the default.
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun AccountColorPicker(value: String?, fallback: String, onChange: (String?) -> Unit) {
    var custom by remember { mutableStateOf(value != null && value !in ACCOUNT_COLORS) }
    var hue by remember { mutableFloatStateOf(200f) }
    var depth by remember { mutableFloatStateOf(0.75f) }
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Swatch(fallback, selected = value == null && !custom, label = "Default") { custom = false; onChange(null) }
            ACCOUNT_COLORS.forEach { c -> Swatch(c, selected = value == c && !custom, label = c) { custom = false; onChange(c) } }
            Swatch(value?.takeIf { custom } ?: hsvColor(hue, 0.7f, depth), selected = custom, label = "Custom", rainbow = !custom) {
                custom = true
                onChange(hsvColor(hue, 0.7f, depth))
            }
        }
        if (custom) {
            Text("Hue", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            Slider(value = hue, onValueChange = { hue = it; onChange(hsvColor(hue, 0.7f, depth)) }, valueRange = 0f..360f)
            Text("Depth", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            Slider(value = depth, onValueChange = { depth = it; onChange(hsvColor(hue, 0.7f, depth)) }, valueRange = 0.3f..0.95f)
        }
    }
}

@Composable
private fun Swatch(color: String, selected: Boolean, label: String, rainbow: Boolean = false, onClick: () -> Unit) {
    val fill = if (rainbow) {
        Brush.sweepGradient(listOf("#d64545", "#e07b39", "#c9a227", "#3f9d4a", "#1f9d8b", "#2f6fde", "#7b4fd6", "#c2417e", "#d64545").map { Color(colorArgb(it)) })
    } else {
        Brush.linearGradient(listOf(Color(colorArgb(color)), Color(colorArgb(color))))
    }
    Box(
        Modifier
            .size(32.dp)
            .clip(CircleShape)
            .background(fill)
            .border(if (selected) 3.dp else 0.dp, if (selected) GoldFace else Color.Transparent, CircleShape)
            .clickable(onClick = onClick)
            .semantics { contentDescription = label },
    )
}
