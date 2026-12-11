package org.rootenterprise.yhwhmobile.storage

import android.content.ContentResolver
import android.net.Uri
import android.os.Build
import android.provider.DocumentsContract
import android.provider.DocumentsContract.Document
import android.system.ErrnoException
import android.system.Os
import android.system.OsConstants
import android.webkit.MimeTypeMap
import expo.modules.kotlin.exception.CodedException
import java.io.File
import java.io.IOException
import java.nio.file.FileVisitResult
import java.nio.file.Files
import java.nio.file.Path
import java.nio.file.SimpleFileVisitor
import java.nio.file.attribute.BasicFileAttributes

internal fun absolutePath(uri: Uri, scheme: String): String {
  val path = uri.path
  require(uri.scheme == scheme && uri.authority.isNullOrEmpty() &&
    uri.query == null && uri.fragment == null && path != null &&
    path.startsWith('/') && '\u0000' !in path) { "Enter an absolute filesystem path." }
  return path.trimEnd('/').ifEmpty { "/" }
}

internal fun childPath(parent: String, name: String): String {
  require(name.isNotEmpty() && name != "." && name != ".." &&
    name.none { it == '/' || it == '\u0000' }) { "Enter a single file or folder name." }
  return "${parent.trimEnd('/')}/$name"
}

internal fun mutablePath(uri: Uri, scheme: String): String {
  val path = absolutePath(uri, scheme)
  require(path.any { it != '/' } && path.split('/').none { it == "." || it == ".." }) {
    "Choose a file or folder inside the filesystem."
  }
  return path
}

internal fun pathMetadata(
  uri: Uri,
  path: String,
  mode: Int? = null,
  size: Long? = null,
  modified: Long? = null,
  symlink: Boolean = false
): Map<String, Any> = buildMap {
  val name = if (path == "/") "/" else path.substringAfterLast('/')
  val folder = mode != null && OsConstants.S_ISDIR(mode)
  val regular = mode != null && OsConstants.S_ISREG(mode)
  put("uri", uri.toString())
  put("name", name)
  put("folder", folder)
  if (mode != null) put("regular", regular)
  if (symlink) put("symlink", true)
  if (regular) {
    if (size != null) put("size", size)
    val mime = MimeTypeMap.getSingleton().getMimeTypeFromExtension(name.substringAfterLast('.', "").lowercase())
    if (mime != null) put("mime", mime)
  }
  if (modified != null && modified > 0) put("modified", modified)
}

internal fun localMetadata(path: String): Map<String, Any> {
  val local = Os.lstat(path)
  val symlink = OsConstants.S_ISLNK(local.st_mode)
  val attributes = if (symlink) {
    try { Os.stat(path) } catch (_: ErrnoException) { local }
  } else local
  return pathMetadata(Uri.fromFile(File(path)), path, attributes.st_mode,
    attributes.st_size, attributes.st_mtime * 1000, symlink)
}

internal fun canonicalLocalPath(uri: Uri): String {
  val path = absolutePath(uri, "file")
  val file = File(path)
  if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) return file.toPath().toRealPath().toString()
  Os.stat(path)
  return file.canonicalPath
}

internal fun listLocalFolder(uri: Uri): List<Map<String, Any>> {
  val path = absolutePath(uri, "file")
  val folder = File(path)
  fun describe(child: File): Map<String, Any> = try {
    localMetadata(child.path)
  } catch (_: ErrnoException) {
    // Directory entries can be visible even when metadata is restricted.
    pathMetadata(Uri.fromFile(child), child.path)
  }
  if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
    Files.newDirectoryStream(folder.toPath()).use { entries ->
      return entries.map { describe(it.toFile()) }
    }
  }
  val children = folder.listFiles() ?: throw IOException("Cannot read $path.")
  return children.map(::describe)
}

internal fun createLocalChild(parent: Uri, name: String, directory: Boolean): Map<String, Any> {
  val path = childPath(absolutePath(parent, "file"), name)
  if (directory) {
    Os.mkdir(path, 0x1ff)
  } else {
    Os.close(Os.open(path, OsConstants.O_WRONLY or OsConstants.O_CREAT or OsConstants.O_EXCL, 0x1b6))
  }
  return localMetadata(path)
}

internal fun deleteLocalPath(uri: Uri) {
  val path = mutablePath(uri, "file")
  if (!OsConstants.S_ISDIR(Os.lstat(path).st_mode)) {
    Os.remove(path)
    return
  }
  // Walk only actual directories, so removing a symlink never deletes its target.
  if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
    Files.walkFileTree(File(path).toPath(), object : SimpleFileVisitor<Path>() {
      override fun visitFile(file: Path, attrs: BasicFileAttributes): FileVisitResult {
        Files.delete(file)
        return FileVisitResult.CONTINUE
      }

      override fun postVisitDirectory(dir: Path, error: IOException?): FileVisitResult {
        if (error != null) throw error
        Files.delete(dir)
        return FileVisitResult.CONTINUE
      }
    })
  } else {
    val children = File(path).listFiles() ?: throw IOException("Cannot read $path.")
    children.forEach { deleteLocalPath(Uri.fromFile(it)) }
    Os.remove(path)
  }
}

internal fun moveLocalPath(source: Uri, parent: Uri, name: String): Map<String, Any> {
  val from = mutablePath(source, "file")
  val to = childPath(absolutePath(parent, "file"), name)
  try {
    Os.lstat(to)
    throw IOException("$name already exists.")
  } catch (error: ErrnoException) {
    if (error.errno != OsConstants.ENOENT) throw error
  }
  try {
    Os.rename(from, to)
  } catch (error: ErrnoException) {
    if (error.errno != OsConstants.EXDEV) throw error
    throw CodedException("ERR_CROSS_DEVICE_MOVE", error.localizedMessage, error)
  }
  return localMetadata(to)
}

internal fun listDocumentFolder(resolver: ContentResolver, uri: Uri): List<Map<String, Any>>? {
  if (!DocumentsContract.isTreeUri(uri)) return null
  val parentId = if (uri.pathSegments.getOrNull(2) == "document") {
    DocumentsContract.getDocumentId(uri)
  } else DocumentsContract.getTreeDocumentId(uri)
  val children = DocumentsContract.buildChildDocumentsUriUsingTree(uri, parentId)
  val columns = arrayOf(
    Document.COLUMN_DOCUMENT_ID, Document.COLUMN_DISPLAY_NAME, Document.COLUMN_MIME_TYPE,
    Document.COLUMN_SIZE, Document.COLUMN_LAST_MODIFIED
  )
  val cursor = resolver.query(children, columns, null, null, null)
    ?: throw IOException("The storage provider could not open this folder.")

  cursor.use {
    val idColumn = it.getColumnIndexOrThrow(Document.COLUMN_DOCUMENT_ID)
    val nameColumn = it.getColumnIndex(Document.COLUMN_DISPLAY_NAME)
    val mimeColumn = it.getColumnIndex(Document.COLUMN_MIME_TYPE)
    val sizeColumn = it.getColumnIndex(Document.COLUMN_SIZE)
    val modifiedColumn = it.getColumnIndex(Document.COLUMN_LAST_MODIFIED)
    return buildList {
      while (it.moveToNext()) {
        val id = it.getString(idColumn) ?: continue
        val mime = if (mimeColumn >= 0) it.getString(mimeColumn) else null
        val name = if (nameColumn >= 0) it.getString(nameColumn) else null
        val isFolder = mime == Document.MIME_TYPE_DIR
        add(buildMap {
          put("uri", DocumentsContract.buildDocumentUriUsingTree(uri, id).toString())
          put("name", name ?: id.substringAfterLast('/'))
          put("folder", isFolder)
          if (!isFolder && mime != null) put("mime", mime)
          if (!isFolder && sizeColumn >= 0 && !it.isNull(sizeColumn)) put("size", it.getLong(sizeColumn))
          if (modifiedColumn >= 0 && !it.isNull(modifiedColumn)) put("modified", it.getLong(modifiedColumn))
        })
      }
    }
  }
}
