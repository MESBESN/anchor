package com.mesbesn.anchor.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Add
import androidx.compose.material.icons.outlined.FormatQuote
import androidx.compose.material.icons.outlined.Person
import androidx.compose.material.icons.outlined.School
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.navigation.NavHostController
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.currentBackStackEntryAsState
import androidx.navigation.compose.rememberNavController
import com.mesbesn.anchor.ui.screens.AddScreen
import com.mesbesn.anchor.ui.screens.EntryDetailScreen
import com.mesbesn.anchor.ui.screens.LessonsScreen
import com.mesbesn.anchor.ui.screens.ProfileScreen
import com.mesbesn.anchor.ui.screens.RetirementScreen
import com.mesbesn.anchor.ui.screens.ReviewScreen
import com.mesbesn.anchor.ui.theme.Gold

object Routes {
    const val QUOTES = "quotes"
    const val LESSONS = "lessons"
    const val ADD = "add"
    const val PROFILE = "profile"
    const val REVIEW = "review"
    const val RETIREMENT = "retirement"
    const val DETAIL = "detail/{id}"
    fun detail(id: Long) = "detail/$id"
}

private val TABBED = setOf(Routes.QUOTES, Routes.LESSONS)

@Composable
fun AnchorApp(
    viewModel: AnchorViewModel,
    startDestination: String?,
) {
    val nav = rememberNavController()
    val ui by viewModel.ui.collectAsStateWithLifecycle()
    val backStack by nav.currentBackStackEntryAsState()
    val route = backStack?.destination?.route

    LaunchedEffect(startDestination) {
        when (startDestination) {
            Routes.REVIEW -> if (ui.state.pendingEntryId != null) nav.navigate(Routes.REVIEW)
            Routes.RETIREMENT -> if (ui.state.pendingRetirementId != null) nav.navigate(Routes.RETIREMENT)
        }
    }

    Scaffold(
        containerColor = MaterialTheme.colorScheme.background,
        contentWindowInsets = WindowInsets(0),
        topBar = {
            if (route in TABBED) {
                TopBar(onProfile = { nav.navigate(Routes.PROFILE) })
            }
        },
        bottomBar = {
            if (route in TABBED) {
                BottomBar(
                    current = route,
                    onSelect = { target ->
                        nav.navigate(target) {
                            popUpTo(Routes.QUOTES) { inclusive = target == Routes.QUOTES }
                            launchSingleTop = true
                        }
                    },
                    onAdd = { nav.navigate(Routes.ADD) },
                )
            }
        },
    ) { padding ->
        NavHost(
            navController = nav,
            startDestination = Routes.QUOTES,
            modifier = Modifier.fillMaxSize(),
        ) {
            composable(Routes.QUOTES) {
                LessonsScreen(
                    ui = ui,
                    showQuote = true,
                    contentPadding = padding,
                    onReview = { nav.navigate(Routes.REVIEW) },
                    onOpen = { nav.navigate(Routes.detail(it)) },
                )
            }
            composable(Routes.LESSONS) {
                LessonsScreen(
                    ui = ui,
                    showQuote = false,
                    contentPadding = padding,
                    onReview = { nav.navigate(Routes.REVIEW) },
                    onOpen = { nav.navigate(Routes.detail(it)) },
                )
            }
            composable(Routes.ADD) {
                AddScreen(
                    onSave = { lesson, quote, author, happened, felt ->
                        viewModel.add(lesson, quote, author, happened, felt)
                        nav.popBackStack()
                    },
                    onCancel = { nav.popBackStack() },
                )
            }
            composable(Routes.PROFILE) {
                ProfileScreen(ui = ui, onBack = { nav.popBackStack() })
            }
            composable(Routes.REVIEW) {
                ReviewScreen(
                    entry = ui.pending,
                    onRate = { id, rating ->
                        viewModel.rate(id, rating)
                        nav.popBackStack()
                    },
                    onBack = { nav.popBackStack() },
                )
            }
            composable(Routes.RETIREMENT) {
                RetirementScreen(
                    entry = ui.retiring,
                    onDone = { id, note ->
                        viewModel.completeRetirement(id, note)
                        nav.popBackStack()
                    },
                )
            }
            composable(Routes.DETAIL) { entry ->
                val id = entry.arguments?.getString("id")?.toLongOrNull()
                EntryDetailScreen(
                    entry = ui.entries.firstOrNull { it.id == id },
                    onBack = { nav.popBackStack() },
                )
            }
        }
    }

    // A retirement always takes precedence: close the loop before anything else.
    LaunchedEffect(ui.state.pendingRetirementId) {
        if (ui.state.pendingRetirementId != null && route != Routes.RETIREMENT) {
            nav.navigate(Routes.RETIREMENT)
        }
    }
}

@Composable
private fun TopBar(onProfile: () -> Unit) {
    Row(
        Modifier
            .fillMaxWidth()
            .background(MaterialTheme.colorScheme.background)
            .statusBarsPadding()
            .padding(horizontal = 20.dp, vertical = 14.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(
            "Anchor",
            fontFamily = FontFamily.Serif,
            fontSize = 22.sp,
            color = MaterialTheme.colorScheme.onBackground,
        )
        Spacer(Modifier.weight(1f))
        Box(
            Modifier
                .size(36.dp)
                .clip(CircleShape)
                .background(MaterialTheme.colorScheme.surfaceVariant)
                .clickable(onClick = onProfile),
            contentAlignment = Alignment.Center,
        ) {
            Icon(
                Icons.Outlined.Person,
                contentDescription = "Profile",
                tint = MaterialTheme.colorScheme.onSurfaceVariant,
                modifier = Modifier.size(19.dp),
            )
        }
    }
}

@Composable
private fun BottomBar(
    current: String?,
    onSelect: (String) -> Unit,
    onAdd: () -> Unit,
) {
    Row(
        Modifier
            .fillMaxWidth()
            .background(MaterialTheme.colorScheme.surface)
            .navigationBarsPadding()
            .padding(horizontal = 24.dp, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.SpaceBetween,
    ) {
        Tab(
            icon = Icons.Outlined.FormatQuote,
            label = "Quotes",
            selected = current == Routes.QUOTES,
            onClick = { onSelect(Routes.QUOTES) },
            modifier = Modifier.weight(1f),
        )
        Box(
            Modifier
                .size(52.dp)
                .clip(CircleShape)
                .background(Gold)
                .clickable(onClick = onAdd),
            contentAlignment = Alignment.Center,
        ) {
            Icon(
                Icons.Outlined.Add,
                contentDescription = "Add an entry",
                tint = Color.Black,
                modifier = Modifier.size(26.dp),
            )
        }
        Tab(
            icon = Icons.Outlined.School,
            label = "Lessons",
            selected = current == Routes.LESSONS,
            onClick = { onSelect(Routes.LESSONS) },
            modifier = Modifier.weight(1f),
        )
    }
}

@Composable
private fun Tab(
    icon: ImageVector,
    label: String,
    selected: Boolean,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val tint =
        if (selected) Gold else MaterialTheme.colorScheme.onSurfaceVariant
    Column(
        modifier
            .clip(RoundedCornerShape(12.dp))
            .clickable(onClick = onClick)
            .padding(vertical = 6.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Icon(icon, contentDescription = label, tint = tint, modifier = Modifier.size(22.dp))
        Spacer(Modifier.height(3.dp))
        Text(label, style = MaterialTheme.typography.labelSmall, color = tint)
    }
}
