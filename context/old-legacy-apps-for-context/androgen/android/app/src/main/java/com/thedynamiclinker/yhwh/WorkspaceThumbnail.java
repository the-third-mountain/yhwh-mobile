package com.thedynamiclinker.yhwh;

import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.ImageDecoder;
import android.graphics.Matrix;
import android.media.ExifInterface;
import android.media.MediaMetadataRetriever;
import android.os.Build;
import android.util.Base64;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.IOException;

final class WorkspaceThumbnail {
    private static final int MAX_SIDE = 256;
    private static final long LEGACY_VIDEO_PIXELS = 4_194_304;

    private WorkspaceThumbnail() {}

    static String read(File file, boolean video) throws IOException {
        Bitmap decoded = video ? videoFrame(file) : image(file);
        if (decoded == null) return null;
        try {
            ByteArrayOutputStream output = new ByteArrayOutputStream();
            Bitmap.CompressFormat format = Build.VERSION.SDK_INT >= 30
                ? Bitmap.CompressFormat.WEBP_LOSSY : Bitmap.CompressFormat.WEBP;
            if (!decoded.compress(format, 80, output)) return null;
            return "data:image/webp;base64," + Base64.encodeToString(output.toByteArray(), Base64.NO_WRAP);
        } finally {
            decoded.recycle();
        }
    }

    private static Bitmap image(File file) throws IOException {
        if (Build.VERSION.SDK_INT >= 28) {
            return ImageDecoder.decodeBitmap(ImageDecoder.createSource(file), (decoder, info, source) -> {
                int width = info.getSize().getWidth(), height = info.getSize().getHeight();
                float scale = scale(width, height);
                decoder.setTargetSize(dimension(width, scale), dimension(height, scale));
                decoder.setAllocator(ImageDecoder.ALLOCATOR_SOFTWARE);
            });
        }

        BitmapFactory.Options options = new BitmapFactory.Options();
        options.inJustDecodeBounds = true;
        BitmapFactory.decodeFile(file.getPath(), options);
        int longest = Math.max(options.outWidth, options.outHeight);
        if (longest <= 0) return null;
        boolean jpeg = "image/jpeg".equals(options.outMimeType);
        options.inJustDecodeBounds = false;
        options.inSampleSize = 1;
        while (longest / options.inSampleSize > MAX_SIDE * 2) options.inSampleSize *= 2;
        Bitmap decoded = fit(BitmapFactory.decodeFile(file.getPath(), options));
        return jpeg && decoded != null ? upright(file, decoded) : decoded;
    }

    private static Bitmap upright(File file, Bitmap bitmap) {
        int orientation;
        try {
            orientation = new ExifInterface(file.getPath()).getAttributeInt(
                ExifInterface.TAG_ORIENTATION, ExifInterface.ORIENTATION_NORMAL);
        } catch (IOException unavailable) {
            return bitmap;
        }
        Matrix transform = new Matrix();
        switch (orientation) {
            case ExifInterface.ORIENTATION_FLIP_HORIZONTAL -> transform.setScale(-1, 1);
            case ExifInterface.ORIENTATION_ROTATE_180 -> transform.setRotate(180);
            case ExifInterface.ORIENTATION_FLIP_VERTICAL -> transform.setScale(1, -1);
            case ExifInterface.ORIENTATION_TRANSPOSE -> {
                transform.setRotate(90);
                transform.postScale(-1, 1);
            }
            case ExifInterface.ORIENTATION_ROTATE_90 -> transform.setRotate(90);
            case ExifInterface.ORIENTATION_TRANSVERSE -> {
                transform.setRotate(-90);
                transform.postScale(-1, 1);
            }
            case ExifInterface.ORIENTATION_ROTATE_270 -> transform.setRotate(-90);
            default -> { return bitmap; }
        }
        Bitmap upright = Bitmap.createBitmap(bitmap, 0, 0, bitmap.getWidth(), bitmap.getHeight(), transform, true);
        if (upright != bitmap) bitmap.recycle();
        return upright;
    }

    private static Bitmap videoFrame(File file) throws IOException {
        MediaMetadataRetriever retriever = new MediaMetadataRetriever();
        try (FileInputStream stream = new FileInputStream(file)) {
            retriever.setDataSource(stream.getFD());
            if (Build.VERSION.SDK_INT >= 27) {
                return retriever.getScaledFrameAtTime(-1, MediaMetadataRetriever.OPTION_CLOSEST_SYNC,
                    MAX_SIDE, MAX_SIDE);
            }
            // Android 7 can only extract full frames. Use the stock icon for high-resolution video.
            long width = mediaDimension(retriever, MediaMetadataRetriever.METADATA_KEY_VIDEO_WIDTH);
            long height = mediaDimension(retriever, MediaMetadataRetriever.METADATA_KEY_VIDEO_HEIGHT);
            if (width <= 0 || height <= 0 || width * height > LEGACY_VIDEO_PIXELS) return null;
            return fit(retriever.getFrameAtTime());
        } finally {
            retriever.release();
        }
    }

    private static int mediaDimension(MediaMetadataRetriever retriever, int key) {
        String value = retriever.extractMetadata(key);
        return value == null ? 0 : Integer.parseInt(value);
    }

    private static Bitmap fit(Bitmap bitmap) {
        if (bitmap == null) return null;
        int width = bitmap.getWidth(), height = bitmap.getHeight();
        float scale = scale(width, height);
        if (scale == 1) return bitmap;
        Bitmap smaller = Bitmap.createScaledBitmap(bitmap, dimension(width, scale), dimension(height, scale), true);
        if (smaller != bitmap) bitmap.recycle();
        return smaller;
    }

    private static float scale(int width, int height) {
        return Math.min(1, (float) MAX_SIDE / Math.max(width, height));
    }

    private static int dimension(int value, float scale) {
        return Math.max(1, Math.round(value * scale));
    }
}
