package com.hotelbill.app.ui

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.delay

val GfGreen = Color(0xFF1B5E20)
val GfGreenLight = Color(0xFF66BB6A)
val GfAmber = Color(0xFFFFC107)
val GfCream = Color(0xFFFFF8E1)

/**
 * gr8Appetite brand mark: a steaming bowl on a gradient disc, drawn
 * vector-style so it stays crisp at every size (welcome screen + icon).
 */
@Composable
fun Gr8AppetiteLogo(size: Dp) {
    Canvas(Modifier.size(size)) {
        val r = this.size.minDimension / 2f
        val c = Offset(this.size.width / 2f, this.size.height / 2f)

        // gradient disc
        drawCircle(
            brush = Brush.linearGradient(listOf(GfGreenLight, GfGreen)),
            radius = r,
            center = c
        )
        drawCircle(Color.White.copy(alpha = 0.25f), radius = r * 0.98f, center = c, style = Stroke(width = r * 0.03f))

        // bowl (lower half-disc) + foot
        val bowlR = r * 0.52f
        val bowlTop = Offset(c.x, c.y + r * 0.02f)
        drawArc(
            color = GfCream,
            startAngle = 0f, sweepAngle = 180f, useCenter = true,
            topLeft = Offset(bowlTop.x - bowlR, bowlTop.y),
            size = Size(bowlR * 2f, bowlR * 2f)
        )
        drawRoundRect(
            color = GfCream,
            topLeft = Offset(c.x - bowlR * 0.45f, c.y + r * 0.02f + bowlR + r * 0.06f),
            size = Size(bowlR * 0.9f, r * 0.09f),
            cornerRadius = androidx.compose.ui.geometry.CornerRadius(r * 0.04f)
        )

        // steam wisps
        val steamColor = GfCream.copy(alpha = 0.95f)
        val steamWidth = r * 0.07f
        listOf(-r * 0.18f, 0f, r * 0.18f).forEachIndexed { i, dx ->
            drawArc(
                color = steamColor,
                startAngle = 180f + (if (i == 1) 20f else 0f),
                sweepAngle = 160f, useCenter = false,
                topLeft = Offset(c.x + dx - r * 0.07f, c.y - r * 0.55f + (if (i == 1) -r * 0.10f else 0f)),
                size = Size(r * 0.14f, r * 0.22f),
                style = Stroke(width = steamWidth, cap = StrokeCap.Round)
            )
        }
    }
}

@Composable
fun WelcomeScreen(onDone: () -> Unit) {
    LaunchedEffect(Unit) {
        delay(2200)
        onDone()
    }
    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(Brush.verticalGradient(listOf(GfGreen, Color(0xFF0D2B12)))),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.Center
    ) {
        Gr8AppetiteLogo(140.dp)
        Spacer(Modifier.height(20.dp))
        Row(verticalAlignment = Alignment.Bottom) {
            Text("gr8", color = GfCream, fontSize = 40.sp, fontWeight = FontWeight.Light)
            Text("Appetite", color = GfAmber, fontSize = 40.sp, fontWeight = FontWeight.Bold)
        }
        Spacer(Modifier.height(6.dp))
        Text(
            "Live bills. Happy plates.",
            color = GfCream.copy(alpha = 0.85f),
            fontSize = 15.sp
        )
        Spacer(Modifier.height(80.dp))
        Text(
            "© gr8Holdings India Private Limited, 2027",
            color = GfCream.copy(alpha = 0.55f),
            fontSize = 12.sp
        )
        Text(
            "All rights reserved.",
            color = GfCream.copy(alpha = 0.45f),
            fontSize = 10.sp
        )
    }
}
