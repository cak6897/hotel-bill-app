package com.hotelbill.app

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.viewModels
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.hotelbill.app.data.ApiClient
import com.hotelbill.app.data.SessionStore
import com.hotelbill.app.data.StaffLoginRequest
import com.hotelbill.app.ui.CustomerFlow
import com.hotelbill.app.ui.KitchenFlow
import com.hotelbill.app.ui.StaffFlow
import com.hotelbill.app.ui.WelcomeScreen
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.launch

class MainViewModel : ViewModel() {
    val role = MutableStateFlow("welcome")
    val error = MutableStateFlow<String?>(null)
    val busy = MutableStateFlow(false)
    lateinit var session: SessionStore
    private var pendingRole = "select"

    fun init(context: android.content.Context) {
        if (!::session.isInitialized) {
            session = SessionStore(context.applicationContext)
            pendingRole = if (session.token.isEmpty()) {
                "select"
            } else {
                when (session.role) {
                    "customer" -> "customer"
                    "chef" -> "chef"
                    else -> "staff"
                }
            }
        }
    }

    fun finishWelcome() {
        role.value = pendingRole
    }

    fun staffLogin(hotelCode: String, staffId: String, pin: String) {
        viewModelScope.launch {
            busy.value = true
            runCatching {
                ApiClient.api.staffLogin(StaffLoginRequest(hotelCode.trim(), staffId.trim().toInt(), pin))
            }.onSuccess { resp ->
                session.token = resp.token
                session.role = resp.role
                session.hotelId = resp.hotelId
                role.value = "staff"
                error.value = null
            }.onFailure { error.value = "Login failed: ${it.message}" }
            busy.value = false
        }
    }
}

class MainActivity : ComponentActivity() {
    private val vm: MainViewModel by viewModels()

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        vm.init(this)
        setContent {
            MaterialTheme {
                val role by vm.role.collectAsState()
                when (role) {
                    "welcome" -> WelcomeScreen(onDone = { vm.finishWelcome() })
                    "customer" -> CustomerFlow(session = vm.session, onDone = { vm.role.value = "select" })
                    "staff" -> StaffFlow(session = vm.session, onDone = { vm.role.value = "select" })
                    "chef" -> KitchenFlow(session = vm.session, onDone = { vm.role.value = "select" })
                    else -> RoleSelect(vm)
                }
            }
        }
    }
}

@Composable
fun RoleSelect(vm: MainViewModel) {
    var hotelCode by remember { mutableStateOf("") }
    var staffId by remember { mutableStateOf("") }
    var pin by remember { mutableStateOf("") }
    val err by vm.error.collectAsState()
    val busy by vm.busy.collectAsState()

    Column(
        modifier = Modifier.fillMaxSize().padding(24.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp, Alignment.CenterVertically)
    ) {
        Text("gr8Appetite", style = MaterialTheme.typography.headlineMedium)
        Text("Customer? Scan the QR on your table to open your live bill.")
        Button(onClick = { vm.role.value = "customer" }, modifier = Modifier.fillMaxWidth()) {
            Text("I am a customer")
        }
        HorizontalDivider()
        Text("Staff sign-in", style = MaterialTheme.typography.titleMedium)
        OutlinedTextField(hotelCode, { hotelCode = it }, label = { Text("Hotel code") }, modifier = Modifier.fillMaxWidth())
        OutlinedTextField(staffId, { staffId = it }, label = { Text("Staff ID") }, modifier = Modifier.fillMaxWidth())
        OutlinedTextField(
            pin,
            { pin = it.filter(Char::isDigit).take(6) },
            label = { Text("PIN") },
            visualTransformation = PasswordVisualTransformation(),
            keyboardOptions = androidx.compose.foundation.text.KeyboardOptions(keyboardType = KeyboardType.NumberPassword),
            modifier = Modifier.fillMaxWidth()
        )
        Button(
            onClick = { vm.staffLogin(hotelCode, staffId, pin) },
            enabled = !busy && hotelCode.isNotBlank() && pin.isNotBlank() && staffId.isNotBlank(),
            modifier = Modifier.fillMaxWidth()
        ) { Text(if (busy) "Signing in…" else "Sign in") }
        err?.let { Text(it, color = MaterialTheme.colorScheme.error) }
    }
}
