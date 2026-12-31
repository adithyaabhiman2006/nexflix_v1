package lk.nexflix.app;

import android.content.res.AssetFileDescriptor;
import android.content.res.AssetManager;
import android.webkit.WebResourceResponse;

import java.io.ByteArrayInputStream;
import java.io.FilterInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.util.Arrays;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Hands the website's files, which are packed inside the app (assets/site), to the page.
 * The page sees them at https://appassets.androidplatform.net/, an address reserved for exactly this,
 * so it runs with the same safety rules as on a real https website. Follows serveStatic in server/server.js.
 */
final class SiteFiles {
    static final String HOST = "appassets.androidplatform.net";
    static final String START = "https://" + HOST + "/index.html";

    private static final List<String> PUBLIC = Arrays.asList("index.html", "css", "js", "assets");
    private static final Pattern RANGE = Pattern.compile("bytes=(\\d*)-(\\d*)");
    private static final Map<String, String> TYPES = new HashMap<>();
    /** The page may load only what is inside the app: no other website's scripts, pictures or requests. */
    private static final String RULES = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; "
            + "img-src 'self' data: blob:; media-src 'self' blob:; connect-src 'self'; object-src 'none'; base-uri 'self'; "
            + "form-action 'self'; frame-ancestors 'none'";

    static {
        TYPES.put("html", "text/html");
        TYPES.put("css", "text/css");
        TYPES.put("js", "text/javascript");
        TYPES.put("json", "application/json");
        TYPES.put("txt", "text/plain");
        TYPES.put("png", "image/png");
        TYPES.put("jpg", "image/jpeg");
        TYPES.put("jpeg", "image/jpeg");
        TYPES.put("webp", "image/webp");
        TYPES.put("svg", "image/svg+xml");
        TYPES.put("mp4", "video/mp4");
        TYPES.put("webm", "video/webm");
        TYPES.put("vtt", "text/vtt");
        TYPES.put("woff2", "font/woff2");
    }

    private SiteFiles() { }

    /** The file for a page address such as "/js/core.js". `range` is the request's Range header, if any. */
    static WebResourceResponse open(AssetManager assets, String path, String range) {
        String rel = path == null ? "" : path.replaceFirst("^/+", "");
        if (rel.isEmpty()) rel = "index.html";
        String top = rel.split("/")[0];
        if (!PUBLIC.contains(top) || rel.contains("..") || rel.contains("\\") || rel.endsWith("/")) return notFound();

        int dot = rel.lastIndexOf('.');
        String type = TYPES.get(dot < 0 ? "" : rel.substring(dot + 1).toLowerCase(Locale.ROOT));
        if (type == null) type = "application/octet-stream";
        boolean text = type.startsWith("text/") || type.equals("application/json");
        Map<String, String> headers = new HashMap<>();
        headers.put("X-Content-Type-Options", "nosniff");
        if (rel.equals("index.html")) headers.put("Content-Security-Policy", RULES);

        try {
            if (type.startsWith("video/")) return video(assets.openFd("site/" + rel), type, headers, range);
            return new WebResourceResponse(type, text ? "utf-8" : null, 200, "OK", headers, assets.open("site/" + rel));
        } catch (IOException e) {
            return notFound();
        }
    }

    /**
     * Videos are sent in pieces, so the player can skip ahead without reading the whole file.
     * Android's WebView does the skipping itself: for a request with a Range header it moves forward in the
     * stream it is given to the first byte asked for (it takes available() as the file's size). So the stream
     * handed over always starts at the beginning of the file, and this only adds the "206, bytes a-b of n"
     * answer and stops the stream after the last byte asked for.
     */
    private static WebResourceResponse video(AssetFileDescriptor file, String type, Map<String, String> headers, String range) throws IOException {
        long size = file.getLength(), start = 0, end = size - 1;
        int status = 200;
        Matcher m = RANGE.matcher(range == null ? "" : range.trim());
        if (m.matches() && !(m.group(1).isEmpty() && m.group(2).isEmpty())) {
            try {
                if (m.group(1).isEmpty()) start = size - Long.parseLong(m.group(2));
                else {
                    start = Long.parseLong(m.group(1));
                    if (!m.group(2).isEmpty()) end = Math.min(Long.parseLong(m.group(2)), size - 1);
                }
            } catch (NumberFormatException e) {
                start = -1;
            }
            if (start < 0 || start >= size || end < start) {
                file.close();
                Map<String, String> h = new HashMap<>();
                h.put("Content-Range", "bytes */" + size);
                return new WebResourceResponse(type, null, 416, "Range Not Satisfiable", h, new ByteArrayInputStream(new byte[0]));
            }
            status = 206;
            headers.put("Content-Range", "bytes " + start + "-" + end + "/" + size);
        }
        headers.put("Accept-Ranges", "bytes");
        headers.put("Content-Length", String.valueOf(end - start + 1));
        return new WebResourceResponse(type, null, status, status == 206 ? "Partial Content" : "OK", headers,
                new UpTo(file.createInputStream(), end + 1));
    }

    static WebResourceResponse notFound() {
        return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found", new HashMap<>(),
                new ByteArrayInputStream("Not found".getBytes()));
    }

    /** A file's first `length` bytes: reading stops there. */
    private static final class UpTo extends FilterInputStream {
        private long left;

        UpTo(InputStream in, long length) { super(in); left = length; }

        @Override
        public int read() throws IOException {
            if (left <= 0) return -1;
            int b = super.read();
            if (b >= 0) left--;
            return b;
        }

        @Override
        public int read(byte[] buf, int off, int len) throws IOException {
            if (left <= 0) return -1;
            int n = super.read(buf, off, (int) Math.min(len, left));
            if (n > 0) left -= n;
            return n;
        }

        @Override
        public long skip(long n) throws IOException {
            long done = super.skip(Math.min(n, left));
            if (done > 0) left -= done;
            return done;
        }

        @Override
        public int available() throws IOException { return (int) Math.min(super.available(), left); }
    }
}
