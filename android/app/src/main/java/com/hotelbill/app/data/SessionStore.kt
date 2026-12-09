package com.hotelbill.app.data

import android.content.Context
import android.content.SharedPreferences

// Holds JWTs in a private prefs file. For production, swap the token field
// for EncryptedSharedPreferences (androidx.security-crypto is included).
class SessionStore(context: Context) {
    private val prefs: SharedPreferences =
        context.getSharedPreferences("hotelbill_session", Context.MODE_PRIVATE)

    var token: String
        get() = prefs.getString("token", "") ?: ""
        set(value) = prefs.edit().putString("token", value).apply()

    var role: String
        get() = prefs.getString("role", "") ?: ""
        set(value) = prefs.edit().putString("role", value).apply()

    var hotelId: Int
        get() = prefs.getInt("hotelId", -1)
        set(value) = prefs.edit().putInt("hotelId", value).apply()

    var orderId: Int
        get() = prefs.getInt("orderId", -1)
        set(value) = prefs.edit().putInt("orderId", value).apply()

    fun clear() = prefs.edit().clear().apply()
}
