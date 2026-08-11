package com.mesbesn.anchor.auth

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.mesbesn.anchor.ui.theme.AnchorTheme
import kotlinx.coroutines.launch

private enum class Step { ServerAndEmail, Code }

/** The one deployment this app talks to. Change here (and rebuild) if you ever move domains. */
const val DEFAULT_SERVER_URL = "https://anchor-two-topaz.vercel.app"

/**
 * Shown before the rest of the app when no session is stored. Just email,
 * then the code it emails — the website URL defaults to [DEFAULT_SERVER_URL]
 * and stays out of the way unless you tap "Change server". Nothing here
 * touches the local review data — signing in only obtains the credential
 * the sync/push features need.
 */
@Composable
fun LoginScreen(authSettings: AuthSettings, initialServerUrl: String) {
    val scope = rememberCoroutineScope()
    val context = LocalContext.current

    var step by remember { mutableStateOf(Step.ServerAndEmail) }
    var serverUrl by remember { mutableStateOf(initialServerUrl.ifBlank { DEFAULT_SERVER_URL }) }
    var editingServer by remember { mutableStateOf(false) }
    var email by remember { mutableStateOf("") }
    var code by remember { mutableStateOf("") }
    var loading by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }

    fun requestCode() {
        loading = true
        error = null
        scope.launch {
            try {
                AuthApi(serverUrl.trim().trimEnd('/')).requestCode(email.trim())
                authSettings.setServerUrl(serverUrl)
                step = Step.Code
            } catch (e: AuthApiException) {
                error = e.message
            } finally {
                loading = false
            }
        }
    }

    fun verifyCode() {
        loading = true
        error = null
        scope.launch {
            try {
                val cleanUrl = serverUrl.trim().trimEnd('/')
                val token = AuthApi(cleanUrl).verifyCode(email.trim(), code.trim())
                authSettings.saveSession(cleanUrl, token, email.trim())
            } catch (e: AuthApiException) {
                error = e.message
            } finally {
                loading = false
            }
        }
    }

    Column(
        Modifier
            .fillMaxSize()
            .background(MaterialTheme.colorScheme.background)
            .imePadding()
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 28.dp),
        verticalArrangement = Arrangement.Center,
    ) {
        Text(
            "Anchor",
            fontFamily = FontFamily.Serif,
            fontSize = 34.sp,
            color = MaterialTheme.colorScheme.onBackground,
        )
        Spacer(Modifier.height(8.dp))
        Text(
            if (step == Step.ServerAndEmail) {
                "Sign in with your email."
            } else {
                "Enter the 6-digit code sent to $email."
            },
            style = MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
        Spacer(Modifier.height(32.dp))

        if (step == Step.ServerAndEmail) {
            if (editingServer) {
                LabeledField(
                    label = "Website URL",
                    value = serverUrl,
                    onValueChange = { serverUrl = it },
                    placeholder = "https://your-app.vercel.app",
                    keyboardType = KeyboardType.Uri,
                )
                Spacer(Modifier.height(16.dp))
            }
            LabeledField(
                label = "Email",
                value = email,
                onValueChange = { email = it },
                placeholder = "you@example.com",
                keyboardType = KeyboardType.Email,
            )
            Spacer(Modifier.height(4.dp))
            TextButton(onClick = { editingServer = !editingServer }) {
                Text(
                    if (editingServer) "Use the default server" else "Not signing into $serverUrl? Change server",
                    style = MaterialTheme.typography.labelSmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
        } else {
            LabeledField(
                label = "Code",
                value = code,
                onValueChange = { if (it.length <= 6) code = it.filter(Char::isDigit) },
                placeholder = "123456",
                keyboardType = KeyboardType.NumberPassword,
            )
        }

        error?.let {
            Spacer(Modifier.height(12.dp))
            Text(it, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.error)
        }

        Spacer(Modifier.height(24.dp))

        val canSubmit = if (step == Step.ServerAndEmail) {
            serverUrl.isNotBlank() && email.contains("@")
        } else {
            code.length == 6
        }

        Button(
            onClick = { if (step == Step.ServerAndEmail) requestCode() else verifyCode() },
            enabled = canSubmit && !loading,
            modifier = Modifier.fillMaxWidth().height(54.dp),
            shape = RoundedCornerShape(16.dp),
            colors = ButtonDefaults.buttonColors(
                containerColor = AnchorTheme.colors.ink,
                contentColor = AnchorTheme.colors.textInverse,
                disabledContainerColor = MaterialTheme.colorScheme.surfaceVariant,
                disabledContentColor = MaterialTheme.colorScheme.onSurfaceVariant,
            ),
        ) {
            if (loading) {
                CircularProgressIndicator(
                    modifier = Modifier.size(18.dp),
                    strokeWidth = 2.dp,
                    color = AnchorTheme.colors.textInverse,
                )
            } else {
                Text(if (step == Step.ServerAndEmail) "Send code" else "Verify", style = MaterialTheme.typography.labelLarge)
            }
        }

        if (step == Step.Code) {
            Spacer(Modifier.height(8.dp))
            TextButton(onClick = { step = Step.ServerAndEmail; code = ""; error = null }) {
                Text("Use a different email", color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
        }
    }
}

@Composable
private fun LabeledField(
    label: String,
    value: String,
    onValueChange: (String) -> Unit,
    placeholder: String,
    keyboardType: KeyboardType,
) {
    Column {
        Text(
            label.uppercase(),
            style = MaterialTheme.typography.labelSmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
        Spacer(Modifier.height(8.dp))
        OutlinedTextField(
            value = value,
            onValueChange = onValueChange,
            modifier = Modifier.fillMaxWidth(),
            singleLine = true,
            placeholder = {
                Text(placeholder, color = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.6f))
            },
            keyboardOptions = KeyboardOptions(keyboardType = keyboardType),
            shape = RoundedCornerShape(14.dp),
            colors = OutlinedTextFieldDefaults.colors(
                focusedBorderColor = AnchorTheme.colors.accentInk,
                unfocusedBorderColor = MaterialTheme.colorScheme.outlineVariant,
                focusedContainerColor = MaterialTheme.colorScheme.surface,
                unfocusedContainerColor = MaterialTheme.colorScheme.surface,
                cursorColor = AnchorTheme.colors.accentInk,
            ),
        )
    }
}
