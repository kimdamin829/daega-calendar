package com.daega.calendar.data

import com.daega.calendar.BuildConfig
import okhttp3.OkHttpClient
import okhttp3.Request
import org.json.JSONArray
import org.json.JSONObject
import java.time.YearMonth
import java.time.format.DateTimeFormatter
import java.util.concurrent.TimeUnit

object SupabaseApi {
    private val client = OkHttpClient.Builder()
        .connectTimeout(5, TimeUnit.SECONDS)
        .readTimeout(10, TimeUnit.SECONDS)
        .build()

    private val dateFormatter = DateTimeFormatter.ofPattern("yyyy-MM-dd")
    private const val FETCH_PAGE_SIZE = 1000
    private const val FETCH_MAX_PAGES = 50

    val isConfigured: Boolean
        get() = BuildConfig.SUPABASE_URL.isNotBlank() && BuildConfig.SUPABASE_ANON_KEY.isNotBlank()

    fun fetchReservationsForMonth(month: YearMonth): List<Reservation> {
        if (!isConfigured) return emptyList()

        val start = month.atDay(1).format(dateFormatter)
        val end = month.atEndOfMonth().format(dateFormatter)
        val rows = mutableListOf<Reservation>()
        var from = 0

        repeat(FETCH_MAX_PAGES) {
            val page = fetchReservationPage(start, end, from, from + FETCH_PAGE_SIZE - 1)
            if (page.isEmpty()) {
                return rows.filter { it.storeId == BuildConfig.STORE_ID }
            }
            if (from > 0 && rows.first().id == page.first().id) {
                throw IllegalStateException("예약 데이터를 이어서 불러오지 못했습니다.")
            }
            rows.addAll(page)
            from += page.size
        }

        throw IllegalStateException("예약 데이터를 이어서 불러오지 못했습니다.")
    }

    private fun fetchReservationPage(
        start: String,
        end: String,
        from: Int,
        to: Int,
    ): List<Reservation> {
        val baseUrl = BuildConfig.SUPABASE_URL.trimEnd('/')
        val url =
            "$baseUrl/rest/v1/reservations" +
                "?select=id,store_id,date,time,adult_count,child_count,infant_count,party_separator,guest_name,seat,memo,color,start_minutes,duration_minutes,created_at" +
                "&store_id=eq.${BuildConfig.STORE_ID}" +
                "&date=gte.$start" +
                "&date=lte.$end" +
                "&order=date.asc" +
                "&order=start_minutes.asc" +
                "&order=id.asc"

        val request = Request.Builder()
            .url(url)
            .header("apikey", BuildConfig.SUPABASE_ANON_KEY)
            .header("Authorization", "Bearer ${BuildConfig.SUPABASE_ANON_KEY}")
            .header("Accept", "application/json")
            .header("Range", "$from-$to")
            .header("Prefer", "count=exact")
            .get()
            .build()

        client.newCall(request).execute().use { response ->
            if (!response.isSuccessful) {
                throw IllegalStateException("Supabase 오류: ${response.code}")
            }

            val array = JSONArray(response.body?.string().orEmpty())
            return List(array.length()) { index ->
                parseReservation(array.getJSONObject(index))
            }
        }
    }

    private fun parseReservation(json: JSONObject) = Reservation(
        id = json.getString("id"),
        storeId = json.optString("store_id", ""),
        date = json.getString("date"),
        time = json.optString("time", "00:00:00"),
        guestName = json.optString("guest_name", ""),
        adultCount = json.optInt("adult_count", 1),
        childCount = json.optInt("child_count", 0),
        infantCount = json.optInt("infant_count", 0),
        partySeparator = if (json.isNull("party_separator")) null else json.optString("party_separator"),
        seat = if (json.isNull("seat")) null else json.optString("seat"),
        memo = if (json.isNull("memo")) null else json.optString("memo"),
        color = if (json.isNull("color")) null else json.optString("color"),
        startMinutes = json.optInt("start_minutes", 0),
        durationMinutes = json.optInt("duration_minutes", 60),
        createdAt = json.optString("created_at", ""),
    )
}
