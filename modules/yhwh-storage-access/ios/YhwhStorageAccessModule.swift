#if os(iOS)
import AVFoundation
import ExpoModulesCore
import UIKit
import UniformTypeIdentifiers

private let folderQueue = DispatchQueue(label: "org.rootenterprise.yhwhmobile.folders", qos: .userInitiated, attributes: .concurrent)

public final class YhwhStorageAccessModule: Module {
  private var folderPicker: FolderPicker?
  private var openInMenu: OpenInMenu?
  private var openScopes: [String: URL] = [:]

  public func definition() -> ModuleDefinition {
    Name("YhwhStorageAccess")

    AsyncFunction("listFolder") { (folder: URL) throws -> [[String: Any]]? in
      guard folder.isFileURL else { return nil }
      let keys: Set<URLResourceKey> = [.isDirectoryKey, .fileSizeKey, .contentModificationDateKey]
      let children = try FileManager.default.contentsOfDirectory(at: folder, includingPropertiesForKeys: Array(keys))
      return children.map { child in
        let attributes = try? child.resourceValues(forKeys: keys)
        let isFolder = attributes?.isDirectory ?? child.hasDirectoryPath
        var entry: [String: Any] = ["uri": child.absoluteString, "name": child.lastPathComponent, "folder": isFolder]
        if !isFolder {
          entry["size"] = attributes?.fileSize
          entry["mime"] = UTType(filenameExtension: child.pathExtension)?.preferredMIMEType
        }
        entry["modified"] = attributes?.contentModificationDate.map { $0.timeIntervalSince1970 * 1000 }
        return entry
      }
    }.runOnQueue(folderQueue)

    AsyncFunction("videoThumbnail") { (file: URL) async -> String? in
      guard file.isFileURL else { return nil }
      let generator = AVAssetImageGenerator(asset: AVURLAsset(url: file))
      generator.appliesPreferredTrackTransform = true
      generator.maximumSize = CGSize(width: 192, height: 192)
      guard let result = try? await generator.image(at: .zero),
            let jpeg = UIImage(cgImage: result.image).jpegData(compressionQuality: 0.78) else { return nil }
      return "data:image/jpeg;base64," + jpeg.base64EncodedString()
    }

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

    AsyncFunction("openIn") { (fileUri: URL, mimeType: String) -> Bool in
      MainActor.assumeIsolated {
        guard fileUri.isFileURL, FileManager.default.isReadableFile(atPath: fileUri.path),
              let presenter = self.appContext?.utilities?.currentViewController(),
              let view = presenter.viewIfLoaded, view.window != nil,
              !presenter.isBeingDismissed else {
          return false
        }

        let menu = OpenInMenu(url: fileUri, mimeType: mimeType) { [weak self] in
          self?.openInMenu = nil
        }
        self.openInMenu = menu
        let presented = menu.present(in: view)
        if !presented {
          self.openInMenu = nil
        }
        return presented
      }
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

@MainActor
private final class OpenInMenu: NSObject, UIDocumentInteractionControllerDelegate {
  private let controller: UIDocumentInteractionController
  private let onDismiss: () -> Void

  init(url: URL, mimeType: String, onDismiss: @escaping () -> Void) {
    controller = UIDocumentInteractionController(url: url)
    self.onDismiss = onDismiss
    super.init()
    controller.delegate = self
    if let type = UTType(mimeType: mimeType), type != .data {
      controller.uti = type.identifier
    }
  }

  func present(in view: UIView) -> Bool {
    let anchor = CGRect(x: view.bounds.midX, y: view.bounds.midY, width: 1, height: 1)
    return controller.presentOpenInMenu(from: anchor, in: view, animated: true)
  }

  func documentInteractionControllerDidDismissOpenInMenu(_ controller: UIDocumentInteractionController) {
    onDismiss()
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
