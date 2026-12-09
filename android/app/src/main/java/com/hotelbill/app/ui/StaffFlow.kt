package com.hotelbill.app.ui

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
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
import android.Manifest
import android.app.Activity
import android.content.ContentValues
import android.os.Build
import android.os.Environment
import android.provider.MediaStore
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat
import okhttp3.ResponseBody
import java.io.File
import java.io.FileOutputStream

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
    var showReports by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }

    LaunchedEffect(Unit) {
        runCatching { ApiClient.api.menu(session.hotelId) }
            .onSuccess { menu = it }
            .onFailure { error = "Menu load failed: ${it.message}" }
    }

    suspend fun refresh(id: Int) {
        runCatching { ApiClient.api.orderState("Bearer ${session.token}", id) }
            .onSuccess { order = it }
            .onFailure { error = it.message }
    }

    Column(Modifier.fillMaxSize().padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text("Staff — hotel #${session.hotelId}", style = MaterialTheme.typography.titleLarge, modifier = Modifier.weight(1f))
            if (session.role == "owner" || session.role == "manager") {
                TextButton(onClick = { showReports = !showReports }) { Text(if (showReports) "Orders" else "Reports") }
            }
            TextButton(onClick = { session.clear(); onDone() }) { Text("Logout") }
        }

        if (showReports) {
            ReportsPanel(auth = auth)
            error?.let { Text(it, color = MaterialTheme.colorScheme.error) }
            return@Column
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
                                runCatching { ApiClient.api.payDirect(auth, orderId!!, mapOf("provider" to "upi")) }
                                    .onSuccess { order = it }.onFailure { error = it.message }
                            }
                        },
                        modifier = Modifier.fillMaxWidth()
                    ) { Text("Mark UPI payment received (hotel QR)") }
                    OutlinedButton(
                        onClick = {
                            scope.launch {
                                runCatching { ApiClient.api.payDirect(auth, orderId!!, mapOf("provider" to "cash")) }
                                    .onSuccess { order = it }.onFailure { error = it.message }
                            }
                        },
                        modifier = Modifier.fillMaxWidth()
                    ) { Text("Mark cash received (paid at counter)") }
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

@Composable
fun ReportsPanel(auth: String) {
    var report by remember { mutableStateOf<RevenueReport?>(null) }
    var err by remember { mutableStateOf<String?>(null) }
    var exportStatus by remember { mutableStateOf<String?>(null) }
    var autoExported by remember { mutableStateOf(false) }
    val context = androidx.compose.ui.platform.LocalContext.current
    val scope = rememberCoroutineScope()

    LaunchedEffect(Unit) {
        runCatching { ApiClient.api.revenueReport(auth) }
            .onSuccess { report = it }
            .onFailure { err = "Report load failed: ${it.message}" }
    }

    LaunchedEffect(report != null) {
        if (report != null && !autoExported) {
            val hasPermission = Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q ||
                ContextCompat.checkSelfPermission(context, Manifest.permission.WRITE_EXTERNAL_STORAGE) ==
                    android.content.pm.PackageManager.PERMISSION_GRANTED
            if (hasPermission) {
                autoExported = true
                listOf("daily", "monthly", "yearly").forEach { period ->
                    runCatching {
                        val response = ApiClient.api.exportReport(auth, period)
                        if (!response.isSuccessful) throw IllegalStateException("Export failed")
                        val body = response.body() ?: throw IllegalStateException("No CSV returned")
                        val filename = "${period}-revenue-${System.currentTimeMillis()}.csv"
                        saveCsvToDownloads(context, filename, body)
                        filename
                    }.onSuccess { filename ->
                        exportStatus = "Automatically saved: $filename"
                    }.onFailure { exportStatus = "Automatic export failed: ${it.message}" }
                }
            }
        }
    }

    Column(Modifier.fillMaxWidth().verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Text("Revenue reports", style = MaterialTheme.typography.titleLarge)
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            listOf("daily", "monthly", "yearly").forEach { period ->
                OutlinedButton(
                    onClick = {
                        if (Build.VERSION.SDK_INT <= Build.VERSION_CODES.P &&
                            ContextCompat.checkSelfPermission(context, Manifest.permission.WRITE_EXTERNAL_STORAGE) != android.content.pm.PackageManager.PERMISSION_GRANTED &&
                            context is Activity
                        ) {
                            ActivityCompat.requestPermissions(
                                context,
                                arrayOf(Manifest.permission.WRITE_EXTERNAL_STORAGE),
                                1001
                            )
                            exportStatus = "Storage permission required. Tap Download again."
                            return@OutlinedButton
                        }
                        scope.launch {
                            runCatching {
                                val response = ApiClient.api.exportReport(auth, period)
                                if (!response.isSuccessful) {
                                    throw IllegalStateException("Export failed: ${response.code()}")
                                }
                                val body = response.body()
                                    ?: throw IllegalStateException("Export returned no CSV")
                                val filename = "${period}-revenue-${System.currentTimeMillis()}.csv"
                                saveCsvToDownloads(context, filename, body)
                                filename
                            }.onSuccess { filename ->
                                exportStatus = "Saved to Downloads: $filename"
                                err = null
                            }.onFailure { exportStatus = "Download failed: ${it.message}" }
                        }
                    },
                    modifier = Modifier.weight(1f)
                ) { Text(period.replaceFirstChar { it.uppercase() }) }
            }
        }
        exportStatus?.let { Text(it, style = MaterialTheme.typography.bodySmall) }
        report?.let { r ->
            Card(Modifier.fillMaxWidth()) {
                Column(Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    ReportLine("Today", r.totals.today_paise)
                    ReportLine("This month", r.totals.month_paise)
                    ReportLine("This year", r.totals.year_paise)
                    Text("Paid orders: ${r.totals.paid_orders}", style = MaterialTheme.typography.bodySmall)
                }
            }
            ReportSection("Daily (last 7 days)", r.daily)
            ReportSection("Monthly (last 6 months)", r.monthly)
            ReportSection("Annual", r.annual)
        }
        err?.let { Text(it, color = MaterialTheme.colorScheme.error) }
    }
}

fun saveCsvToDownloads(context: android.content.Context, filename: String, body: ResponseBody) {
    body.byteStream().use { input ->
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            val values = ContentValues().apply {
                put(MediaStore.Downloads.DISPLAY_NAME, filename)
                put(MediaStore.Downloads.MIME_TYPE, "text/csv")
                put(MediaStore.Downloads.IS_PENDING, 1)
            }
            val uri = context.contentResolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values)
                ?: throw IllegalStateException("Could not create Downloads file")
            context.contentResolver.openOutputStream(uri)?.use { output ->
                input.copyTo(output)
            } ?: throw IllegalStateException("Could not open Downloads file")
            values.clear()
            values.put(MediaStore.Downloads.IS_PENDING, 0)
            context.contentResolver.update(uri, values, null, null)
        } else {
            val directory = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS)
            if (!directory.exists()) directory.mkdirs()
            val file = File(directory, filename)
            FileOutputStream(file).use { output -> input.copyTo(output) }
        }
    }
}

@Composable
fun ReportLine(label: String, paise: Long) {
    Row(Modifier.fillMaxWidth()) {
        Text(label, Modifier.weight(1f))
        Text(paiseToString(paise), style = MaterialTheme.typography.titleMedium)
    }
}

@Composable
fun ReportSection(title: String, rows: List<ReportRow>) {
    if (rows.isEmpty()) return
    Text(title, style = MaterialTheme.typography.titleSmall, color = MaterialTheme.colorScheme.primary)
    rows.forEach { row ->
        Row(Modifier.fillMaxWidth()) {
            Text(row.bucket, Modifier.weight(1f))
            Text("${paiseToString(row.total_paise)} · ${row.orders} orders", style = MaterialTheme.typography.bodySmall)
        }
    }
}
