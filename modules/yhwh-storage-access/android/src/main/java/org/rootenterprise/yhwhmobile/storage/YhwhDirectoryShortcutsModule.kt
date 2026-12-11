package org.rootenterprise.yhwhmobile.storage

import android.app.Activity
import android.view.KeyEvent
import android.view.View
import android.widget.EditText
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.lang.ref.WeakReference

class YhwhDirectoryShortcutsModule : Module() {
  @Volatile private var enabledCommands = emptySet<String>()

  override fun definition() = ModuleDefinition {
    Name("YhwhDirectoryShortcuts")
    Events("onCommand")

    Function("setEnabledCommands") { commands: List<String> ->
      enabledCommands = commands.toSet()
      active = WeakReference(this@YhwhDirectoryShortcutsModule)
    }
  }

  companion object {
    @Volatile private var active = WeakReference<YhwhDirectoryShortcutsModule>(null)

    fun dispatch(activity: Activity, event: KeyEvent): Boolean {
      val module = active.get() ?: return false
      if (event.action != KeyEvent.ACTION_DOWN || activity.currentFocus is EditText) return false
      val command = when {
        event.hasModifiers(KeyEvent.META_ALT_ON) -> when (event.keyCode) {
          KeyEvent.KEYCODE_DPAD_LEFT -> "back"
          KeyEvent.KEYCODE_DPAD_RIGHT -> "forward"
          KeyEvent.KEYCODE_DPAD_UP -> "parent"
          KeyEvent.KEYCODE_DPAD_DOWN -> "open"
          KeyEvent.KEYCODE_MOVE_HOME -> "home"
          else -> return false
        }
        event.hasModifiers(KeyEvent.META_CTRL_ON) && event.keyCode == KeyEvent.KEYCODE_L -> "location"
        event.hasNoModifiers() && event.keyCode == KeyEvent.KEYCODE_DEL -> "back"
        else -> return false
      }
      if (command !in module.enabledCommands) return false
      if (event.repeatCount == 0) {
        val payload = mutableMapOf("command" to command)
        if (command == "open") {
          val prefix = "directory-entry:"
          generateSequence(activity.currentFocus) { it.parent as? View }
            .mapNotNull { it.tag as? String }
            .firstOrNull { it.startsWith(prefix) }
            ?.let { payload["focusedEntryId"] = it.removePrefix(prefix) }
        }
        module.sendEvent("onCommand", payload)
      }
      return true
    }
  }
}
