package app.sahra.watchtogether;

import android.Manifest;
import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.PixelFormat;
import android.hardware.display.DisplayManager;
import android.hardware.display.VirtualDisplay;
import android.media.AudioAttributes;
import android.media.AudioFormat;
import android.media.AudioPlaybackCaptureConfiguration;
import android.media.AudioRecord;
import android.media.Image;
import android.media.ImageReader;
import android.media.projection.MediaProjection;
import android.media.projection.MediaProjectionManager;
import android.os.Build;
import android.os.Handler;
import android.os.HandlerThread;
import android.util.Base64;
import android.util.DisplayMetrics;

import androidx.activity.result.ActivityResult;
import androidx.core.content.ContextCompat;

import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

import java.io.ByteArrayOutputStream;
import java.nio.ByteBuffer;

/**
 * Screen sharing from a phone or tablet. Android's screen capture (MediaProjection) draws into an
 * image reader; each frame goes to Sahra's page as a JPEG, where it is painted on a canvas whose
 * stream is sent to the room, like a shared screen from the desktop app. On Android 10 and newer the
 * sound of apps that allow it is captured too and sent along.
 */
@CapacitorPlugin(name = "SahraScreen", permissions = { @Permission(alias = "audio", strings = { Manifest.permission.RECORD_AUDIO }) })
public class SahraScreen extends Plugin {
    static MediaProjection projection;
    private VirtualDisplay display;
    private ImageReader reader;
    private HandlerThread thread;
    private AudioRecord audio;
    private volatile boolean running = false;
    private int width, height, fps, quality;
    private boolean wantAudio;
    private long lastFrame = 0;

    @PluginMethod
    public void start(PluginCall call) {
        if (running) stopAll();
        wantAudio = Boolean.TRUE.equals(call.getBoolean("audio", true)) && Build.VERSION.SDK_INT >= 29;
        if (wantAudio && getPermissionState("audio") != PermissionState.GRANTED) {
            requestPermissionForAlias("audio", call, "afterAudioPermission");
            return;
        }
        askToCapture(call);
    }

    @PermissionCallback
    private void afterAudioPermission(PluginCall call) {
        if (getPermissionState("audio") != PermissionState.GRANTED) wantAudio = false; // share the picture without sound
        askToCapture(call);
    }

    private void askToCapture(PluginCall call) {
        MediaProjectionManager m = (MediaProjectionManager) getContext().getSystemService(Context.MEDIA_PROJECTION_SERVICE);
        startActivityForResult(call, m.createScreenCaptureIntent(), "onCaptureResult");
    }

    @ActivityCallback
    private void onCaptureResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null) { call.reject("Screen sharing was cancelled."); return; }
        // Android 10+ requires a foreground service (with its notification) while the screen is captured.
        Intent svc = new Intent(getContext(), ScreenCaptureService.class);
        ContextCompat.startForegroundService(getContext(), svc);
        int code = result.getResultCode();
        Intent data = result.getData();
        new Handler(getContext().getMainLooper()).postDelayed(() -> {
            try {
                MediaProjectionManager m = (MediaProjectionManager) getContext().getSystemService(Context.MEDIA_PROJECTION_SERVICE);
                projection = m.getMediaProjection(code, data);
                begin(call);
            } catch (Exception e) {
                stopAll();
                call.reject("Could not start screen sharing: " + e.getMessage());
            }
        }, 300);
    }

    private void begin(PluginCall call) {
        DisplayMetrics dm = getContext().getResources().getDisplayMetrics();
        int max = call.getInt("maxSize", 1280);
        float scale = Math.min(1f, (float) max / Math.max(dm.widthPixels, dm.heightPixels));
        width = Math.round(dm.widthPixels * scale) & ~1;
        height = Math.round(dm.heightPixels * scale) & ~1;
        fps = call.getInt("fps", 12);
        quality = call.getInt("quality", 65);
        thread = new HandlerThread("sahra-screen");
        thread.start();
        Handler h = new Handler(thread.getLooper());
        projection.registerCallback(new MediaProjection.Callback() {
            @Override public void onStop() { if (running) { stopAll(); notifyListeners("stopped", new JSObject()); } }
        }, h);
        reader = ImageReader.newInstance(width, height, PixelFormat.RGBA_8888, 2);
        reader.setOnImageAvailableListener(this::onImage, h);
        display = projection.createVirtualDisplay("Sahra", width, height, dm.densityDpi, DisplayManager.VIRTUAL_DISPLAY_FLAG_AUTO_MIRROR, reader.getSurface(), null, h);
        running = true;
        if (wantAudio) startAudio();
        JSObject r = new JSObject();
        r.put("width", width);
        r.put("height", height);
        r.put("audio", audio != null);
        r.put("sampleRate", 48000);
        call.resolve(r);
    }

    private void onImage(ImageReader r) {
        Image img = null;
        try {
            img = r.acquireLatestImage();
            if (img == null || !running) return;
            long now = System.currentTimeMillis();
            if (now - lastFrame < 1000 / Math.max(1, fps)) return;
            lastFrame = now;
            Image.Plane p = img.getPlanes()[0];
            ByteBuffer buf = p.getBuffer();
            int pixelStride = p.getPixelStride(), rowStride = p.getRowStride();
            int padded = rowStride / pixelStride;
            Bitmap bmp = Bitmap.createBitmap(padded, height, Bitmap.Config.ARGB_8888);
            bmp.copyPixelsFromBuffer(buf);
            Bitmap frame = padded == width ? bmp : Bitmap.createBitmap(bmp, 0, 0, width, height);
            ByteArrayOutputStream out = new ByteArrayOutputStream(64 * 1024);
            frame.compress(Bitmap.CompressFormat.JPEG, quality, out);
            if (frame != bmp) frame.recycle();
            bmp.recycle();
            JSObject e = new JSObject();
            e.put("data", Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP));
            notifyListeners("frame", e);
        } catch (Exception ignored) {
        } finally {
            if (img != null) img.close();
        }
    }

    @android.annotation.SuppressLint("MissingPermission")
    private void startAudio() {
        if (Build.VERSION.SDK_INT < 29) return;
        try {
            AudioPlaybackCaptureConfiguration cfg = new AudioPlaybackCaptureConfiguration.Builder(projection)
                .addMatchingUsage(AudioAttributes.USAGE_MEDIA).addMatchingUsage(AudioAttributes.USAGE_GAME).addMatchingUsage(AudioAttributes.USAGE_UNKNOWN).build();
            AudioFormat fmt = new AudioFormat.Builder().setEncoding(AudioFormat.ENCODING_PCM_16BIT).setSampleRate(48000).setChannelMask(AudioFormat.CHANNEL_IN_STEREO).build();
            int min = AudioRecord.getMinBufferSize(48000, AudioFormat.CHANNEL_IN_STEREO, AudioFormat.ENCODING_PCM_16BIT);
            audio = new AudioRecord.Builder().setAudioFormat(fmt).setBufferSizeInBytes(Math.max(min, 48000 * 4 / 5)).setAudioPlaybackCaptureConfig(cfg).build();
            audio.startRecording();
            new Thread(() -> {
                byte[] chunk = new byte[48000 * 4 / 25]; // 40 ms of 16-bit stereo
                while (running && audio != null) {
                    int n = audio.read(chunk, 0, chunk.length);
                    if (n <= 0) continue;
                    JSObject e = new JSObject();
                    e.put("pcm", Base64.encodeToString(chunk, 0, n, Base64.NO_WRAP));
                    notifyListeners("audio", e);
                }
            }, "sahra-screen-audio").start();
        } catch (Exception e) {
            audio = null; // the picture is shared without sound
        }
    }

    @PluginMethod
    public void stop(PluginCall call) {
        stopAll();
        call.resolve();
    }

    private void stopAll() {
        running = false;
        try { if (audio != null) { audio.stop(); audio.release(); } } catch (Exception ignored) {}
        audio = null;
        try { if (display != null) display.release(); } catch (Exception ignored) {}
        display = null;
        try { if (reader != null) reader.close(); } catch (Exception ignored) {}
        reader = null;
        try { if (projection != null) projection.stop(); } catch (Exception ignored) {}
        projection = null;
        if (thread != null) thread.quitSafely();
        thread = null;
        getContext().stopService(new Intent(getContext(), ScreenCaptureService.class));
    }

    @Override
    protected void handleOnDestroy() { stopAll(); }
}
