package com.hotelbill.app.data

import com.hotelbill.app.BuildConfig

import com.jakewharton.retrofit2.converter.kotlinx.serialization.asConverterFactory
import kotlinx.coroutines.channels.awaitClose
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.callbackFlow
import kotlinx.serialization.json.Json
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.ResponseBody
import okhttp3.WebSocket
import okhttp3.WebSocketListener
import retrofit2.Retrofit
import retrofit2.Response
import retrofit2.http.Body
import retrofit2.http.GET
import retrofit2.http.Header
import retrofit2.http.POST
import retrofit2.http.Path
import retrofit2.http.Streaming
import java.util.concurrent.TimeUnit

interface HotelBillApi {
    @POST("auth/customer/otp/request")
    suspend fun requestOtp(@Body phone: Map<String, String>): OtpRequestResponse

    @POST("auth/customer/otp/verify")
    suspend fun verifyOtp(@Body body: OtpVerifyRequest): OtpVerifyResponse

    @POST("auth/customer/refresh")
    suspend fun refreshToken(@Header("Authorization") auth: String): OtpVerifyResponse

    @POST("auth/staff/login")
    suspend fun staffLogin(@Body body: StaffLoginRequest): StaffLoginResponse

    @GET("menu/{hotelId}")
    suspend fun menu(@Path("hotelId") hotelId: Int): List<MenuItem>

    @POST("orders")
    suspend fun createOrder(
        @Header("Authorization") auth: String,
        @Body body: CreateOrderRequest
    ): OrderState

    @POST("orders/{id}/items")
    suspend fun addItem(
        @Header("Authorization") auth: String,
        @Header("Idempotency-Key") key: String,
        @Path("id") orderId: Int,
        @Body body: AddItemRequest
    ): OrderState

    @POST("orders/{id}/bill")
    suspend fun raiseBill(@Header("Authorization") auth: String, @Path("id") orderId: Int): OrderState

    @POST("orders/{id}/items/{itemId}/status")
    suspend fun updateItemStatus(
        @Header("Authorization") auth: String,
        @Path("id") orderId: Int,
        @Path("itemId") itemId: Int,
        @Body body: ItemStatusRequest
    ): OrderState

    @POST("payments/{orderId}/pay-direct")
    suspend fun payDirect(
        @Header("Authorization") auth: String,
        @Path("orderId") orderId: Int,
        @Body body: Map<String, String> = emptyMap()
    ): OrderState

    @GET("payments/{orderId}/upi")
    suspend fun upiInfo(
        @Header("Authorization") auth: String,
        @Path("orderId") orderId: Int
    ): UpiInfo

    @GET("kitchen")
    suspend fun kitchen(@Header("Authorization") auth: String): List<KitchenItem>

    @GET("reports/revenue")
    suspend fun revenueReport(@Header("Authorization") auth: String): RevenueReport

    @Streaming
    @GET("reports/export/{period}")
    suspend fun exportReport(
        @Header("Authorization") auth: String,
        @Path("period") period: String
    ): Response<ResponseBody>

    @GET("orders/{id}")
    suspend fun orderState(
        @Header("Authorization") auth: String,
        @Path("id") orderId: Int
    ): OrderState

    @POST("payments/{orderId}/create")
    suspend fun createPayment(
        @Header("Authorization") auth: String,
        @Path("orderId") orderId: Int
    ): PayCreateResponse
}

object ApiClient {
    val json = Json { ignoreUnknownKeys = true; encodeDefaults = true }

    private val client = OkHttpClient.Builder()
        .connectTimeout(10, TimeUnit.SECONDS)
        .readTimeout(30, TimeUnit.SECONDS)
        .build()

    val api: HotelBillApi = Retrofit.Builder()
        .baseUrl(BuildConfig.API_BASE_URL.trimEnd('/') + "/")
        .client(client)
        .addConverterFactory(json.asConverterFactory("application/json".toMediaType()))
        .build()
        .create(HotelBillApi::class.java)

    fun wsUrl(orderId: Int, token: String): String {
        val base = BuildConfig.API_BASE_URL.replace("http", "ws").trimEnd('/')
        return "$base/ws?orderId=$orderId&token=$token"
    }

    // Emits every server-pushed order state; the bill screen only ever
    // renders what the server sent. UI resyncs via HTTP on reconnect.
    fun orderEvents(orderId: Int, token: String): Flow<OrderEvent> = callbackFlow {
        val request = Request.Builder().url(wsUrl(orderId, token)).build()
        var closed = false

        val ws = client.newWebSocket(request, object : WebSocketListener() {
            override fun onMessage(webSocket: WebSocket, text: String) {
                val evt = runCatching { json.decodeFromString<OrderEvent>(text) }.getOrNull() ?: return
                trySend(evt)
            }

            override fun onFailure(webSocket: WebSocket, t: Throwable, response: okhttp3.Response?) {
                if (!closed) trySend(OrderEvent(type = "connection.lost"))
                close()
            }

            override fun onClosed(webSocket: WebSocket, code: Int, reason: String) {
                if (!closed) trySend(OrderEvent(type = "connection.closed"))
                close()
            }

            private fun close() {
                closed = true
                this@callbackFlow.close()
            }
        })

        awaitClose { ws.cancel() }
    }
}
