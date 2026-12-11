package org.rootenterprise.yhwhmobile.storage

import android.net.Uri
import java.io.ByteArrayOutputStream
import java.io.IOException
import java.io.InputStream
import java.io.OutputStream
import java.util.concurrent.Executors
import java.util.concurrent.FutureTask
import java.util.concurrent.TimeUnit

internal const val rootScheme = "yhwh-root"

internal class RootFilesystem {
  private enum class Su { COMMAND, AOSP }

  @Volatile private var mode: Su? = null

  fun request(): String {
    mode = null
    val command = try {
      verify(Su.COMMAND)
      Su.COMMAND
    } catch (error: IOException) {
      // The AOSP su accepts a username followed by argv, with no -c flag.
      if (!error.message.orEmpty().contains("invalid uid/gid '-c'")) throw error
      verify(Su.AOSP)
      Su.AOSP
    }
    mode = command
    return rootUri("/").toString()
  }

  fun release() {
    mode = null
  }

  fun list(uri: Uri): List<Map<String, Any>> {
    val path = absolutePath(uri, rootScheme)
    val listing = """
      cd -P -- "$1" || exit
      /system/bin/toybox ls -a -- . >/dev/null || exit
      $describePath
      for child in ./* ./.[!.]* ./..?*; do
        case "${'$'}child" in
          './*'|'./.[!.]*'|'./..?*') [ -e "${'$'}child" ] || [ -L "${'$'}child" ] || continue ;;
        esac
        printf '%s\0' "${'$'}{child#./}"
        describe "${'$'}child" 2>/dev/null || printf '0\0\0'
      done
    """.trimIndent()
    return run(listing, path, timeout = 60) { process ->
      val input = process.inputStream.buffered()
      buildList {
        while (true) {
          val name = nextField(input) ?: break
          val child = childPath(path, name)
          add(parseMetadata(child, input))
        }
      }
    }
  }

  fun stat(uri: Uri): Map<String, Any> {
    val path = absolutePath(uri, rootScheme)
    return stat(path)
  }

  fun canonical(uri: Uri): String =
    run("""
      /system/bin/toybox readlink -e -- "$1" ||
        { printf 'Cannot resolve %s.\n' "$1" >&2; exit 1; }
    """.trimIndent(), absolutePath(uri, rootScheme)) {
      it.inputStream.bufferedReader().readText().removeSuffix("\n")
    }

  fun readLink(uri: Uri): String =
    run("""exec /system/bin/toybox readlink -n -- "$1"""", absolutePath(uri, rootScheme)) {
      it.inputStream.bufferedReader().readText()
    }

  fun createLink(parent: Uri, name: String, target: String): Map<String, Any> {
    val path = childPath(absolutePath(parent, rootScheme), name)
    run("""exec /system/bin/toybox ln -sT -- "$1" "$2"""", target, path)
    return stat(path)
  }

  fun create(parent: Uri, name: String, directory: Boolean): Map<String, Any> {
    val path = childPath(absolutePath(parent, rootScheme), name)
    val create = if (directory) {
      """exec /system/bin/toybox mkdir -- "$1""""
    } else {
      """
        if [ -e "$1" ] || [ -L "$1" ]; then printf '%s already exists.\n' "$1" >&2; exit 1; fi
        set -C
        : > "$1"
      """.trimIndent()
    }
    run(create, path)
    return stat(path)
  }

  fun delete(uri: Uri) {
    run("""exec /system/bin/toybox rm -r -- "$1"""", mutablePath(uri, rootScheme), timeout = transferTimeout)
  }

  fun move(source: Uri, parent: Uri, name: String): Map<String, Any> {
    val from = mutablePath(source, rootScheme)
    val to = childPath(absolutePath(parent, rootScheme), name)
    run("""
      if [ -e "$2" ] || [ -L "$2" ]; then printf '%s already exists.\n' "$2" >&2; exit 1; fi
      /system/bin/toybox mv -nT -- "$1" "$2" || exit
      if [ -e "$1" ] || [ -L "$1" ]; then printf '%s was not moved.\n' "$1" >&2; exit 1; fi
    """.trimIndent(), from, to, timeout = transferTimeout)
    return stat(to)
  }

  fun readText(uri: Uri, maxBytes: Int): String {
    require(maxBytes in 1..maxEditorBytes) { "Invalid editor size limit." }
    val bytes = run("""
      $requireRegular
      regular "$1" || exit
      exec /system/bin/toybox head -c "$2" -- "$1"
    """.trimIndent(), absolutePath(uri, rootScheme), (maxBytes + 1).toString()) {
      it.inputStream.readBytes()
    }
    if (bytes.size > maxBytes) throw IOException("This file exceeds the 2 MB editor limit.")
    return bytes.toString(Charsets.UTF_8)
  }

  fun writeText(uri: Uri, text: String) {
    val bytes = text.toByteArray(Charsets.UTF_8)
    if (bytes.size > maxEditorBytes) throw IOException("This file exceeds the 2 MB editor limit.")
    write(uri) { it.write(bytes) }
  }

  fun read(uri: Uri, copy: (InputStream) -> Unit) {
    run("""
      $requireRegular
      regular "$1" || exit
      exec /system/bin/toybox cat -- "$1"
    """.trimIndent(), absolutePath(uri, rootScheme), timeout = transferTimeout) {
      copy(it.inputStream)
    }
  }

  fun write(uri: Uri, copy: (OutputStream) -> Unit) {
    run("""
      $requireRegular
      regular "$1" || exit
      exec /system/bin/toybox cat > "$1"
    """.trimIndent(), mutablePath(uri, rootScheme), timeout = transferTimeout, input = copy) {
      it.inputStream.copyTo(discard)
    }
  }

  fun copy(source: Uri, target: Uri) {
    run("""
      $requireRegular
      regular "$1" && regular "$2" || exit
      if [ "$1" -ef "$2" ]; then printf 'Source and destination are the same file.\n' >&2; exit 1; fi
      exec /system/bin/toybox cat -- "$1" > "$2"
    """.trimIndent(), absolutePath(source, rootScheme), mutablePath(target, rootScheme), timeout = transferTimeout)
  }

  private fun stat(path: String): Map<String, Any> =
    run("$describePath\n describe \"\$1\"", path) { process ->
      parseMetadata(path, process.inputStream.buffered())
    }

  private fun verify(commandMode: Su) {
    val uid = execute(commandMode, "/system/bin/toybox id -u", emptyArray(), 15, null) {
      it.inputStream.bufferedReader().readText().trim()
    }
    if (uid != "0") throw IOException("The device's root manager did not grant UID 0.")
  }

  private fun run(script: String, vararg args: String, timeout: Long = 15) {
    run(script, *args, timeout = timeout) { it.inputStream.copyTo(discard) }
  }

  private fun <T> run(
    script: String,
    vararg args: String,
    timeout: Long = 15,
    input: ((OutputStream) -> Unit)? = null,
    output: (Process) -> T
  ): T {
    val granted = mode ?: throw IOException("Open Root access in cd first.")
    val verifyUid = """
      if [ "${'$'}(/system/bin/toybox id -u)" != 0 ]; then
        printf 'The device root manager did not grant UID 0.\n' >&2
        exit 1
      fi
    """.trimIndent()
    return execute(granted, "$verifyUid\n$script", args, timeout, input, output)
  }

  private fun <T> execute(
    mode: Su,
    script: String,
    args: Array<out String>,
    timeout: Long,
    input: ((OutputStream) -> Unit)?,
    output: (Process) -> T
  ): T {
    val command = listOf("/system/bin/toybox", "timeout", "-k", "3", timeout.toString(),
      "/system/bin/sh", "-c", script, "yhwh-files", *args)
    val invocation = when (mode) {
      Su.COMMAND -> listOf("su", "-c", "exec " + command.joinToString(" ", transform = ::shellQuote))
      Su.AOSP -> listOf("su", "0") + command
    }
    val process = try {
      ProcessBuilder(invocation).start()
    } catch (error: IOException) {
      throw IOException("Cannot start the device's su command: ${error.message}", error)
    }
    // su may be waiting on a root manager before the shell timeout can start.
    val watchdog = watchdogs.schedule({ process.destroy() }, timeout + 60, TimeUnit.SECONDS)
    val errors = FutureTask { process.errorStream.use(::readError) }
    Thread(errors, "yhwh-root-stderr").apply { isDaemon = true }.start()
    val writer = input?.let {
      FutureTask { process.outputStream.use(it) }.also { task ->
        Thread(task, "yhwh-root-stdin").apply { isDaemon = true }.start()
      }
    }
    try {
      if (writer == null) process.outputStream.close()
      val result = runCatching { process.inputStream.use { output(process) } }
      val status = process.waitFor()
      val error = errors.get()
      if (status != 0) {
        throw IOException(error.ifBlank { "The root command ended with status $status." })
      }
      writer?.get()
      return result.getOrThrow()
    } finally {
      watchdog.cancel(false)
      process.destroy()
    }
  }

  companion object {
    private const val maxEditorBytes = 2 * 1024 * 1024
    private const val transferTimeout = 300L
    private val watchdogs = Executors.newSingleThreadScheduledExecutor { task ->
      Thread(task, "yhwh-root-watchdog").apply { isDaemon = true }
    }
    private val discard = object : OutputStream() {
      override fun write(value: Int) = Unit
      override fun write(bytes: ByteArray, offset: Int, length: Int) = Unit
    }
    private val describePath = """
      describe() {
        metadata=${'$'}(/system/bin/toybox stat -c '%f %s %Y' -- "$1") || return
        link=0
        if [ -L "$1" ]; then
          link=1
          if resolved=${'$'}(/system/bin/toybox readlink -en -- "$1" 2>/dev/null && printf .); then
            followed=${'$'}(/system/bin/toybox stat -c '%f %s %Y' -- "${'$'}{resolved%.}" 2>/dev/null) && metadata="${'$'}followed"
          fi
        fi
        printf '%s\0%s\0' "${'$'}link" "${'$'}metadata"
      }
    """.trimIndent()
    private val requireRegular = """
      regular() {
        if [ -f "$1" ]; then return 0; fi
        printf '%s is not an accessible regular file.\n' "$1" >&2
        return 1
      }
    """.trimIndent()

    private fun shellQuote(argument: String): String = "'" + argument.replace("'", "'\\''") + "'"

    private fun rootUri(path: String): Uri = Uri.Builder().scheme(rootScheme).authority("").path(path).build()

    private fun nextField(input: InputStream): String? {
      val bytes = ByteArrayOutputStream()
      while (true) {
        val value = input.read()
        if (value == 0) return bytes.toString(Charsets.UTF_8.name())
        if (value < 0) {
          if (bytes.size() == 0) return null
          throw IOException("Incomplete response from the root command.")
        }
        bytes.write(value)
      }
    }

    private fun parseMetadata(path: String, input: InputStream): Map<String, Any> {
      val link = nextField(input) ?: throw IOException("Could not read $path.")
      val attributes = nextField(input)?.split(' ') ?: throw IOException("Could not read $path.")
      return pathMetadata(rootUri(path), path, attributes.getOrNull(0)?.toIntOrNull(16),
        attributes.getOrNull(1)?.toLongOrNull(), attributes.getOrNull(2)?.toLongOrNull()?.times(1000),
        link == "1")
    }

    private fun readError(input: InputStream): String {
      val captured = ByteArrayOutputStream()
      val buffer = ByteArray(4096)
      while (true) {
        val count = input.read(buffer)
        if (count < 0) break
        val remaining = (16_384 - captured.size()).coerceAtLeast(0)
        captured.write(buffer, 0, minOf(remaining, count))
      }
      return captured.toString(Charsets.UTF_8.name()).trim()
    }
  }
}
