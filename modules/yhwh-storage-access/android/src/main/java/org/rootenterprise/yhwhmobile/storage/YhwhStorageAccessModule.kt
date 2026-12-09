package org.rootenterprise.yhwhmobile.storage

import android.Manifest
import android.content.ActivityNotFoundException
import android.content.ClipData
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.provider.Settings
import expo.modules.kotlin.Promise
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File
import java.io.IOException

private const val storageSettingsRequestCode = 9256

class YhwhStorageAccessModule : Module() {
  private var pendingRequest: Promise? = null

  override fun definition() = ModuleDefinition {
    Name("YhwhStorageAccess")

    AsyncFunction("getHome") {
      sharedStorageHome()
    }

    Function("createSharedChild") { parentUri: String, name: String, directory: Boolean ->
      createSharedChild(parentUri, name, directory)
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
    }
  }

  private fun createSharedChild(parentUri: String, name: String, directory: Boolean): String {
    val home = sharedStorageHome() ?: throw IOException("Allow access to phone storage first.")
    val root = requireNotNull(Uri.parse(home).path)
    val uri = Uri.parse(parentUri)
    val base = File(root).canonicalFile
    val parent = File(requireNotNull(uri.path)).canonicalFile
    if (uri.scheme != "file" || !parent.isDirectory ||
      (parent != base && !parent.path.startsWith(base.path + File.separator))
    ) {
      throw IOException("Choose a folder inside phone storage.")
    }
    if (name.isBlank() || name == "." || name == ".." || name.any { it == '/' || it == '\\' || it == '\u0000' }) {
      throw IOException("Enter a single file or folder name.")
    }
    val child = File(parent, name)
    if (child.canonicalFile.parentFile != parent) {
      throw IOException("The new item is outside this folder.")
    }
    val created = if (directory) child.mkdir() else child.createNewFile()
    if (!created) {
      if (child.exists()) throw IOException("$name already exists.")
      throw IOException("Could not create $name in this folder.")
    }
    return Uri.fromFile(child).toString()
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
