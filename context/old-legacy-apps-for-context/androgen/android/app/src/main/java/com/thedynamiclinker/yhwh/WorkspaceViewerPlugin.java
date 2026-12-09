package com.thedynamiclinker.yhwh;

import android.Manifest;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.Settings;
import androidx.activity.result.ActivityResult;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.io.File;
import java.io.IOException;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.RejectedExecutionException;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;

@CapacitorPlugin(name = "WorkspaceViewer", permissions = {
    @Permission(alias = "legacyStorage", strings = {
        Manifest.permission.READ_EXTERNAL_STORAGE, Manifest.permission.WRITE_EXTERNAL_STORAGE
    })
})
public class WorkspaceViewerPlugin extends Plugin {
    private final ThreadPoolExecutor thumbnails = new ThreadPoolExecutor(
        2, 2, 0, TimeUnit.MILLISECONDS, new ArrayBlockingQueue<>(16));

    @Override
    protected void handleOnDestroy() {
        thumbnails.shutdownNow();
        super.handleOnDestroy();
    }

    private boolean hasSharedAccess() {
        return Build.VERSION.SDK_INT >= Build.VERSION_CODES.R
            ? Environment.isExternalStorageManager()
            : getPermissionState("legacyStorage") == PermissionState.GRANTED;
    }

    @PluginMethod
    public void sharedStorage(PluginCall call) {
        File root = Environment.getExternalStorageDirectory();
        boolean available = Environment.MEDIA_MOUNTED.equals(Environment.getExternalStorageState());
        JSObject result = new JSObject().put("available", available);
        if (available && hasSharedAccess() && root.canRead() && root.canWrite()) {
            result.put("uri", Uri.fromFile(root).toString());
        }
        call.resolve(result);
    }

    @PluginMethod
    public void requestSharedStorage(PluginCall call) {
        if (hasSharedAccess()) {
            sharedStorage(call);
        } else if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R) {
            requestPermissionForAlias("legacyStorage", call, "legacyStorageResult");
        } else {
            Uri app = Uri.fromParts("package", getContext().getPackageName(), null);
            try {
                startActivityForResult(call, new Intent(Settings.ACTION_MANAGE_APP_ALL_FILES_ACCESS_PERMISSION, app),
                    "sharedStorageResult");
            } catch (ActivityNotFoundException error) {
                try {
                    startActivityForResult(call, new Intent(Settings.ACTION_MANAGE_ALL_FILES_ACCESS_PERMISSION),
                        "sharedStorageResult");
                } catch (ActivityNotFoundException unavailable) {
                    call.reject("Android’s All files access settings are unavailable on this device.", unavailable);
                }
            }
        }
    }

    @ActivityCallback
    private void sharedStorageResult(PluginCall call, ActivityResult result) {
        if (call != null) sharedStorage(call);
    }

    @PermissionCallback
    private void legacyStorageResult(PluginCall call) {
        if (call != null) sharedStorage(call);
    }

    @PluginMethod
    public void open(PluginCall call) {
        try {
            File file = workspaceFile(Uri.parse(call.getString("uri", "")));
            if (file == null) {
                call.reject("Choose a saved workspace file.");
                return;
            }
            Uri content = FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", file);
            Intent intent = new Intent(Intent.ACTION_VIEW)
                .setDataAndType(content, getContext().getContentResolver().getType(content))
                .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            getActivity().startActivity(intent);
            call.resolve(new JSObject().put("opened", true));
        } catch (ActivityNotFoundException error) {
            call.resolve(new JSObject().put("opened", false));
        } catch (IOException | IllegalArgumentException | SecurityException error) {
            call.reject("Android could not open this workspace file.", error);
        }
    }

    @PluginMethod
    public void thumbnail(PluginCall call) {
        String kind = call.getString("kind", "");
        boolean video = "video".equals(kind);
        if (!video && !"image".equals(kind)) {
            call.resolve();
            return;
        }
        Uri uri = Uri.parse(call.getString("uri", ""));
        try {
            thumbnails.execute(() -> {
                String url = null;
                try {
                    File file = workspaceFile(uri);
                    if (file != null) url = WorkspaceThumbnail.read(file, video);
                } catch (IOException | RuntimeException unavailable) {
                    // The shared files view uses its stock icon if a preview cannot be decoded.
                }
                String preview = url;
                getBridge().executeOnMainThread(() -> {
                    if (thumbnails.isShutdown()) return;
                    if (preview == null) call.resolve();
                    else call.resolve(new JSObject().put("url", preview));
                });
            });
        } catch (RejectedExecutionException busy) {
            call.resolve();
        }
    }

    private File workspaceFile(Uri uri) throws IOException {
        if (!"file".equals(uri.getScheme()) || uri.getPath() == null) return null;
        File file = new File(uri.getPath()).getCanonicalFile();
        File legacyRoot = new File(getContext().getFilesDir(), "YHWH");
        boolean shared = hasSharedAccess() && inside(file, Environment.getExternalStorageDirectory());
        return file.isFile() && (shared || inside(file, legacyRoot)
            || inside(file, getContext().getExternalFilesDir(null))) ? file : null;
    }

    private boolean inside(File file, File directory) throws IOException {
        return directory != null && file.getPath().startsWith(directory.getCanonicalPath() + File.separator);
    }
}
