package com.hotelbill.app.data

import kotlinx.serialization.Serializable

@Serializable
data class MenuItem(
    val id: Int,
    val name: String,
    val price_paise: Int,
    val gst_rate_bp: Int,
    val hsn_sac: String? = null,
    val category: String = "food",
    val available: Boolean = true
)

@Serializable
data class OrderState(
    val order_id: Int,
    val status: String,
    val version: Int,
    val table_ref: String = "",
    val invoice_number: String = "",
    val lines: List<BillLine> = emptyList(),
    val taxable_paise: Long = 0,
    val tax_paise: Long = 0,
    val cgst_paise: Long = 0,
    val sgst_paise: Long = 0,
    val total_paise: Long = 0,
    val payment: PaymentInfo? = null
)

@Serializable
data class BillLine(
    val id: Int,
    val menu_item_id: Int,
    val name: String,
    val unit_paise: Int,
    val qty: Int,
    val gst_rate_bp: Int,
    val line_paise: Long,
    val status: String = "ORDERED"
)

// Kitchen display row: clubbed quantities per menu item across live orders.
@Serializable
data class KitchenItem(
    val menu_item_id: Int,
    val name: String,
    val ordered_qty: Int = 0,
    val served_qty: Int = 0,
    val completed_qty: Int = 0
)

@Serializable
data class ItemStatusRequest(val status: String)

// Direct-UPI payment info for the hotel's own QR (default payment path).
@Serializable
data class UpiInfo(
    val upi_available: Boolean = false,
    val upi_id: String? = null,
    val upi_intent: String? = null,
    val total_paise: Long = 0
)

@Serializable
data class PaymentInfo(
    val provider: String? = null,
    val status: String? = null,
    val amount_paise: Long? = null,
    val provider_payment_id: String? = null,
    val method: String? = null
)

@Serializable
data class OrderEvent(val type: String, val version: Int = -1, val order: OrderState? = null)

@Serializable
data class StaffLoginRequest(val hotelCode: String, val staffId: Int, val pin: String)

@Serializable
data class StaffLoginResponse(val token: String, val role: String, val hotelId: Int)

@Serializable
data class OtpRequestResponse(val otp_required: Boolean)

@Serializable
data class OtpVerifyRequest(val phone: String, val code: String)

@Serializable
data class OtpVerifyResponse(val token: String, val customerId: Int)

@Serializable
data class AddItemRequest(val menu_item_id: Int, val qty: Int)

@Serializable
data class CreateOrderRequest(val table_ref: String, val customer_id: Int? = null)

@Serializable
data class PayCreateResponse(
    val razorpay_order_id: String,
    val amount_paise: Long,
    val key_id: String
)

fun paiseToString(paise: Long): String {
    val negative = paise < 0
    val abs = if (negative) -paise else paise
    val rupees = abs / 100
    val ps = abs % 100
    return (if (negative) "-" else "") + "₹" + rupees + "." + ps.toString().padStart(2, '0')
}

// ---- Revenue reports (manager/owner profile) ----

@Serializable
data class RevenueReport(
    val totals: ReportTotals = ReportTotals(),
    val daily: List<ReportRow> = emptyList(),
    val monthly: List<ReportRow> = emptyList(),
    val annual: List<ReportRow> = emptyList()
)

@Serializable
data class ReportTotals(
    val today_paise: Long = 0,
    val month_paise: Long = 0,
    val year_paise: Long = 0,
    val paid_orders: Int = 0
)

@Serializable
data class ReportRow(
    val bucket: String,
    val total_paise: Long = 0,
    val orders: Int = 0
)
