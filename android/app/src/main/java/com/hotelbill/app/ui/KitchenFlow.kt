package com.hotelbill.app.ui

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.hotelbill.app.data.ApiClient
import com.hotelbill.app.data.KitchenItem
import com.hotelbill.app.data.SessionStore
import kotlinx.coroutines.delay

// Kitchen chef profile: clubbed totals per menu item across all live orders.
// Read-only view; manager/waiter mark items SERVED / COMPLETED from the
// staff app, and this board refreshes every 5 seconds.
@Composable
fun KitchenFlow(session: SessionStore, onDone: () -> Unit) {
    val auth = "Bearer ${session.token}"
    var rows by remember { mutableStateOf<List<KitchenItem>>(emptyList()) }
    var error by remember { mutableStateOf<String?>(null) }
    var tick by remember { mutableIntStateOf(0) }

    LaunchedEffect(Unit) {
        while (true) {
            runCatching { ApiClient.api.kitchen(auth) }
                .onSuccess { rows = it; error = null }
                .onFailure { error = "Kitchen load failed: ${it.message}" }
            delay(5000)
        }
    }

    Column(Modifier.fillMaxSize().padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text("Kitchen board", style = MaterialTheme.typography.titleLarge, modifier = Modifier.weight(1f))
            TextButton(onClick = { tick++ }) { Text("Refresh") }
            TextButton(onClick = { session.clear(); onDone() }) { Text("Logout") }
        }
        Text("Clubbed live orders · auto-refresh 5s", style = MaterialTheme.typography.bodySmall)

        if (rows.isEmpty()) {
            Text("No live items. New orders appear here automatically.")
        } else {
            LazyColumn(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                items(rows, key = { it.menu_item_id }) { row ->
                    Card(Modifier.fillMaxWidth()) {
                        Column(Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                            Text("${row.name}  ×  ${row.ordered_qty + row.served_qty}", style = MaterialTheme.typography.titleMedium)
                            Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                                Badge { Text("to cook ${row.ordered_qty}") }
                                Badge { Text("served ${row.served_qty}") }
                                if (row.completed_qty > 0) Badge { Text("done ${row.completed_qty}") }
                            }
                        }
                    }
                }
            }
        }
        error?.let { Text(it, color = MaterialTheme.colorScheme.error) }
    }
}
