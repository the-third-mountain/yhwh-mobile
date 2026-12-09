#if os(iOS)
import ExpoModulesCore
import UIKit
import UniformTypeIdentifiers

public final class YhwhStorageAccessModule: Module {
  private var folderPicker: FolderPicker?
  private var openScopes: [String: URL] = [:]

  public func definition() -> ModuleDefinition {
    Name("YhwhStorageAccess")

    AsyncFunction("pickFolder") { (promise: Promise) in
      guard folderPicker == nil else {
        promise.reject("ERR_FOLDER_PICKER_IN_PROGRESS", "The Files picker is already open.")
        return
      }
      guard let presenter = appContext?.utilities?.currentViewController(),
            presenter.viewIfLoaded?.window != nil,
            !presenter.isBeingDismissed else {
        promise.reject("ERR_FOLDER_PICKER_UNAVAILABLE", "Could not open the Files picker.")
        return
      }

      let picker = UIDocumentPickerViewController(forOpeningContentTypes: [.folder], asCopy: false)
      picker.modalPresentationStyle = .pageSheet
      let delegate = FolderPicker { [weak self] url in
        guard let self else {
          promise.resolve(nil)
          return
        }
        guard folderPicker != nil else { return }
        folderPicker = nil
        guard let url else {
          promise.resolve(nil)
          return
        }
        guard let grant = open(url) else {
          promise.reject("ERR_FOLDER_ACCESS_UNAVAILABLE", "Could not access the selected folder.")
          return
        }
        promise.resolve(grant)
      }
      folderPicker = delegate
      picker.delegate = delegate
      picker.presentationController?.delegate = delegate
      presenter.present(picker, animated: true)
    }.runOnQueue(.main)

    AsyncFunction("restoreFolder") { (bookmark: String) -> [String: String]? in
      guard let data = Data(base64Encoded: bookmark) else { return nil }
      var stale = false
      guard let url = try? URL(
        resolvingBookmarkData: data,
        options: .withoutUI,
        relativeTo: nil,
        bookmarkDataIsStale: &stale
      ) else {
        return nil
      }
      return open(url, bookmark: stale ? nil : bookmark)
    }.runOnQueue(.main)

    OnDestroy {
      for url in openScopes.values {
        url.stopAccessingSecurityScopedResource()
      }
      openScopes.removeAll()
    }
  }

  private func open(_ url: URL, bookmark: String? = nil) -> [String: String]? {
    let key = url.standardizedFileURL.path
    if openScopes[key] == nil {
      guard url.startAccessingSecurityScopedResource() else { return nil }
      openScopes[key] = url
    }
    var response = ["uri": url.absoluteString]
    if let bookmark {
      response["bookmark"] = bookmark
    } else if let data = try? url.bookmarkData(options: .minimalBookmark, includingResourceValuesForKeys: nil, relativeTo: nil) {
      response["bookmark"] = data.base64EncodedString()
    }
    return response
  }
}

private final class FolderPicker: NSObject, UIDocumentPickerDelegate, UIAdaptivePresentationControllerDelegate {
  private let complete: (URL?) -> Void

  init(complete: @escaping (URL?) -> Void) {
    self.complete = complete
  }

  func documentPicker(_ controller: UIDocumentPickerViewController, didPickDocumentsAt urls: [URL]) {
    complete(urls.first)
  }

  func documentPickerWasCancelled(_ controller: UIDocumentPickerViewController) {
    complete(nil)
  }

  func presentationControllerDidDismiss(_ presentationController: UIPresentationController) {
    complete(nil)
  }
}
#endif
