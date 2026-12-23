package uz.ozbekona.app;

import android.annotation.SuppressLint;
import android.annotation.TargetApi;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.graphics.Insets;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.net.ConnectivityManager;
import android.net.NetworkCapabilities;
import android.net.Uri;
import android.net.http.SslError;
import android.os.Build;
import android.os.Bundle;
import android.print.PrintAttributes;
import android.print.PrintManager;
import android.text.InputType;
import android.view.Gravity;
import android.view.KeyEvent;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.window.OnBackInvokedDispatcher;
import android.view.inputmethod.EditorInfo;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.SslErrorHandler;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;

import java.net.InetAddress;
import java.util.Locale;

/**
 * O‘zbekona Android ilovasi: serverdagi O‘zbekona tizimini to'liq ekranli ilova sifatida ochadi.
 * Ma'lumotlar telefonda saqlanmaydi — hammasi serverda (bir nechta xodim bir vaqtda ishlashi uchun).
 */
public class MainActivity extends Activity {
    private static final String PREFS = "ozbekona";
    private static final String KEY_URL = "server_url";

    // Ranglar veb-ilova bilan bir xil: to'q siyoh, elektr binafsha, limon-yashil, toza fon
    private static final int SIYOH = Color.parseColor("#14123A");
    private static final int SIYOH_DARK = Color.parseColor("#0C0A26");
    private static final int BINAFSHA = Color.parseColor("#5B3DF5");
    private static final int LIMON = Color.parseColor("#C6F432");
    private static final int PAPER = Color.parseColor("#F6F7FB");
    private static final int INK = Color.parseColor("#14162A");
    private static final int MUTED = Color.parseColor("#616880");
    private static final int QIZIL = Color.parseColor("#BE123C");

    private FrameLayout root;
    private WebView web;
    private ProgressBar progress;
    private View overlay; // sozlash yoki xato ekrani
    private Uri base;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        root = new FrameLayout(this);
        root.setBackgroundColor(Color.WHITE); // veb-sahifaning yuqori va pastki panellari oq
        setContentView(root);

        if (Build.VERSION.SDK_INT >= 35) applyEdgeToEdge(); // eski Android'larda tizim o'zi joy qoldiradi (adjustResize)

        // Android 13+ "orqaga" ishorasi (Android 16 da onBackPressed chaqirilmaydi)
        if (Build.VERSION.SDK_INT >= 33) registerBack();

        String saved = prefs().getString(KEY_URL, "");
        if (saved.isEmpty() && !BuildConfig.DEFAULT_URL.isEmpty()) saved = BuildConfig.DEFAULT_URL;
        Uri parsed = saved.isEmpty() ? null : Uri.parse(saved);
        if (parsed == null || parsed.getHost() == null) {
            showSetup(null);
        } else {
            openServer(parsed, state);
        }
    }

    /** Android 15+ ilovani majburan butun ekranga yoyadi: holat paneli, tugmalar paneli va klaviatura ostida qolmaslik uchun joy qoldiramiz. */
    @TargetApi(30)
    private void applyEdgeToEdge() {
        root.setOnApplyWindowInsetsListener((v, insets) -> {
            Insets bars = insets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout());
            Insets ime = insets.getInsets(WindowInsets.Type.ime());
            v.setPadding(bars.left, bars.top, bars.right, Math.max(bars.bottom, ime.bottom));
            return WindowInsets.CONSUMED;
        });
        WindowInsetsController wic = getWindow().getInsetsController();
        if (wic != null) {
            int light = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS | WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
            wic.setSystemBarsAppearance(light, light);
        }
    }

    @TargetApi(33)
    private void registerBack() {
        getOnBackInvokedDispatcher().registerOnBackInvokedCallback(OnBackInvokedDispatcher.PRIORITY_DEFAULT, this::handleBack);
    }

    private SharedPreferences prefs() {
        return getSharedPreferences(PREFS, MODE_PRIVATE);
    }

    // ---------- WebView ----------

    @SuppressLint({"SetJavaScriptEnabled", "AddJavascriptInterface"})
    private void openServer(Uri url, Bundle state) {
        base = url;
        removeOverlay();
        if (web != null) {
            root.removeView(web);
            root.removeView(progress);
            web.destroy();
        }

        web = new WebView(this);
        web.setBackgroundColor(PAPER);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        s.setSupportMultipleWindows(false);
        s.setJavaScriptCanOpenWindowsAutomatically(false);
        s.setUserAgentString(s.getUserAgentString() + " OzbekonaApp/" + BuildConfig.VERSION_NAME);

        CookieManager cookies = CookieManager.getInstance();
        cookies.setAcceptCookie(true);
        cookies.setAcceptThirdPartyCookies(web, false);

        web.addJavascriptInterface(new Bridge(), "OzbekonaApp");
        web.setWebViewClient(new Client());
        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onProgressChanged(WebView view, int p) {
                progress.setProgress(p);
                progress.setVisibility(p < 100 ? View.VISIBLE : View.GONE);
            }
        });

        root.addView(web, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        progress = new ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal);
        progress.setMax(100);
        progress.setProgressTintList(android.content.res.ColorStateList.valueOf(LIMON));
        root.addView(progress, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(3), Gravity.TOP));

        if (state != null && web.restoreState(state) != null) return;
        web.loadUrl(url.toString());
    }

    /** Faqat o'z serverimiz sahifalari ilova ichida ochiladi; qolganlari (tel:, boshqa saytlar) tashqi ilovada. */
    private boolean isOwn(Uri u) {
        if (base == null || u == null || u.getHost() == null) return false;
        return u.getHost().equalsIgnoreCase(base.getHost())
                && port(u) == port(base)
                && String.valueOf(u.getScheme()).equalsIgnoreCase(String.valueOf(base.getScheme()));
    }

    private static int port(Uri u) {
        if (u.getPort() != -1) return u.getPort();
        return "https".equalsIgnoreCase(u.getScheme()) ? 443 : 80;
    }

    private class Client extends WebViewClient {
        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest req) {
            Uri u = req.getUrl();
            if (isOwn(u)) return false;
            try {
                startActivity(new Intent(Intent.ACTION_VIEW, u));
            } catch (ActivityNotFoundException ignored) {
                // ochadigan ilova yo'q — e'tiborsiz qoldiramiz
            }
            return true;
        }

        @Override
        public void onReceivedError(WebView view, WebResourceRequest req, WebResourceError err) {
            if (req.isForMainFrame()) showError(online()
                    ? "Serverga ulanib bo'lmadi. Server manzili to'g'riligini tekshiring yoki birozdan keyin qayta urinib ko'ring."
                    : "Internet aloqasi yo'q. Telefoningiz internetga ulanganini tekshiring.");
        }

        @Override
        public void onReceivedSslError(WebView view, SslErrorHandler handler, SslError error) {
            // Xavfsizlik: sertifikat xatosida hech qachon davom etmaymiz
            handler.cancel();
            showError("Server xavfsizlik sertifikati yaroqsiz. Ulanish xavfsiz emas, shuning uchun to'xtatildi.");
        }

        @Override
        public void onPageFinished(WebView view, String url) {
            CookieManager.getInstance().flush();
        }
    }

    /** Veb-sahifadan chaqiriladigan funksiyalar (faqat o'z serverimiz sahifalari yuklanadi). */
    private class Bridge {
        @JavascriptInterface
        public void print(final String title) {
            runOnUiThread(() -> {
                if (web == null) return;
                PrintManager pm = (PrintManager) getSystemService(Context.PRINT_SERVICE);
                String name = (title == null || title.trim().isEmpty()) ? "O‘zbekona" : title.trim();
                pm.print(name, web.createPrintDocumentAdapter(name), new PrintAttributes.Builder().build());
            });
        }

        @JavascriptInterface
        public void changeServer() {
            runOnUiThread(() -> showSetup(base == null ? null : base.toString()));
        }
    }

    private boolean online() {
        ConnectivityManager cm = (ConnectivityManager) getSystemService(Context.CONNECTIVITY_SERVICE);
        if (cm == null) return true;
        NetworkCapabilities nc = cm.getNetworkCapabilities(cm.getActiveNetwork());
        return nc != null && nc.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET);
    }

    // ---------- Sozlash ekrani ----------

    private void showSetup(String current) {
        LinearLayout box = screen();

        ImageView logo = new ImageView(this);
        logo.setImageResource(R.mipmap.ic_launcher);
        box.addView(logo, new LinearLayout.LayoutParams(dp(72), dp(72)));

        box.addView(text("O‘zbekona", 28, Color.WHITE, true), margins(0, dp(14), 0, 0));
        box.addView(text("Yukdan foydagacha — hammasi nazoratda", 15, Color.argb(190, 255, 255, 255), false), margins(0, dp(4), 0, dp(28)));

        LinearLayout card = new LinearLayout(this);
        card.setOrientation(LinearLayout.VERTICAL);
        card.setPadding(dp(20), dp(20), dp(20), dp(20));
        card.setBackground(rounded(Color.WHITE, 20));

        card.addView(text("Server manzili", 15, INK, true));
        card.addView(text("Kompaniyangiz tizimi joylashgan manzil. Uni sizga dastur sotuvchisi beradi.", 13, MUTED, false), margins(0, dp(4), 0, dp(12)));

        final EditText input = new EditText(this);
        input.setHint("masalan: kompaniya.onrender.com");
        input.setSingleLine(true);
        input.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_URI);
        input.setImeOptions(EditorInfo.IME_ACTION_GO);
        input.setTextColor(INK);
        input.setPadding(dp(14), dp(12), dp(14), dp(12));
        input.setBackground(stroked());
        if (current != null) input.setText(current);
        card.addView(input);

        final TextView err = text("", 13, QIZIL, false);
        err.setVisibility(View.GONE);
        card.addView(err, margins(0, dp(8), 0, 0));

        Button go = new Button(this);
        go.setText("Ulanish");
        go.setAllCaps(false);
        go.setTextSize(16);
        go.setTypeface(Typeface.DEFAULT_BOLD);
        go.setTextColor(Color.WHITE);
        go.setBackground(rounded(BINAFSHA, 14));
        card.addView(go, margins(0, dp(14), 0, 0, ViewGroup.LayoutParams.MATCH_PARENT, dp(50)));

        View.OnClickListener submit = v -> {
            String msg = validate(input.getText().toString());
            if (msg.startsWith("!")) {
                err.setText(msg.substring(1));
                err.setVisibility(View.VISIBLE);
                return;
            }
            final Uri u = Uri.parse(msg);
            if ("http".equals(u.getScheme())) {
                new AlertDialog.Builder(this)
                        .setTitle("Shifrlanmagan ulanish")
                        .setMessage("Bu manzil https emas. Faqat ofisingizdagi ichki tarmoq (Wi-Fi) serveri bo'lsa davom eting.")
                        .setNegativeButton("Bekor qilish", null)
                        .setPositiveButton("Davom etish", (d, w) -> save(u))
                        .show();
            } else {
                save(u);
            }
        };
        go.setOnClickListener(submit);
        input.setOnEditorActionListener((v, id, ev) -> {
            submit.onClick(v);
            return true;
        });

        box.addView(card, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));

        if (current != null && web != null) {
            TextView back = text("Orqaga", 15, Color.WHITE, true);
            back.setPadding(dp(16), dp(16), dp(16), dp(16));
            back.setOnClickListener(v -> removeOverlay());
            box.addView(back, margins(0, dp(12), 0, 0));
        }
        setOverlay(box);
    }

    private void save(Uri u) {
        prefs().edit().putString(KEY_URL, u.toString()).apply();
        openServer(u, null);
    }

    /**
     * Manzilni tekshiradi. Natija: to'g'ri bo'lsa — to'liq manzil, xato bo'lsa — "!" bilan boshlanadigan xabar.
     * http faqat ichki tarmoq manzillari uchun ruxsat etiladi (parol internetda ochiq ketmasligi uchun).
     */
    static String validate(String raw) {
        String s = raw == null ? "" : raw.trim();
        if (s.isEmpty()) return "!Server manzilini kiriting.";
        if (!s.contains("://")) s = "https://" + s;
        Uri u = Uri.parse(s);
        String scheme = u.getScheme() == null ? "" : u.getScheme().toLowerCase(Locale.ROOT);
        String host = u.getHost();
        if (!scheme.equals("https") && !scheme.equals("http")) return "!Manzil https:// bilan boshlanishi kerak.";
        if (host == null || host.isEmpty() || host.contains(" ")) return "!Manzil noto'g'ri. Masalan: kompaniya.onrender.com";
        if (scheme.equals("http") && !isLocal(host)) return "!Internetdagi server uchun faqat https:// ishlatiladi (xavfsizlik).";
        String port = u.getPort() == -1 ? "" : ":" + u.getPort();
        return scheme + "://" + host.toLowerCase(Locale.ROOT) + port + "/";
    }

    private static boolean isLocal(String host) {
        if (host.equals("localhost") || host.endsWith(".local")) return true;
        if (!host.matches("[0-9.]+")) return false;
        try {
            InetAddress a = InetAddress.getByName(host); // raqamli manzil — tarmoqqa so'rov yubormaydi
            return a.isSiteLocalAddress() || a.isLoopbackAddress() || a.isLinkLocalAddress();
        } catch (Exception e) {
            return false;
        }
    }

    // ---------- Xato ekrani ----------

    private void showError(String message) {
        LinearLayout box = screen();
        box.addView(text("Ulanishda muammo", 22, Color.WHITE, true));
        box.addView(text(message, 15, Color.argb(210, 255, 255, 255), false), margins(0, dp(10), 0, dp(24)));

        Button retry = new Button(this);
        retry.setText("Qayta urinish");
        retry.setAllCaps(false);
        retry.setTextSize(16);
        retry.setTypeface(Typeface.DEFAULT_BOLD);
        retry.setTextColor(SIYOH_DARK);
        retry.setBackground(rounded(LIMON, 14));
        retry.setOnClickListener(v -> {
            removeOverlay();
            if (web != null) web.reload();
        });
        box.addView(retry, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(50)));

        TextView change = text("Server manzilini o'zgartirish", 15, Color.WHITE, true);
        change.setGravity(Gravity.CENTER);
        change.setPadding(dp(16), dp(16), dp(16), dp(16));
        change.setOnClickListener(v -> showSetup(base == null ? null : base.toString()));
        box.addView(change, margins(0, dp(8), 0, 0, ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        setOverlay(box);
    }

    // ---------- Yordamchilar ----------

    private LinearLayout screen() {
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setGravity(Gravity.CENTER);
        box.setPadding(dp(24), dp(48), dp(24), dp(48));
        GradientDrawable bg = new GradientDrawable(GradientDrawable.Orientation.TL_BR, new int[]{SIYOH_DARK, SIYOH, Color.parseColor("#2A2766")});
        box.setBackground(bg);
        box.setClickable(true); // ostidagi WebView'ga bosish o'tmasin
        return box;
    }

    private void setOverlay(View v) {
        removeOverlay();
        overlay = v;
        root.addView(v, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
    }

    private void removeOverlay() {
        if (overlay != null) {
            root.removeView(overlay);
            overlay = null;
        }
    }

    private TextView text(String s, int sp, int color, boolean bold) {
        TextView t = new TextView(this);
        t.setText(s);
        t.setTextSize(sp);
        t.setTextColor(color);
        if (bold) t.setTypeface(Typeface.DEFAULT_BOLD);
        return t;
    }

    private GradientDrawable rounded(int color, int radiusDp) {
        GradientDrawable d = new GradientDrawable();
        d.setColor(color);
        d.setCornerRadius(dp(radiusDp));
        return d;
    }

    private GradientDrawable stroked() {
        GradientDrawable d = rounded(Color.WHITE, 12);
        d.setStroke(dp(1), Color.parseColor("#CBD0DD"));
        return d;
    }

    private LinearLayout.LayoutParams margins(int l, int t, int r, int b) {
        return margins(l, t, r, b, ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
    }

    private LinearLayout.LayoutParams margins(int l, int t, int r, int b, int w, int h) {
        LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(w, h);
        p.setMargins(l, t, r, b);
        return p;
    }

    private int dp(int v) {
        return Math.round(v * getResources().getDisplayMetrics().density);
    }

    private void handleBack() {
        if (overlay != null && web != null && base != null) {
            removeOverlay();
        } else if (overlay == null && web != null && web.canGoBack()) {
            web.goBack();
        } else {
            finish();
        }
    }

    @Override
    public boolean onKeyDown(int keyCode, KeyEvent event) {
        // Android 12 va undan eski: "orqaga" tugmasi (13+ da registerBack ishlaydi)
        if (Build.VERSION.SDK_INT < 33 && keyCode == KeyEvent.KEYCODE_BACK) {
            handleBack();
            return true;
        }
        return super.onKeyDown(keyCode, event);
    }

    @Override
    protected void onSaveInstanceState(Bundle out) {
        super.onSaveInstanceState(out);
        if (web != null) web.saveState(out);
    }

    @Override
    protected void onPause() {
        super.onPause();
        CookieManager.getInstance().flush();
        if (web != null) web.onPause();
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (web != null) web.onResume();
    }

    @Override
    protected void onDestroy() {
        if (web != null) {
            web.destroy();
            web = null;
        }
        super.onDestroy();
    }
}
