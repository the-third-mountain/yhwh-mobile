#if os(iOS)
import ExpoModulesCore
import UIKit

public final class YhwhDirectoryShortcutsModule: Module {
  @MainActor fileprivate static weak var active: YhwhDirectoryShortcutsModule?
  @MainActor fileprivate var enabledCommands = Set<String>()

  public func definition() -> ModuleDefinition {
    Name("YhwhDirectoryShortcuts")
    Events("onCommand")

    Function("setEnabledCommands") { (commands: [String]) in
      DispatchQueue.main.async { [weak self] in
        guard let self else { return }
        self.enabledCommands = Set(commands)
        Self.active = self
        DirectoryShortcutViewController.active?.updateShortcutCommands()
      }
    }
  }
}

public final class YhwhDirectoryShortcutDelegate: ExpoReactDelegateHandler {
  public override func createRootViewController() -> UIViewController? {
    MainActor.assumeIsolated { DirectoryShortcutViewController() }
  }
}

private final class DirectoryShortcutViewController: ExpoRootViewController {
  static weak var active: DirectoryShortcutViewController?
  override var canBecomeFirstResponder: Bool { true }

  override func viewDidAppear(_ animated: Bool) {
    super.viewDidAppear(animated)
    Self.active = self
    updateShortcutCommands()
  }

  func updateShortcutCommands() {
    setNeedsUpdateOfKeyCommands()
    if let module = YhwhDirectoryShortcutsModule.active, !module.enabledCommands.isEmpty,
       view.window?.isKeyWindow == true, presentedViewController == nil, !hasFocusedInput(view) {
      becomeFirstResponder()
    }
  }

  override var keyCommands: [UIKeyCommand]? {
    guard let module = YhwhDirectoryShortcutsModule.active, !hasFocusedInput(view) else {
      return super.keyCommands
    }
    let definitions: [(input: String, flags: UIKeyModifierFlags, command: String, title: String)] = [
      (UIKeyCommand.inputDelete, [], "back", "Back"),
      (UIKeyCommand.inputLeftArrow, .alternate, "back", "Back"),
      (UIKeyCommand.inputRightArrow, .alternate, "forward", "Forward"),
      (UIKeyCommand.inputUpArrow, .alternate, "parent", "Parent Directory"),
      (UIKeyCommand.inputDownArrow, .alternate, "open", "Open Folder"),
      (UIKeyCommand.inputHome, .alternate, "home", "Home Directory"),
      ("l", .control, "location", "Open Location")
    ]
    return (super.keyCommands ?? []) + definitions.compactMap { input, flags, command, title in
      guard module.enabledCommands.contains(command) else { return nil }
      let key = UIKeyCommand(title: title, action: #selector(runShortcut(_:)),
                            input: input, modifierFlags: flags, propertyList: command)
      key.wantsPriorityOverSystemBehavior = true
      return key
    }
  }

  @objc private func runShortcut(_ key: UIKeyCommand) {
    guard !hasFocusedInput(view), let command = key.propertyList as? String,
          let module = YhwhDirectoryShortcutsModule.active, module.enabledCommands.contains(command) else { return }
    var payload = ["command": command]
    if command == "open" {
      payload["focusedEntryId"] = focusedEntryId()
    }
    module.sendEvent("onCommand", payload)
  }

  private func focusedEntryId() -> String? {
    let prefix = "directory-entry:"
    var candidate = UIFocusSystem(for: view)?.focusedItem as? UIView
    while let focusedView = candidate {
      if let identifier = focusedView.accessibilityIdentifier, identifier.hasPrefix(prefix) {
        return String(identifier.dropFirst(prefix.count))
      }
      candidate = focusedView.superview
    }
    return nil
  }

  private func hasFocusedInput(_ view: UIView) -> Bool {
    (view.isFirstResponder && view is UIKeyInput) || view.subviews.contains(where: hasFocusedInput)
  }
}
#endif
