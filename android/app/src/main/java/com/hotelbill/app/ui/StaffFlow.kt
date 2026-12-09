package com.hotelbill.app.ui

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.hotelbill.app.data.*
import kotlinx.coroutines.launch
import java.util.UUID

// Staff profile: pick table -> add items (prices/GST come from the server
// menu) -> raise bill. The live state mirrors what the customer sees.
@Composable
fun StaffFlow(session: SessionStore, onDone: () -> Unit) {
    val scope = rememberCoroutineScope()
    val auth = "Bearer ${session.token}"
    var menu by remember { mutableStateOf<List<MenuItem>>(emptyList()) }
    var orderId by remember { mutableStateOf<Int?>(null) }
    var order by remember { mutableStateOf<OrderState?>(null) }
    var table by remember { mutableStateOf("") }
    var error by remember { mutableStateOf<String?>(null) }

    LaunchedEffect(Unit) {
        runCatching { ApiClient.api.menu(session.hotelId) }
            .onSuccess { menu = it }
            .onFailure { error = "Menu load failed: ${it.message}" }
    }

    suspend fun refresh(id: Int) {
        runCatching { ApiClient.api.orderState(id) }
            .onSuccess { order = it }
            .onFailure { error = it.message }
    }

    Column(Modifier.fillMaxSize().padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text("Staff — hotel #${session.hotelId}", style = MaterialTheme.typography.titleLarge, modifier = Modifier.weight(1f))
            TextButton(onClick = { session.clear(); onDone() }) { Text("Logout") }
        }

        if (orderId == null) {
            OutlinedTextField(table, { table = it }, label = { Text("Table / room ref") }, modifier = Modifier.fillMaxWidth())
            Button(
                onClick = {
                    scope.launch {
                        runCatching { ApiClient.api.createOrder(auth, CreateOrderRequest(table.ifBlank { "T-1" })) }
                            .onSuccess { orderId = it.order_id; order = it }
                            .onFailure { error = it.message }
                    }
                },
                enabled = table.isNotBlank(),
                modifier = Modifier.fillMaxWidth()
            ) { Text("Start order") }
        } else {
            order?.let { st ->
                BillSummary(state = st, staff = true, onItemStatus = { line, newStatus ->
                    scope.launch {
                        runCatching {
                            ApiClient.api.updateItemStatus(auth, orderId!!, line.id, ItemStatusRequest(newStatus))
                        }.onSuccess { order = it }.onFailure { error = it.message }
                    }
                })
                if (st.status == "BILLED" && st.payment?.status != "PAID") {
                    Button(
                        onClick = {
                            scope.launch {
                                runCatching { ApiClient.api.payDirect(auth, orderId!!) }
                                    .onSuccess { order = it }.onFailure { error = it.message }
                            }
                        },
                        modifier = Modifier.fillMaxWidth()
                    ) { Text("Mark UPI payment received (hotel QR)") }
                }
            }
            HorizontalDivider()
            Text("Add items", style = MaterialTheme.typography.titleMedium)
            val menuRows = remember(menu) {
                listOf("Beverages", "Breakfast", "Lunch", "Dinner").flatMap { cat ->
                    val inCat = menu.filter { it.available && it.category == cat }
                    if (inCat.isEmpty()) emptyList<Pair<String, MenuItem?>>()
                    else listOf(cat to null) + inCat.map { "" to it }
                }
            }
            LazyColumn(modifier = Modifier.weight(1f)) {
                itemsIndexed(menuRows) { _, row ->
                    val header = row.first
                    val item = row.second
                    if (item == null) {
                        Text(
                            header,
                            style = MaterialTheme.typography.titleSmall,
                            color = MaterialTheme.colorScheme.primary,
                            modifier = Modifier.padding(top = 10.dp, bottom = 2.dp)
                        )
                        return@itemsIndexed
                    }
                    Row(
                        Modifier.fillMaxWidth().padding(vertical = 6.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Column(Modifier.weight(1f)) {
                            Text(item.name)
                            Text(
                                "${paiseToString(item.price_paise.toLong())} · GST ${item.gst_rate_bp / 100.0}%",
                                style = MaterialTheme.typography.bodySmall
                            )
                        }
                        Button(onClick = {
                            scope.launch {
                                runCatching {
                                    ApiClient.api.addItem(auth, UUID.randomUUID().toString(), orderId!!, AddItemRequest(item.id, 1))
                                }.onSuccess { order = it }.onFailure { error = it.message }
                            }
                        }) { Text("+ Add") }
                    }
                }
            }
            Button(
                onClick = {
                    scope.launch {
                        runCatching { ApiClient.api.raiseBill(auth, orderId!!) }
                            .onSuccess { order = it }.onFailure { error = it.message }
                    }
                },
                enabled = order?.status == "OPEN",
                modifier = Modifier.fillMaxWidth()
            ) { Text("Raise bill") }
        }
        error?.let { Text(it, color = MaterialTheme.colorScheme.error) }
    }
}

@Composable
fun BillSummary(
    state: OrderState,
    staff: Boolean = false,
    onItemStatus: ((BillLine, String) -> Unit)? = null
) {
    Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
        Text("Order #${state.order_id} · ${state.table_ref} · ${state.status}", style = MaterialTheme.typography.titleMedium)
        state.lines.forEach { line ->
            Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                Column(Modifier.weight(1f)) {
                    Text("${line.name} × ${line.qty}")
                    Text(line.status, style = MaterialTheme.typography.bodySmall)
                }
                Text(paiseToString(line.line_paise))
                if (staff && onItemStatus != null) {
                    Spacer(Modifier.width(8.dp))
                    if (line.status == "ORDERED") {
                        TextButton(onClick = { onItemStatus(line, "SERVED") }) { Text("Served") }
                    }
                    if (line.status == "SERVED") {
                        TextButton(onClick = { onItemStatus(line, "COMPLETED") }) { Text("Done") }
                    }
                }
            }
        }
        HorizontalDivider()
        Row(Modifier.fillMaxWidth()) {
            Text("Taxable", Modifier.weight(1f)); Text(paiseToString(state.taxable_paise))
        }
        Row(Modifier.fillMaxWidth()) {
            Text("CGST", Modifier.weight(1f)); Text(paiseToString(state.cgst_paise))
        }
        Row(Modifier.fillMaxWidth()) {
            Text("SGST", Modifier.weight(1f)); Text(paiseToString(state.sgst_paise))
        }
        Row(Modifier.fillMaxWidth()) {
            Text("TOTAL", Modifier.weight(1f), style = MaterialTheme.typography.titleMedium)
            Text(paiseToString(state.total_paise), style = MaterialTheme.typography.titleMedium)
        }
        if (state.invoice_number.isNotEmpty()) {
            Text("Invoice: ${state.invoice_number}", style = MaterialTheme.typography.bodySmall)
        }
        state.payment?.let { Text("Payment: ${it.status ?: "-"} ${it.method ?: it.provider ?: ""}", style = MaterialTheme.typography.bodySmall) }
    }
}
