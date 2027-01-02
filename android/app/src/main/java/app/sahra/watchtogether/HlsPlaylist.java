package app.sahra.watchtogether;

import java.net.MalformedURLException;
import java.net.URL;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * An HLS list (.m3u8) that came from another address than the one asked for. IPTV providers answer a channel's
 * address with a redirect to one of their stream servers, and the list there names its pieces relative to that
 * server ("/hls/12.ts"). MediaProxy follows the redirect itself and a web view cannot be told the new address, so
 * the player asked the first server for the pieces, got "not found", and the channel never opened. Here every
 * address in the list is written out in full.
 */
final class HlsPlaylist {
    private HlsPlaylist() {}

    private static final Pattern URI_ATTR = Pattern.compile("URI=\"([^\"]*)\"");

    /** Is this answer an HLS list? M3U playlists of whole accounts (full addresses, tens of MB) are left alone. */
    static boolean is(String askedUrl, String finalUrl, String contentType) {
        return pathOf(askedUrl).endsWith(".m3u8") || pathOf(finalUrl).endsWith(".m3u8")
            || contentType != null && contentType.toLowerCase().contains("apple.mpegurl");
    }

    /** The list with each address made full, as seen from base (the address the list really came from). */
    static String absolute(String text, String base) {
        StringBuilder out = new StringBuilder(text.length() * 2);
        for (String line : text.split("\r?\n", -1)) {
            String s = line.trim();
            if (s.startsWith("#")) {
                Matcher m = URI_ATTR.matcher(line);
                StringBuffer b = new StringBuffer();
                while (m.find()) m.appendReplacement(b, Matcher.quoteReplacement("URI=\"" + resolve(base, m.group(1)) + "\""));
                line = m.appendTail(b).toString();
            } else if (!s.isEmpty()) {
                line = resolve(base, s);
            }
            out.append(line).append('\n');
        }
        return out.toString();
    }

    static String resolve(String base, String ref) {
        if (ref.isEmpty() || ref.matches("(?i)^[a-z][a-z0-9+.-]*:.*")) return ref; // full already, or data:
        try {
            // java.net.URL drops the file name for a reference that is only a query.
            if (ref.startsWith("?")) return base.split("[?#]", 2)[0] + ref;
            return new URL(new URL(base), ref).toString();
        } catch (MalformedURLException e) {
            return ref;
        }
    }

    private static String pathOf(String url) { return url.split("[?#]", 2)[0].toLowerCase(); }
}
