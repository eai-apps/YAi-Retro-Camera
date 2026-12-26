package expo.modules.retroexport

import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.ClipData
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageInfo
import android.content.pm.PackageInstaller
import android.content.pm.PackageManager
import android.content.pm.Signature
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.core.content.FileProvider
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest

/**
 * Downloads the next APK of this app from its own release page and hands it to the system installer.
 * For builds outside the shops only: Google Play forbids self-updating, see HANDOFF.
 */
class AppInstaller(private val context: Context, private val files: MediaFiles) {
    @Volatile var progress = -1; private set
    @Volatile private var stopped = false
    private val home = "https://github.com/eai-apps/YAi-Retro-Camera/releases/download/"
    private fun folder() = File(files.root, "update").apply { mkdirs() }
    fun stop() { stopped = true }

    fun download(url: String, sha256: String, size: Long): String {
        require(url.startsWith(home) && !url.contains("..")) { "Чужая ссылка" }
        require(sha256.matches(Regex("[0-9a-f]{64}")) && size in 1_000_000..600_000_000) { "Некорректное описание обновления" }
        val target = File(folder(), "$sha256.apk")
        if (target.isFile && target.length() == size && hash(target) == sha256) { verify(target); progress = 100; return target.name }
        folder().listFiles()?.forEach { it.delete() }
        check(folder().usableSpace > size * 2) { "Не хватает места: нужно ${size * 2 / 1_000_000} МБ" }
        stopped = false; progress = 0
        val temp = File(folder(), "$sha256.part")
        try {
            val connection = (URL(url).openConnection() as HttpURLConnection).apply { connectTimeout = 20_000; readTimeout = 30_000; useCaches = false }
            try {
                check(connection.responseCode == 200) { "Сервер ответил ${connection.responseCode}. Попробуй позже." }
                check(connection.url.protocol == "https") { "Небезопасная загрузка" }
                connection.inputStream.use { input -> temp.outputStream().use { output ->
                    val buffer = ByteArray(1 shl 16); var done = 0L
                    while (true) {
                        val n = input.read(buffer); if (n < 0) break
                        check(!stopped) { "Загрузка остановлена" }
                        output.write(buffer, 0, n); done += n; check(done <= size) { "Файл больше обещанного. Попробуй через пару минут." }
                        progress = (done * 100 / size).toInt().coerceAtMost(99)
                    }
                } }
            } finally { connection.disconnect() }
            check(temp.length() == size && hash(temp) == sha256) { "Файл скачался с ошибкой. Попробуй через пару минут." }
            check(temp.renameTo(target)) { "Не удалось сохранить обновление" }
            verify(target); progress = 100; return target.name
        } catch (e: Exception) { progress = -1; temp.delete(); target.delete(); throw e }
    }
    /**
     * "started" or "permission": then the system page is open where the person allows installing from this app.
     * [other] hands the bytes to Android itself instead of showing the file to an installer program.
     */
    fun install(name: String, other: Boolean = false): String {
        require(name.matches(Regex("[0-9a-f]{64}\\.apk"))) { "Некорректный файл" }
        val file = File(folder(), name); check(file.isFile) { "Обновление ещё не скачано" }; verify(file)
        if (!context.packageManager.canRequestPackageInstalls()) {
            context.startActivity(Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:${context.packageName}")).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
            return "permission"
        }
        if (other) { bySession(file); return "started" }
        val uri = FileProvider.getUriForFile(context, context.packageName + ".retro.files", file)
        val intent = Intent(Intent.ACTION_VIEW).setDataAndType(uri, APK).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_GRANT_READ_URI_PERMISSION)
        intent.clipData = ClipData.newRawUri("", uri)
        // Xiaomi passes the file from one installer to another, and the permission to read it does not travel along: the second one then
        // reports a "problem parsing the package". So every installer of the phone may read this one file.
        val readers = context.packageManager.queryIntentActivities(intent, 0).map { it.activityInfo.packageName } + INSTALLERS
        for (reader in readers.distinct()) try { context.grantUriPermission(reader, uri, Intent.FLAG_GRANT_READ_URI_PERMISSION) } catch (e: Exception) { android.util.Log.w("RetroExport", "grant $reader", e) }
        context.startActivity(intent)
        return "started"
    }
    /** What Android said after the last attempt of the other way; empty while everything is fine. */
    @Volatile var trouble = ""; private set
    private fun bySession(file: File) {
        trouble = ""
        val installer = context.packageManager.packageInstaller
        installer.mySessions.forEach { try { installer.abandonSession(it.sessionId) } catch (e: Exception) { android.util.Log.w("RetroExport", "old session", e) } }
        val id = installer.createSession(PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL).apply { setAppPackageName(context.packageName); setSize(file.length()) })
        installer.openSession(id).use { session ->
            session.openWrite("update", 0, file.length()).use { out -> file.inputStream().use { it.copyTo(out, 1 shl 16) }; session.fsync(out) }
            val action = "${context.packageName}.INSTALL_$id"
            val receiver = object : BroadcastReceiver() {
                override fun onReceive(from: Context, answer: Intent) {
                    val status = answer.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE)
                    if (status == PackageInstaller.STATUS_PENDING_USER_ACTION) {
                        @Suppress("DEPRECATION") val ask = answer.getParcelableExtra<Intent>(Intent.EXTRA_INTENT)
                        try { ask?.let { context.startActivity(it.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) } } catch (e: Exception) { trouble = e.message ?: "Телефон не показал окно установки" }
                        return
                    }
                    try { context.unregisterReceiver(this) } catch (_: IllegalArgumentException) { /* already gone */ }
                    if (status != PackageInstaller.STATUS_SUCCESS && status != PackageInstaller.STATUS_FAILURE_ABORTED) trouble = answer.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE) ?: "Код $status"
                }
            }
            if (Build.VERSION.SDK_INT >= 33) context.registerReceiver(receiver, IntentFilter(action), Context.RECEIVER_NOT_EXPORTED) else context.registerReceiver(receiver, IntentFilter(action))
            val flags = PendingIntent.FLAG_UPDATE_CURRENT or if (Build.VERSION.SDK_INT >= 31) PendingIntent.FLAG_MUTABLE else 0
            session.commit(PendingIntent.getBroadcast(context, id, Intent(action).setPackage(context.packageName), flags).intentSender)
        }
    }
    /**
     * After a successful update the file is of no use. A newer one stays: Android may restart this app while the person
     * is still in the system page or in the installer, and the file must not vanish under them.
     */
    @Suppress("DEPRECATION")
    fun clean() {
        val own = context.packageManager.getPackageInfo(context.packageName, 0).longVersionCode
        folder().listFiles()?.forEach { if (it.name.endsWith(".part") && progress < 0 || it.name.endsWith(".apk") && (context.packageManager.getPackageArchiveInfo(it.path, 0)?.longVersionCode ?: 0) <= own) it.delete() }
    }
    private companion object {
        const val APK = "application/vnd.android.package-archive"
        val INSTALLERS = listOf("com.miui.packageinstaller", "com.miui.global.packageinstaller", "com.google.android.packageinstaller", "com.android.packageinstaller", "com.samsung.android.packageinstaller")
    }

    private fun hash(file: File): String {
        val digest = MessageDigest.getInstance("SHA-256"); val buffer = ByteArray(1 shl 16)
        file.inputStream().use { while (true) { val n = it.read(buffer); if (n < 0) break; digest.update(buffer, 0, n) } }
        return digest.digest().joinToString("") { "%02x".format(it) }
    }
    /** Checks what the phone is able to tell. The system installer compares signatures once more and is the one who decides. */
    internal fun verify(file: File) {
        val manager = context.packageManager
        val fresh = info(file) ?: error("Файл не похож на приложение")
        val own = manager.getPackageInfo(context.packageName, PackageManager.GET_SIGNING_CERTIFICATES)
        check(fresh.packageName == own.packageName) { "Это другое приложение" }
        val signs = signs(fresh)
        check(signs.isEmpty() || signs == signs(own)) { "Подпись файла не совпадает. Обновление остановлено." }
        check(fresh.longVersionCode >= own.longVersionCode) { "Этот файл старее установленного" }
    }
    /** Android 10-12 reads the signature of a file only when asked in the old way, newer versions only in the new one. */
    @Suppress("DEPRECATION")
    internal fun info(file: File): PackageInfo? = context.packageManager.getPackageArchiveInfo(file.path, PackageManager.GET_SIGNING_CERTIFICATES or PackageManager.GET_SIGNATURES)
        ?: context.packageManager.getPackageArchiveInfo(file.path, PackageManager.GET_SIGNATURES) ?: context.packageManager.getPackageArchiveInfo(file.path, 0)
    @Suppress("DEPRECATION")
    internal fun signs(info: PackageInfo): Set<Signature> = info.signingInfo?.apkContentsSigners?.takeIf { it.isNotEmpty() }?.toSet() ?: info.signatures?.toSet().orEmpty()
}
