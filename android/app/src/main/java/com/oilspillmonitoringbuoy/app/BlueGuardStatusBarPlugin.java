package com.oilspillmonitoringbuoy.app;

import android.graphics.Color;
import android.os.Build;
import android.view.View;
import android.view.Window;
import android.view.WindowInsetsController;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/** Match system status-bar foreground to the current BlueGuard header or
 * fullscreen progress surface. Keep the bridge method name compatible. */
@CapacitorPlugin(name = "BlueGuardStatusBar")
public class BlueGuardStatusBarPlugin extends Plugin {
    @PluginMethod
    public void setBusy(PluginCall call) {
        final boolean lightSurface = Boolean.TRUE.equals(call.getBoolean("busy", false));
        getActivity().runOnUiThread(() -> {
            Window window = getActivity().getWindow();
            // Older Android versions use an opaque bar. On enforced edge-to-edge
            // Android 15+, the header behind the transparent bar supplies its color.
            window.setStatusBarColor(lightSurface ? Color.WHITE : Color.rgb(0, 84, 233));
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                WindowInsetsController controller = window.getInsetsController();
                if (controller != null) {
                    final int mask = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS;
                    // LIGHT_STATUS_BARS means a light background with DARK icons.
                    controller.setSystemBarsAppearance(lightSurface ? mask : 0, mask);
                    call.resolve();
                    return;
                }
            }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                View decor = window.getDecorView();
                int flags = decor.getSystemUiVisibility();
                flags = lightSurface
                    ? flags | View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR
                    : flags & ~View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
                decor.setSystemUiVisibility(flags);
            }
            call.resolve();
        });
    }
}
