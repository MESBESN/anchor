package com.mesbesn.anchor.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Add
import androidx.compose.material.icons.outlined.EditNote
import androidx.compose.material.icons.outlined.Person
import androidx.compose.material.icons.outlined.PhotoCamera
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.currentBackStackEntryAsState
import androidx.navigation.compose.rememberNavController
import com.mesbesn.anchor.ui.screens.AddScreen
import com.mesbesn.anchor.ui.screens.EntryDetailScreen
import com.mesbesn.anchor.ui.screens.HomeScreen
import com.mesbesn.anchor.ui.screens.ProfileScreen
import com.mesbesn.anchor.ui.screens.RetirementScreen
import com.mesbesn.anchor.ui.screens.ReviewScreen
import com.mesbesn.anchor.ui.screens.ScanScreen
import com.mesbesn.anchor.ui.theme.Gold

object Routes {
    const val HOME = "home"
    const val ADD = "add"
    const val SCAN = "scan"
    const val PROFILE = "profile"
    const val REVIEW = "review"
    const val RETIREMENT = "retirement"
    const val DETAIL = "detail/{id}"
    fun detail(id: Long) = "detail/$id"
}

@Composable
fun AnchorApp(
    viewModel: AnchorViewModel,
    startDestination: String?,
) {
    val nav = rememberNavController()
    val ui by viewModel.ui.collectAsStateWithLifecycle()
    val backStack by nav.currentBackStackEntryAsState()
    val route = backStack?.destination?.route
    val atHome = route == Routes.HOME
    var chooserOpen by remember { mutableStateOf(false) }

    LaunchedEffect(startDestination) {
        when (startDestination) {
            Routes.REVIEW -> if (ui.state.pendingEntryId != null) nav.navigate(Routes.REVIEW)
            Routes.RETIREMENT -> if (ui.state.pendingRetirementId != null) nav.navigate(Routes.RETIREMENT)
        }
    }

    Scaffold(
        containerColor = MaterialTheme.colorScheme.background,
        contentWindowInsets = WindowInsets(0),
        topBar = { if (atHome) TopBar(onProfile = { nav.navigate(Routes.PROFILE) }) },
        floatingActionButton = { if (atHome) AddButton(onClick = { chooserOpen = true }) },
    ) { padding ->
        NavHost(
            navController = nav,
            startDestination = Routes.HOME,
            modifier = Modifier.fillMaxSize(),
        ) {
            composable(Routes.HOME) {
                HomeScreen(
                    ui = ui,
                    contentPadding = padding,
                    onReview = { nav.navigate(Routes.REVIEW) },
                    onOpen = { nav.navigate(Routes.detail(it)) },
                )
            }
            composable(Routes.ADD) {
                AddScreen(
                    onSave = { lesson, quote, author, happened, felt ->
                        viewModel.add(lesson, quote, author, happened, felt)
                        viewModel.draft(null)
                        nav.popBackStack()
                    },
                    onCancel = {
                        viewModel.draft(null)
                        nav.popBackStack()
                    },
                    draft = viewModel.draft,
                    onRescan = viewModel.draft?.let {
                        {
                            viewModel.draft(null)
                            nav.navigate(Routes.SCAN) {
                                popUpTo(Routes.ADD) { inclusive = true }
                            }
                        }
                    },
                )
            }
            composable(Routes.SCAN) {
                ScanScreen(
                    onRead = { page ->
                        viewModel.draft(page)
                        nav.navigate(Routes.ADD) {
                            popUpTo(Routes.SCAN) { inclusive = true }
                        }
                    },
                    onCancel = { nav.popBackStack() },
                )
            }
            composable(Routes.PROFILE) {
                ProfileScreen(
                    ui = ui,
                    onBack = { nav.popBackStack() },
                    onOpen = { nav.navigate(Routes.detail(it)) },
                )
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
            composable(Routes.DETAIL) { backEntry ->
                val id = backEntry.arguments?.getString("id")?.toLongOrNull()
                // Remembered: without this, every review in the database is
                // walked again on each recomposition of this screen.
                val entry = remember(ui.entries, id) { ui.entries.firstOrNull { it.id == id } }
                val reviews = remember(ui.reviews, id) { ui.reviews.filter { it.entryId == id } }
                EntryDetailScreen(
                    entry = entry,
                    reviews = reviews,
                    onBack = { nav.popBackStack() },
                )
            }
        }
    }

    if (chooserOpen) {
        AddChooser(
            onDismiss = { chooserOpen = false },
            onWrite = {
                chooserOpen = false
                viewModel.draft(null)
                nav.navigate(Routes.ADD)
            },
            onScan = {
                chooserOpen = false
                viewModel.draft(null)
                nav.navigate(Routes.SCAN)
            },
        )
    }

    // A retirement always takes precedence: close the loop before anything else.
    LaunchedEffect(ui.state.pendingRetirementId) {
        if (ui.state.pendingRetirementId != null && route != Routes.RETIREMENT) {
            nav.navigate(Routes.RETIREMENT)
        }
    }
}

/** Two ways in: type it, or photograph a page you already wrote. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun AddChooser(
    onDismiss: () -> Unit,
    onWrite: () -> Unit,
    onScan: () -> Unit,
) {
    ModalBottomSheet(
        onDismissRequest = onDismiss,
        containerColor = MaterialTheme.colorScheme.surface,
    ) {
        Column(Modifier.padding(horizontal = 20.dp).padding(bottom = 32.dp)) {
            ChooserRow(
                icon = Icons.Outlined.EditNote,
                title = "Write it",
                subtitle = "Type the lesson and the quote",
                onClick = onWrite,
            )
            Spacer(Modifier.size(8.dp))
            ChooserRow(
                icon = Icons.Outlined.PhotoCamera,
                title = "Scan from paper",
                subtitle = "Photograph a page you wrote by hand",
                onClick = onScan,
            )
        }
    }
}

@Composable
private fun ChooserRow(
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    title: String,
    subtitle: String,
    onClick: () -> Unit,
) {
    Row(
        Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(16.dp))
            .clickable(onClick = onClick)
            .padding(vertical = 14.dp, horizontal = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Box(
            Modifier
                .size(42.dp)
                .clip(CircleShape)
                .background(MaterialTheme.colorScheme.surfaceVariant),
            contentAlignment = Alignment.Center,
        ) {
            Icon(icon, contentDescription = null, tint = Gold, modifier = Modifier.size(21.dp))
        }
        Spacer(Modifier.size(14.dp))
        Column {
            Text(
                title,
                style = MaterialTheme.typography.bodyLarge,
                color = MaterialTheme.colorScheme.onBackground,
            )
            Text(
                subtitle,
                style = MaterialTheme.typography.labelSmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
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
private fun AddButton(onClick: () -> Unit) {
    Box(
        Modifier
            .size(60.dp)
            .shadow(12.dp, CircleShape)
            .clip(CircleShape)
            .background(Gold)
            .clickable(onClick = onClick),
        contentAlignment = Alignment.Center,
    ) {
        Icon(
            Icons.Outlined.Add,
            contentDescription = "Add an entry",
            tint = Color.Black,
            modifier = Modifier.size(28.dp),
        )
    }
}
