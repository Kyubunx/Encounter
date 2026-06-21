package com.xiaoyu.chat;

import android.annotation.SuppressLint;
import android.content.Intent;
import android.content.res.Configuration;
import android.graphics.Color;
import android.graphics.drawable.ColorDrawable;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.WindowManager;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.contract.ActivityResultContracts;
import androidx.annotation.NonNull;
import androidx.annotation.Nullable;
import androidx.appcompat.app.AlertDialog;
import androidx.appcompat.app.AppCompatActivity;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;

public class MainActivity extends AppCompatActivity {
    private WebView webView;
    private float safeAreaTopDp = 0;
    private float safeAreaBottomDp = 0;
    private ValueCallback<Uri[]> uploadMessage;
    
    private ActivityResultLauncher<Intent> fileChooserLauncher;

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(@Nullable Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        
        // Force the display to run at its maximum supported refresh rate (e.g., 120Hz, 144Hz) to eliminate 60fps caps and ensure smooth scrolling
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            try {
                android.view.Display display = getWindowManager().getDefaultDisplay();
                android.view.Display.Mode[] modes = display.getSupportedModes();
                if (modes != null && modes.length > 0) {
                    float maxRefreshRate = 60.0f;
                    for (android.view.Display.Mode mode : modes) {
                        if (mode.getRefreshRate() > maxRefreshRate) {
                            maxRefreshRate = mode.getRefreshRate();
                        }
                    }
                    WindowManager.LayoutParams layoutParams = getWindow().getAttributes();
                    layoutParams.preferredRefreshRate = maxRefreshRate;
                    getWindow().setAttributes(layoutParams);
                }
            } catch (Exception e) {
                WindowManager.LayoutParams layoutParams = getWindow().getAttributes();
                layoutParams.preferredRefreshRate = 120.0f;
                getWindow().setAttributes(layoutParams);
            }
        }
        
        // Set Window Background to pure white to match the app's light theme, preventing status/navigation bar leak
        getWindow().setBackgroundDrawable(new ColorDrawable(Color.WHITE));
        
        // Enable modern Edge-to-Edge layout
        WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
        
        // Ensure status bar and navigation bar are transparent (SDK_INT >= 21 is always true as minSdk is 21)
        getWindow().setStatusBarColor(Color.TRANSPARENT);
        getWindow().setNavigationBarColor(Color.TRANSPARENT);
        
        // Support notch / display cutout drawing (Android 9+ / P)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            getWindow().getAttributes().layoutInDisplayCutoutMode = 
                WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
        }
        
        // Prevent contrasting scrim overlay on transparent bars for API 29+ (Q)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            getWindow().setStatusBarContrastEnforced(false);
            getWindow().setNavigationBarContrastEnforced(false);
        }
        
        // Configure light theme system icon colors (dark icons on light backgrounds)
        WindowInsetsControllerCompat controller = new WindowInsetsControllerCompat(getWindow(), getWindow().getDecorView());
        controller.setAppearanceLightStatusBars(true); // true = dark status bar icons
        controller.setAppearanceLightNavigationBars(true); // true = dark navigation bar icons/pill
 
        webView = new WebView(this);
        webView.setBackgroundColor(Color.WHITE); // Make WebView background white initially
        setContentView(webView);
        
        // Disable Android native long click text selection/menus
        webView.setOnLongClickListener(v -> true);
        
        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(true);
        settings.setAllowContentAccess(true);
        settings.setAllowFileAccessFromFileURLs(true);
        settings.setAllowUniversalAccessFromFileURLs(true);
        
        webView.addJavascriptInterface(new AndroidThemeInterface(), "AndroidTheme");
        
        // Register Activity Result Launcher for modern file selection API
        fileChooserLauncher = registerForActivityResult(
            new ActivityResultContracts.StartActivityForResult(),
            result -> {
                if (uploadMessage == null) return;
                Uri[] results = null;
                if (result.getResultCode() == RESULT_OK && result.getData() != null) {
                    Intent data = result.getData();
                    String dataString = data.getDataString();
                    if (dataString != null) {
                        results = new Uri[]{Uri.parse(dataString)};
                    } else if (data.getClipData() != null) {
                        int count = data.getClipData().getItemCount();
                        results = new Uri[count];
                        for (int i = 0; i < count; i++) {
                            results[i] = data.getClipData().getItemAt(i).getUri();
                        }
                    }
                }
                uploadMessage.onReceiveValue(results);
                uploadMessage = null;
            }
        );
        
        // Set listener for window insets (handles safe areas and keyboard resizing)
        ViewCompat.setOnApplyWindowInsetsListener(webView, (v, insets) -> {
            int statusBarHeight = insets.getInsets(WindowInsetsCompat.Type.statusBars()).top;
            int navigationBarHeight = insets.getInsets(WindowInsetsCompat.Type.navigationBars()).bottom;
            int imeHeight = insets.getInsets(WindowInsetsCompat.Type.ime()).bottom;
            
            float density = getResources().getDisplayMetrics().density;
            safeAreaTopDp = statusBarHeight / density;
            // When IME (keyboard) is open, it sits on the bottom, so safeAreaBottom is not needed for the web container padding.
            safeAreaBottomDp = (imeHeight > 0) ? 0 : (navigationBarHeight / density);
            
            updateWebViewInsets();
            
            // Adjust WebView bottom layout margin dynamically based on keyboard height
            android.view.ViewGroup.MarginLayoutParams params = (android.view.ViewGroup.MarginLayoutParams) webView.getLayoutParams();
            if (params != null) {
                params.bottomMargin = imeHeight;
                webView.setLayoutParams(params);
            }
            
            return insets;
        });

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public void onPageFinished(@NonNull WebView view, @NonNull String url) {
                super.onPageFinished(view, url);
                updateWebViewInsets();
            }
        });

        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onPermissionRequest(final android.webkit.PermissionRequest request) {
                MainActivity.this.runOnUiThread(() -> request.grant(request.getResources()));
            }

            @Override
            public boolean onJsAlert(WebView view, String url, String message, final android.webkit.JsResult result) {
                new AlertDialog.Builder(MainActivity.this, androidx.appcompat.R.style.Theme_AppCompat_Dialog_Alert)
                        .setTitle("提示")
                        .setMessage(message)
                        .setPositiveButton("确定", (dialog, which) -> result.confirm())
                        .setCancelable(false)
                        .create()
                        .show();
                return true;
            }

            @Override
            public boolean onJsConfirm(WebView view, String url, String message, final android.webkit.JsResult result) {
                new AlertDialog.Builder(MainActivity.this, androidx.appcompat.R.style.Theme_AppCompat_Dialog_Alert)
                        .setTitle("确认提示")
                        .setMessage(message)
                        .setPositiveButton("确定", (dialog, which) -> result.confirm())
                        .setNegativeButton("取消", (dialog, which) -> result.cancel())
                        .setCancelable(false)
                        .create()
                        .show();
                return true;
            }

            // For Android 5.0+
            @Override
            public boolean onShowFileChooser(WebView webView, 
                                             ValueCallback<Uri[]> filePathCallback, 
                                             WebChromeClient.FileChooserParams fileChooserParams) {
                if (uploadMessage != null) {
                    uploadMessage.onReceiveValue(null);
                    uploadMessage = null;
                }
                uploadMessage = filePathCallback;
                
                Intent intent = fileChooserParams.createIntent();
                try {
                    fileChooserLauncher.launch(intent);
                } catch (android.content.ActivityNotFoundException e) {
                    if (uploadMessage != null) {
                        uploadMessage.onReceiveValue(null);
                        uploadMessage = null;
                    }
                    return false;
                }
                return true;
            }
        });
        
        webView.loadUrl("file:///android_asset/index.html");
    }
    
    private void updateWebViewInsets() {
        if (webView != null) {
            webView.post(() -> {
                String js = "document.documentElement.style.setProperty('--safe-area-top', '" + safeAreaTopDp + "px');" +
                            "document.documentElement.style.setProperty('--safe-area-bottom', '" + safeAreaBottomDp + "px');";
                webView.evaluateJavascript(js, null);
            });
        }
    }
    
    @Override
    public void onBackPressed() {
        webView.evaluateJavascript("typeof window.handleAndroidBack === 'function' ? window.handleAndroidBack() : false", value -> {
            if (!"true".equals(value)) {
                runOnUiThread(() -> {
                    if (webView.canGoBack()) {
                        webView.goBack();
                    } else {
                        MainActivity.super.onBackPressed();
                    }
                });
            }
        });
    }

    @Override
    public void onConfigurationChanged(@NonNull Configuration newConfig) {
        super.onConfigurationChanged(newConfig);
        int nightModeFlags = newConfig.uiMode & Configuration.UI_MODE_NIGHT_MASK;
        final boolean isNight = nightModeFlags == Configuration.UI_MODE_NIGHT_YES;
        
        if (webView != null) {
            webView.post(() -> webView.evaluateJavascript("if (typeof window.handleSystemThemeChange === 'function') { window.handleSystemThemeChange(" + isNight + "); }", null));
        }
    }

    @SuppressWarnings("unused")
    public class AndroidThemeInterface {


        @android.webkit.JavascriptInterface
        public void setSystemTheme(final String mode) {
            MainActivity.this.runOnUiThread(() -> {
                WindowInsetsControllerCompat controller = new WindowInsetsControllerCompat(getWindow(), getWindow().getDecorView());
                if ("light".equalsIgnoreCase(mode)) {
                    controller.setAppearanceLightStatusBars(true);
                    controller.setAppearanceLightNavigationBars(true);
                    getWindow().setBackgroundDrawable(new ColorDrawable(Color.parseColor("#ffffff")));
                    if (webView != null) webView.setBackgroundColor(Color.WHITE);
                } else {
                    controller.setAppearanceLightStatusBars(false);
                    controller.setAppearanceLightNavigationBars(false);
                    getWindow().setBackgroundDrawable(new ColorDrawable(Color.BLACK));
                    if (webView != null) webView.setBackgroundColor(Color.BLACK);
                }
            });
        }



        @android.webkit.JavascriptInterface
        public void vibrate(final long milliseconds) {
            MainActivity.this.runOnUiThread(() -> {
                try {
                    android.os.Vibrator vibrator = (android.os.Vibrator) getSystemService(VIBRATOR_SERVICE);
                    if (vibrator != null && vibrator.hasVibrator()) {
                        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                            vibrator.vibrate(android.os.VibrationEffect.createOneShot(milliseconds, android.os.VibrationEffect.DEFAULT_AMPLITUDE));
                        } else {
                            vibrator.vibrate(milliseconds);
                        }
                    }
                } catch (Exception e) {
                    e.printStackTrace();
                }
            });
        }
    }
}


