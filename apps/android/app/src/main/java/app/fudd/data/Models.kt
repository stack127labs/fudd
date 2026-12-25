package app.fudd.data

import kotlinx.serialization.Serializable

@Serializable
data class Category(
    val id: String,
    val name: String,
    val emoji: String,
    val color: String,
    val isDefault: Boolean = false,
    val position: Int = 0,
    val recentCount: Int = 0,
)

@Serializable
data class Payment(
    val id: String,
    val amountMinor: Long,
    val categoryId: String,
    val note: String = "",
    val paidAt: String,
    val createdAt: String = "",
    val updatedAt: String = "",
)

@Serializable
data class CategoryTotal(
    val categoryId: String,
    val totalMinor: Long,
    val paymentCount: Int,
    val share: Double,
)

@Serializable
data class Summary(
    val month: String,
    val tz: String = "",
    val totalMinor: Long,
    val paymentCount: Int,
    val daysCounted: Int = 0,
    val averagePerDayMinor: Long,
    val byCategory: List<CategoryTotal> = emptyList(),
)

@Serializable
internal data class CategoriesResponse(val categories: List<Category>)

@Serializable
internal data class PaymentsResponse(val payments: List<Payment>)

@Serializable
internal data class ErrorBody(val error: ErrorDetail? = null)

@Serializable
internal data class ErrorDetail(val code: String = "", val message: String = "")

/** Request bodies. Null fields are left out of the JSON (the server rejects unknown or null fields). */
@Serializable
internal data class PaymentBody(
    val amountMinor: Long? = null,
    val categoryId: String? = null,
    val note: String? = null,
    val paidAt: String? = null,
)

@Serializable
internal data class CategoryBody(
    val name: String? = null,
    val emoji: String? = null,
    val color: String? = null,
)

/** `GET /api/session`. Only [setup] is required: an answer without it is not from fudd. */
@Serializable
data class SessionInfo(
    val setup: Boolean,
    val signedIn: Boolean = false,
    val currency: String? = null,
    val version: String = "",
)

@Serializable
internal data class SignInBody(val password: String, val app: String)

@Serializable
internal data class SignInResponse(val token: String? = null)

/** The Android build published on the server or on GitHub Releases (both answer the same JSON). */
@Serializable
data class AppBuild(
    val versionCode: Int,
    val versionName: String = "",
    val sizeBytes: Long,
    val sha256: String,
)
