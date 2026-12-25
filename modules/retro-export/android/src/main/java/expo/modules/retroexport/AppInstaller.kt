package expo.modules.retroexport

import android.content.Context
import android.content.Intent
import android.content.pm.PackageInfo
import android.content.pm.PackageManager
import android.content.pm.Signature
import android.net.Uri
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
    /** "started" or "permission": then the system page is open where the person allows installing from this app. */
    fun install(name: String): String {
        require(name.matches(Regex("[0-9a-f]{64}\\.apk"))) { "Некорректный файл" }
        val file = File(folder(), name); check(file.isFile) { "Обновление ещё не скачано" }; verify(file)
        if (!context.packageManager.canRequestPackageInstalls()) {
            context.startActivity(Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:${context.packageName}")).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
            return "permission"
        }
        val uri = FileProvider.getUriForFile(context, context.packageName + ".retro.files", file)
        context.startActivity(Intent(Intent.ACTION_VIEW).setDataAndType(uri, "application/vnd.android.package-archive").addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_GRANT_READ_URI_PERMISSION))
        return "started"
    }
    /** After a successful update the file is of no use. */
    fun clean() { folder().listFiles()?.forEach { it.delete() } }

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
