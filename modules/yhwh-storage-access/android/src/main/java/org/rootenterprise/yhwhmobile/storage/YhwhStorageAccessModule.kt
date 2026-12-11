package org.rootenterprise.yhwhmobile.storage

import android.Manifest
import android.content.ActivityNotFoundException
import android.content.ClipData
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.media.MediaMetadataRetriever
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.provider.Settings
import android.system.Os
import android.system.OsConstants
import android.util.Base64
import android.util.Size
import androidx.core.content.FileProvider
import expo.modules.kotlin.Promise
import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.IOException
import java.io.InputStream
import java.io.OutputStream

private const val storageSettingsRequestCode = 9256
private const val thumbnailPixels = 192

class YhwhSharedFileProvider : FileProvider()

class YhwhStorageAccessModule : Module() {
  private var pendingRequest: Promise? = null
  private val root = RootFilesystem()

  override fun definition() = ModuleDefinition {
    Name("YhwhStorageAccess")

    AsyncFunction("getHome") {
      sharedStorageHome()
    }

    AsyncFunction("requestRoot") Coroutine { ->
      withContext(Dispatchers.IO) { root.request() }
    }

    AsyncFunction("releaseRoot") {
      root.release()
    }

    AsyncFunction("listFolder") Coroutine { folderUri: String ->
      withContext(Dispatchers.IO) {
        val uri = Uri.parse(folderUri)
        when (uri.scheme) {
          "file" -> listLocalFolder(uri)
          "content" -> listDocumentFolder(appContext.applicationContext.contentResolver, uri)
          rootScheme -> root.list(uri)
          else -> null
        }
      }
    }

    AsyncFunction("statPath") Coroutine { pathUri: String ->
      withContext(Dispatchers.IO) {
        val uri = Uri.parse(pathUri)
        if (uri.scheme == rootScheme) root.stat(uri) else localMetadata(absolutePath(uri, "file"))
      }
    }

    AsyncFunction("canonicalPath") Coroutine { pathUri: String ->
      withContext(Dispatchers.IO) {
        val uri = Uri.parse(pathUri)
        if (uri.scheme == rootScheme) root.canonical(uri) else canonicalLocalPath(uri)
      }
    }

    AsyncFunction("createPathChild") Coroutine { parentUri: String, name: String, directory: Boolean ->
      withContext(Dispatchers.IO) {
        val parent = Uri.parse(parentUri)
        if (parent.scheme == rootScheme) root.create(parent, name, directory)
        else createLocalChild(parent, name, directory)
      }
    }

    AsyncFunction("readRootText") Coroutine { pathUri: String, maxBytes: Int ->
      withContext(Dispatchers.IO) { root.readText(Uri.parse(pathUri), maxBytes) }
    }

    AsyncFunction("writeRootText") Coroutine { pathUri: String, text: String ->
      withContext(Dispatchers.IO) { root.writeText(Uri.parse(pathUri), text) }
    }

    AsyncFunction("deletePath") Coroutine { pathUri: String ->
      withContext(Dispatchers.IO) {
        val uri = Uri.parse(pathUri)
        if (uri.scheme == rootScheme) root.delete(uri) else deleteLocalPath(uri)
      }
    }

    AsyncFunction("movePath") Coroutine { sourceUri: String, parentUri: String, name: String ->
      withContext(Dispatchers.IO) {
        val source = Uri.parse(sourceUri)
        val parent = Uri.parse(parentUri)
        if (source.scheme == rootScheme) root.move(source, parent, name)
        else moveLocalPath(source, parent, name)
      }
    }

    AsyncFunction("copyPathContents") Coroutine { sourceUri: String, targetUri: String ->
      withContext(Dispatchers.IO) { copyPathContents(Uri.parse(sourceUri), Uri.parse(targetUri)) }
    }

    AsyncFunction("copyPathLink") Coroutine { sourceUri: String, parentUri: String, name: String ->
      withContext(Dispatchers.IO) {
        val source = Uri.parse(sourceUri)
        val parent = Uri.parse(parentUri)
        val target = if (source.scheme == rootScheme) root.readLink(source)
        else Os.readlink(absolutePath(source, "file"))
        if (parent.scheme == rootScheme) {
          root.createLink(parent, name, target)
        } else {
          val path = childPath(absolutePath(parent, "file"), name)
          Os.symlink(target, path)
          localMetadata(path)
        }
      }
    }

    AsyncFunction("videoThumbnail") Coroutine { fileUri: String ->
      withContext(Dispatchers.IO) { videoThumbnail(Uri.parse(fileUri)) }
    }

    AsyncFunction("sharedContentUri") Coroutine { fileUri: String ->
      withContext(Dispatchers.IO) { sharedContentUri(Uri.parse(fileUri)) }
    }

    Function("createSharedChild") { parentUri: String, name: String, directory: Boolean ->
      createLocalChild(Uri.parse(parentUri), name, directory).getValue("uri") as String
    }

    AsyncFunction("openFile") { contentUri: String, mimeType: String, chooser: Boolean ->
      val activity = appContext.throwingActivity
      val uri = Uri.parse(contentUri)
      require(uri.scheme == "content") { "Opening a document requires a content URI." }
      val view = Intent(Intent.ACTION_VIEW).apply {
        setDataAndTypeAndNormalize(uri, mimeType)
        clipData = ClipData.newRawUri(null, uri)
        addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
      }

      if (chooser && activity.packageManager.queryIntentActivities(view, PackageManager.MATCH_DEFAULT_ONLY).isEmpty()) {
        return@AsyncFunction "no-handler"
      }

      try {
        activity.startActivity(if (chooser) Intent.createChooser(view, "Open in") else view)
        "opened"
      } catch (_: ActivityNotFoundException) {
        "no-handler"
      } catch (_: SecurityException) {
        "cannot-grant"
      }
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("requestHome") { promise: Promise ->
      val existing = sharedStorageHome()
      if (existing != null || Build.VERSION.SDK_INT < Build.VERSION_CODES.R) {
        promise.resolve(existing)
        return@AsyncFunction
      }
      if (pendingRequest != null) {
        promise.reject("ERR_SETTINGS_IN_PROGRESS", "Storage settings are already open.", null)
        return@AsyncFunction
      }
      val activity = appContext.currentActivity
      if (activity == null) {
        promise.reject("ERR_STORAGE_SETTINGS_UNAVAILABLE", "Could not open storage settings.", null)
        return@AsyncFunction
      }

      pendingRequest = promise
      try {
        val packageUri = Uri.fromParts("package", activity.packageName, null)
        try {
          activity.startActivityForResult(
            Intent(Settings.ACTION_MANAGE_APP_ALL_FILES_ACCESS_PERMISSION, packageUri),
            storageSettingsRequestCode
          )
        } catch (_: ActivityNotFoundException) {
          activity.startActivityForResult(
            Intent(Settings.ACTION_MANAGE_ALL_FILES_ACCESS_PERMISSION),
            storageSettingsRequestCode
          )
        }
      } catch (error: Exception) {
        pendingRequest = null
        promise.reject("ERR_STORAGE_SETTINGS_UNAVAILABLE", "Could not open storage settings.", error)
      }
    }.runOnQueue(Queues.MAIN)

    OnActivityResult { _, (requestCode) ->
      if (requestCode == storageSettingsRequestCode) {
        val promise = pendingRequest
        pendingRequest = null
        promise?.resolve(sharedStorageHome())
      }
    }

    OnDestroy {
      pendingRequest?.resolve()
      pendingRequest = null
      root.release()
    }
  }

  private fun copyPathContents(source: Uri, target: Uri) {
    when {
      source.scheme == rootScheme && target.scheme == rootScheme -> root.copy(source, target)
      source.scheme == rootScheme -> root.read(source) { input ->
        outputStream(target).use { input.copyTo(it) }
      }
      target.scheme == rootScheme -> inputStream(source).use { input ->
        root.write(target) { input.copyTo(it) }
      }
      else -> throw IOException("Choose a root path for this transfer.")
    }
  }

  private fun inputStream(uri: Uri): InputStream = when (uri.scheme) {
    "file" -> regularFile(uri).inputStream()
    "content" -> appContext.applicationContext.contentResolver.openInputStream(uri)
      ?: throw IOException("Cannot read $uri.")
    else -> throw IOException("Cannot read $uri.")
  }

  private fun outputStream(uri: Uri): OutputStream = when (uri.scheme) {
    "file" -> regularFile(uri).outputStream()
    "content" -> appContext.applicationContext.contentResolver.openOutputStream(uri, "wt")
      ?: throw IOException("Cannot write $uri.")
    else -> throw IOException("Cannot write $uri.")
  }

  private fun regularFile(uri: Uri): File {
    val path = absolutePath(uri, "file")
    if (!OsConstants.S_ISREG(Os.stat(path).st_mode)) throw IOException("$path is not a regular file.")
    return File(path)
  }

  private fun videoThumbnail(uri: Uri): String? {
    val context = appContext.applicationContext
    val provided = if (uri.scheme == "content" && Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
      runCatching { context.contentResolver.loadThumbnail(uri, Size(thumbnailPixels, thumbnailPixels), null) }.getOrNull()
    } else null
    val bitmap = provided ?: runCatching {
      val retriever = MediaMetadataRetriever()
      try {
        if (uri.scheme == "file") retriever.setDataSource(requireNotNull(uri.path))
        else retriever.setDataSource(context, uri)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
          retriever.getScaledFrameAtTime(-1L, MediaMetadataRetriever.OPTION_CLOSEST_SYNC, thumbnailPixels, thumbnailPixels)
        } else {
          val frame = retriever.frameAtTime ?: return null
          val scale = minOf(1.0, thumbnailPixels.toDouble() / maxOf(frame.width, frame.height))
          Bitmap.createScaledBitmap(frame, (frame.width * scale).toInt().coerceAtLeast(1),
            (frame.height * scale).toInt().coerceAtLeast(1), true).also { if (it !== frame) frame.recycle() }
        }
      } finally {
        retriever.release()
      }
    }.getOrNull() ?: return null

    return try {
      val bytes = ByteArrayOutputStream()
      if (bitmap.compress(Bitmap.CompressFormat.JPEG, 78, bytes)) {
        "data:image/jpeg;base64," + Base64.encodeToString(bytes.toByteArray(), Base64.NO_WRAP)
      } else null
    } finally {
      bitmap.recycle()
    }
  }

  private fun sharedContentUri(uri: Uri): String? {
    val home = sharedStorageHome() ?: return null
    if (uri.scheme != "file" || uri.path == null) return null
    val root = File(requireNotNull(Uri.parse(home).path)).canonicalFile
    val target = File(requireNotNull(uri.path)).canonicalFile
    if (!target.path.startsWith(root.path + File.separator)) return null
    if (!target.isFile || !target.canRead()) throw IOException("${target.name} is no longer available.")
    val context = appContext.applicationContext
    return FileProvider.getUriForFile(context, "${context.packageName}.shared-files", target).toString()
  }

  @Suppress("DEPRECATION")
  private fun sharedStorageHome(): String? {
    val context = appContext.reactContext ?: return null
    val granted = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
      Environment.isExternalStorageManager()
    } else {
      context.checkSelfPermission(Manifest.permission.READ_EXTERNAL_STORAGE) == PackageManager.PERMISSION_GRANTED &&
        context.checkSelfPermission(Manifest.permission.WRITE_EXTERNAL_STORAGE) == PackageManager.PERMISSION_GRANTED
    }
    if (!granted) {
      return null
    }

    val root = Environment.getExternalStorageDirectory()
    return if (root.isDirectory && root.canRead()) Uri.fromFile(root).toString() else null
  }
}
