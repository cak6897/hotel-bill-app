package com.hotelbill.app.ui

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.hotelbill.app.data.*
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import retrofit2.HttpException

// Customer profile: phone OTP, then joins an order via the table's
// QR/order code and watches the bill stream in over WebSocket in real time.
@Composable
fun CustomerFlow(session: SessionStore, onDone: () -> Unit) {
    val context = androidx.compose.ui.platform.LocalContext.current
    val scope = rememberCoroutineScope()
    var phone by remember { mutableStateOf("") }
    var code by remember { mutableStateOf("") }
    var orderIdText by remember { mutableStateOf(session.orderId.takeIf { it > 0 }?.toString() ?: "") }
    var otpStage by remember { mutableStateOf(false) }
    var connected by remember { mutableStateOf(false) }
    var order by remember { mutableStateOf<OrderState?>(null) }
    var error by remember { mutableStateOf<String?>(null) }

    // Silent re-auth: a still-valid token is refreshed on entry (sliding
    // window). An expired token clears the session and falls back to OTP.
    LaunchedEffect(Unit) {
        if (session.token.isNotEmpty() && order == null) {
            runCatching { ApiClient.api.refreshToken("Bearer ${session.token}") }
                .onSuccess { session.token = it.token }
                .onFailure { failure ->
                    if (failure is HttpException && failure.code() in listOf(401, 403)) {
                        session.clear()
                        onDone()
                    }
                }
        }
    }

    // Live bill subscription: renders only server-pushed state.
    if (order != null && session.token.isNotEmpty()) {
        LaunchedEffect(order!!.order_id) {
            while (true) {
                ApiClient.orderEvents(order!!.order_id, session.token).collect { evt ->
                    when (evt.type) {
                        "order.updated" -> { connected = true; evt.order?.let { order = it } }
                        "connected" -> connected = true
                        "connection.lost", "connection.closed" -> connected = false
                    }
                }
                delay(3000)   // reconnect backoff; state resyncs from next event
                runCatching { ApiClient.api.orderState("Bearer ${session.token}", order!!.order_id) }
                    .onSuccess { order = it; connected = true }
            }
        }
    }

    Column(
        Modifier.fillMaxSize().padding(24.dp).verticalScroll(rememberScrollState()),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text("Your live bill", style = MaterialTheme.typography.headlineSmall, modifier = Modifier.weight(1f))
            if (session.token.isNotEmpty()) TextButton(onClick = { session.clear(); order = null; onDone() }) { Text("Logout") }
        }

        if (session.token.isEmpty()) {
            if (!otpStage) {
                Text("Verify your phone to start this session.")
                OutlinedTextField(phone, { phone = it }, label = { Text("Mobile number") }, modifier = Modifier.fillMaxWidth())
                Button(
                    onClick = {
                        scope.launch {
                            runCatching { ApiClient.api.requestOtp(mapOf("phone" to phone)) }
                                .onSuccess { otpStage = it.otp_required; if (!it.otp_required) error = "Already verified, try again" }
                                .onFailure { error = it.message }
                        }
                    },
                    modifier = Modifier.fillMaxWidth()
                ) { Text("Send OTP") }
            } else {
                OutlinedTextField(code, { code = it }, label = { Text("6-digit OTP") }, modifier = Modifier.fillMaxWidth())
                Button(
                    onClick = {
                        scope.launch {
                            runCatching { ApiClient.api.verifyOtp(OtpVerifyRequest(phone, code)) }
                                .onSuccess { session.token = it.token; session.role = "customer" }
                                .onFailure { error = "Invalid OTP" }
                        }
                    },
                    modifier = Modifier.fillMaxWidth()
                ) { Text("Verify") }
            }
        } else if (order == null) {
            OutlinedTextField(orderIdText, { orderIdText = it }, label = { Text("Order code (from table QR)") }, modifier = Modifier.fillMaxWidth())
            Button(
                onClick = {
                    val id = orderIdText.filter { it.isDigit() }.toIntOrNull()
                    if (id != null) {
                        scope.launch {
                            runCatching { ApiClient.api.orderState("Bearer ${session.token}", id) }
                                .onSuccess { order = it; session.orderId = id; error = null }
                                .onFailure { error = "Order not found" }
                        }
                    }
                },
                modifier = Modifier.fillMaxWidth()
            ) { Text("Watch my bill") }
        } else {
            Text(if (connected) "● Live" else "○ Reconnecting…",
                 color = if (connected) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.error)
            BillSummary(order!!)
            if (order!!.status == "BILLED" && order!!.payment?.status != "PAID") {
                // DEFAULT: pay the hotel directly on its own UPI QR.
                Button(
                    onClick = {
                        scope.launch {
                            runCatching { ApiClient.api.upiInfo("Bearer ${session.token}", order!!.order_id) }
                                .onSuccess { info ->
                                    val intent = info.upi_intent?.let { uri ->
                                        android.content.Intent(android.content.Intent.ACTION_VIEW, android.net.Uri.parse(uri))
                                    }
                                    if (intent != null) {
                                        runCatching { context.startActivity(intent) }
                                            .onFailure { error = "No UPI app installed. Pay at counter: ${info.upi_id ?: "-"}" }
                                    } else {
                                        error = "Hotel UPI not configured. Pay at the counter."
                                    }
                                }
                                .onFailure { error = it.message }
                        }
                    },
                    modifier = Modifier.fillMaxWidth()
                ) { Text("Pay ${paiseToString(order!!.total_paise)} via hotel UPI QR") }

                // ALTERNATE: pay through the vendor's Razorpay gateway.
                OutlinedButton(
                    onClick = {
                        scope.launch {
                            runCatching { ApiClient.api.createPayment("Bearer ${session.token}", order!!.order_id) }
                                .onSuccess { /* launch Razorpay Checkout SDK with these params */ error = "Razorpay Checkout: ${it.razorpay_order_id}" }
                                .onFailure { error = it.message }
                        }
                    },
                    modifier = Modifier.fillMaxWidth()
                ) { Text("Pay online (Razorpay)") }

                Text("Or pay cash directly at the counter — staff will confirm your payment.",
                     style = MaterialTheme.typography.bodySmall)
            }
        }
        error?.let { Text(it, color = MaterialTheme.colorScheme.error) }
    }
}
