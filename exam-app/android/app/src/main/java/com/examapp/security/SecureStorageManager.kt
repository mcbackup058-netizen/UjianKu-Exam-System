package com.examapp.security

import android.content.Context
import android.content.SharedPreferences
import androidx.security.crypto.EncryptedSharedPreferences
import androidx.security.crypto.MasterKey

/**
 * Secure Storage Manager - Android Keystore + EncryptedSharedPreferences
 * Menyimpan token, session, dan data sensitif lainnya secara terenkripsi
 */
class SecureStorageManager private constructor(context: Context) {

    private val encryptedPrefs: SharedPreferences
    private val appPrefs: SharedPreferences

    init {
        val masterKey = MasterKey.Builder(context)
            .setKeyScheme(MasterKey.KeyScheme.AES256_GCM)
            .build()

        encryptedPrefs = EncryptedSharedPreferences.create(
            context,
            "exam_app_secure_prefs",
            masterKey,
            EncryptedSharedPreferences.PrefKeyEncryptionScheme.AES256_SIV,
            EncryptedSharedPreferences.PrefValueEncryptionScheme.AES256_GCM
        )
        appPrefs = context.getSharedPreferences("exam_app_prefs", Context.MODE_PRIVATE)
    }

    fun saveAuthToken(token: String) = encryptedPrefs.edit().putString("auth_token", token).apply()
    fun getAuthToken(): String? = encryptedPrefs.getString("auth_token", null)
    fun saveRefreshToken(token: String) = encryptedPrefs.edit().putString("refresh_token", token).apply()
    fun getRefreshToken(): String? = encryptedPrefs.getString("refresh_token", null)
    fun saveUserId(id: String) = encryptedPrefs.edit().putString("user_id", id).apply()
    fun getUserId(): String? = encryptedPrefs.getString("user_id", null)
    fun saveUserRole(role: String) = encryptedPrefs.edit().putString("user_role", role).apply()
    fun getUserRole(): String? = encryptedPrefs.getString("user_role", null)
    fun clearSession() = encryptedPrefs.edit().clear().apply()

    fun saveExamSession(examId: String, data: String) = appPrefs.edit().putString("exam_$examId", data).apply()
    fun getExamSession(examId: String): String? = appPrefs.getString("exam_$examId", null)
    fun clearExamSession(examId: String) = appPrefs.edit().remove("exam_$examId").apply()
    fun saveSetting(key: String, value: String) = appPrefs.edit().putString(key, value).apply()
    fun getSetting(key: String, default: String = ""): String? = appPrefs.getString(key, default)
    fun isFirstLaunch(): Boolean = appPrefs.getBoolean("first_launch", true)
    fun setFirstLaunchCompleted() = appPrefs.edit().putBoolean("first_launch", false).apply()

    companion object {
        @Volatile private var instance: SecureStorageManager? = null
        fun getInstance(context: Context): SecureStorageManager =
            instance ?: synchronized(this) { instance ?: SecureStorageManager(context.applicationContext).also { instance = it } }
    }
}
