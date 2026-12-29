package app.sahra.watchtogether;

import android.content.Context;
import android.content.SharedPreferences;
import android.support.v4.media.MediaBrowserCompat.MediaItem;
import android.support.v4.media.MediaDescriptionCompat;
import android.support.v4.media.session.MediaSessionCompat;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;

import androidx.media.MediaBrowserServiceCompat;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

/**
 * Sahra's music in the car (Android Auto). Google draws the screens; Sahra gives four tabs (library 1:
 * Home, Liked, Playlists, Recent), what is in them, and the player's buttons (player B, see SahraSession).
 *
 * The page sends its library (SahraNative.carLibrary), kept in a file so the car can browse it while the page
 * is closed. Playing needs the page: a tap in the car goes to it as "carPlay" with the song and where it came
 * from, and the page plays it exactly as a tap in the app would.
 */
public class SahraCarService extends MediaBrowserServiceCompat {
    static SahraCarService instance;
    private static JSONObject lib;
    private static final String FILE = "car-library.json";

    // Android's content style hints (androidx.media.utils.MediaConstants), by their values.
    private static final String STYLE_SUPPORTED = "android.media.browse.CONTENT_STYLE_SUPPORTED";
    private static final String STYLE_BROWSABLE = "android.media.browse.CONTENT_STYLE_BROWSABLE_HINT";
    private static final String STYLE_PLAYABLE = "android.media.browse.CONTENT_STYLE_PLAYABLE_HINT";
    private static final String STYLE_GROUP = "android.media.browse.CONTENT_STYLE_GROUP_TITLE_HINT";
    private static final String SEARCH_SUPPORTED = "android.media.browse.SEARCH_SUPPORTED";
    private static final int LIST = 1, GRID = 2;

    /** Who may see the library: the car (Android Auto, a car's own screen), Android itself, and Sahra. */
    private static final Set<String> CARS = new HashSet<>(Arrays.asList(
        "com.google.android.projection.gearhead", "com.android.car.media", "com.google.android.carassistant",
        "com.android.systemui", "com.google.android.googlequicksearchbox"));

    private final Handler main = new Handler(Looper.getMainLooper());
    private Result<List<MediaItem>> searching;
    private String searchingFor = "";
    private final Runnable searchTimeout = () -> answerSearch(searchingFor, null);

    @Override
    public void onCreate() {
        super.onCreate();
        instance = this;
        setSessionToken(MediaSessionCompat.Token.fromToken(SahraSession.get(this).getSessionToken()));
    }

    @Override
    public void onDestroy() {
        instance = null;
        answerSearch(searchingFor, null);
        super.onDestroy();
    }

    @Override
    public BrowserRoot onGetRoot(String pkg, int uid, Bundle hints) {
        Bundle extras = new Bundle();
        extras.putBoolean(STYLE_SUPPORTED, true);
        extras.putInt(STYLE_BROWSABLE, GRID);
        extras.putInt(STYLE_PLAYABLE, LIST);
        extras.putBoolean(SEARCH_SUPPORTED, true);
        // No root for anyone else: a root, even an empty one, comes with the session's token and so its buttons.
        if (!pkg.equals(getPackageName()) && !CARS.contains(pkg)) return null;
        return new BrowserRoot("root", extras);
    }

    @Override
    public void onLoadChildren(String parent, Result<List<MediaItem>> result) {
        List<MediaItem> out = new ArrayList<>();
        JSONObject l = lib(this);
        SahraArtProvider.grant(this);
        switch (parent) {
            case "root":
                out.add(tab("home", label(this, "home", "Home"), R.drawable.ic_car_home, GRID, GRID));
                out.add(tab("liked", label(this, "liked", "Liked"), R.drawable.ic_car_liked, LIST, LIST));
                out.add(tab("playlists", label(this, "playlists", "Playlists"), R.drawable.ic_car_playlists, GRID, LIST));
                out.add(tab("recent", label(this, "recent", "Recent"), R.drawable.ic_car_recent, LIST, LIST));
                break;
            case "home": {
                // Covers in rows under their titles, like the app's music home.
                JSONArray groups = l.optJSONArray("home");
                for (int g = 0; groups != null && g < groups.length(); g++) {
                    JSONObject grp = groups.optJSONObject(g);
                    if (grp == null) continue;
                    JSONArray songs = grp.optJSONArray("songs");
                    for (int i = 0; songs != null && i < songs.length(); i++)
                        out.add(song("home|" + g, i, songs.optJSONObject(i), grp.optString("title")));
                }
                if (SahraSession.pageAlive()) SahraSession.send("carRefresh", -1, null); // fresh picks for the next look
                break;
            }
            case "liked": {
                JSONArray songs = l.optJSONArray("liked");
                if (songs != null && songs.length() > 1)
                    out.add(item("liked|shuffle", label(this, "shuffleAll", "Shuffle all"), songs.length() + " " + label(this, "songs", "songs"), null, false, null, R.drawable.ic_car_shuffle));
                for (int i = 0; songs != null && i < songs.length(); i++) out.add(song("liked", i, songs.optJSONObject(i), null));
                break;
            }
            case "playlists": {
                JSONArray pls = l.optJSONArray("playlists");
                for (int p = 0; pls != null && p < pls.length(); p++) {
                    JSONObject pl = pls.optJSONObject(p);
                    if (pl == null) continue;
                    JSONArray songs = pl.optJSONArray("songs");
                    JSONObject first = songs != null ? songs.optJSONObject(0) : null;
                    out.add(item("pl|" + pl.optString("id"), pl.optString("name"), (songs != null ? songs.length() : 0) + " " + label(this, "songs", "songs"),
                        first != null ? first.optString("art") : null, true, null, 0));
                }
                break;
            }
            case "recent": {
                JSONArray songs = l.optJSONArray("recent");
                for (int i = 0; songs != null && i < songs.length(); i++) out.add(song("recent", i, songs.optJSONObject(i), null));
                break;
            }
            default:
                if (parent.startsWith("pl|")) {
                    JSONObject pl = playlist(l, parent);
                    JSONArray songs = pl != null ? pl.optJSONArray("songs") : null;
                    if (songs != null && songs.length() > 1)
                        out.add(item(parent + "|shuffle", label(this, "shuffleAll", "Shuffle all"), songs.length() + " " + label(this, "songs", "songs"), null, false, null, R.drawable.ic_car_shuffle));
                    for (int i = 0; songs != null && i < songs.length(); i++) out.add(song(parent, i, songs.optJSONObject(i), null));
                }
        }
        result.sendResult(out);
    }

    /** The car's search box: the page searches YouTube Music, as the app's own search does. */
    @Override
    public void onSearch(String query, Bundle extras, Result<List<MediaItem>> result) {
        answerSearch(searchingFor, null);
        if (query == null || query.trim().isEmpty() || !SahraSession.pageAlive()) { result.sendResult(new ArrayList<>()); return; }
        result.detach();
        searching = result;
        searchingFor = query.trim();
        main.postDelayed(searchTimeout, 10000);
        SahraSession.send("carSearch", -1, query.trim());
    }

    /** The page's answer to the search for `query`: its songs, or null for none. A late answer to older words is dropped. */
    void answerSearch(String query, JSONArray songs) {
        if (searching == null || !searchingFor.equals(query)) return;
        searchSongs = songs != null ? songs : new JSONArray();
        SahraArtProvider.grant(this);
        main.removeCallbacks(searchTimeout);
        Result<List<MediaItem>> r = searching;
        searching = null;
        if (r == null) return;
        List<MediaItem> out = new ArrayList<>();
        for (int i = 0; songs != null && i < songs.length() && i < 30; i++) out.add(song("search", i, songs.optJSONObject(i), null));
        try { r.sendResult(out); } catch (Exception ignored) {}
    }

    private MediaItem tab(String id, String title, int icon, int browsable, int playable) {
        Bundle extras = new Bundle();
        extras.putInt(STYLE_BROWSABLE, browsable);
        extras.putInt(STYLE_PLAYABLE, playable);
        MediaDescriptionCompat d = new MediaDescriptionCompat.Builder().setMediaId(id).setTitle(title)
            .setIconUri(Uri.parse("android.resource://" + getPackageName() + "/" + icon)).setExtras(extras).build();
        return new MediaItem(d, MediaItem.FLAG_BROWSABLE);
    }

    /** A song's id names the song itself, and its place only to tell two copies apart: the list may change under the car. */
    private MediaItem song(String list, int i, JSONObject s, String group) {
        if (s == null) s = new JSONObject();
        return item(list + "|" + s.optString("videoId") + "|" + i, s.optString("title"), s.optString("artist"), s.optString("art"), false, group, 0);
    }

    /** The song's place in the list now: where it was if still there, else wherever it moved to, or -1. */
    private static int find(JSONArray songs, String videoId, int was) {
        if (songs == null || videoId.isEmpty()) return -1;
        JSONObject at = songs.optJSONObject(was);
        if (at != null && videoId.equals(at.optString("videoId"))) return was;
        for (int i = 0; i < songs.length(); i++) {
            JSONObject s = songs.optJSONObject(i);
            if (s != null && videoId.equals(s.optString("videoId"))) return i;
        }
        return -1;
    }

    private MediaItem item(String id, String title, String sub, String art, boolean browsable, String group, int icon) {
        Bundle extras = new Bundle();
        if (group != null && !group.isEmpty()) extras.putString(STYLE_GROUP, group);
        if (browsable) extras.putInt(STYLE_PLAYABLE, LIST);
        MediaDescriptionCompat.Builder d = new MediaDescriptionCompat.Builder().setMediaId(id).setTitle(title).setSubtitle(sub).setExtras(extras);
        Uri u = art != null ? SahraArtProvider.uri(this, art) : null;
        if (u != null) d.setIconUri(u);
        else if (icon != 0) d.setIconUri(Uri.parse("android.resource://" + getPackageName() + "/" + icon));
        return new MediaItem(d.build(), browsable ? MediaItem.FLAG_BROWSABLE : MediaItem.FLAG_PLAYABLE);
    }

    private static JSONObject playlist(JSONObject l, String mediaId) {
        String[] p = mediaId.split("\\|");
        JSONArray pls = l.optJSONArray("playlists");
        for (int i = 0; p.length > 1 && pls != null && i < pls.length(); i++) {
            JSONObject pl = pls.optJSONObject(i);
            if (pl != null && p[1].equals(pl.optString("id"))) return pl;
        }
        return null;
    }

    /**
     * What a tap in the car plays, for the page: { list, index, song, shuffle }. list is the page's own key for
     * that list ("liked", "recent", "home:1", "pl:<id>", "search"), so it plays the song inside its list.
     * A song id is list|videoId|place; "Shuffle all" is list|shuffle.
     */
    static String resolve(Context c, String mediaId) {
        try {
            String[] p = mediaId.split("\\|");
            if ("q".equals(p[0])) return new JSONObject().put("jump", Long.parseLong(p[1])).toString();
            JSONObject l = lib(c);
            JSONObject out = new JSONObject();
            JSONArray songs = null;
            String list = p[0];
            int rest = 1; // where the list's own part ends
            switch (p[0]) {
                case "liked": songs = l.optJSONArray("liked"); out.put("from", label(c, "likedSongs", "Liked songs")); break;
                case "recent": songs = l.optJSONArray("recent"); out.put("from", label(c, "recent", "Recent")); break;
                case "search": songs = searchSongs; break;
                case "home": {
                    // Home's rows come and go: the row it was in first, then wherever the song is now.
                    JSONArray groups = l.optJSONArray("home");
                    int g = Integer.parseInt(p[1]);
                    for (int k = -1; groups != null && k < groups.length(); k++) {
                        int at = k < 0 ? g : k;
                        JSONObject grp = groups.optJSONObject(at);
                        if (grp == null || find(grp.optJSONArray("songs"), p[2], -1) < 0) continue;
                        songs = grp.optJSONArray("songs"); list = "home:" + at; out.put("from", grp.optString("title")); break;
                    }
                    rest = 2;
                    break;
                }
                case "pl": {
                    JSONObject pl = playlist(l, mediaId);
                    if (pl == null) return null;
                    songs = pl.optJSONArray("songs"); list = "pl:" + p[1]; out.put("from", pl.optString("name"));
                    rest = 2;
                    break;
                }
                default: return null;
            }
            if (songs == null) return null;
            out.put("list", list);
            if (p.length == rest + 1 && "shuffle".equals(p[rest])) { out.put("shuffle", true); out.put("songs", songs); return out.toString(); }
            int i = find(songs, p[rest], p.length > rest + 1 ? Integer.parseInt(p[rest + 1]) : -1);
            if (i < 0) return null; // the song left the list: playing another one would be worse than nothing
            out.put("index", i);
            out.put("song", songs.optJSONObject(i));
            // The list as the car showed it, for a page that is still opening and has no lists yet.
            if (songs.toString().length() < 120000) out.put("songs", songs);
            return out.toString();
        } catch (Exception e) { return null; }
    }

    /** The songs of the last search answered in the car, so a tap can play them. */
    static JSONArray searchSongs = new JSONArray();

    /** The library the page sent ({ home: [{ title, songs }], liked, playlists: [{ id, name, songs }], recent, labels }). */
    static synchronized JSONObject lib(Context c) {
        if (lib != null) return lib;
        File f = new File(c.getFilesDir(), FILE);
        try (FileInputStream in = new FileInputStream(f)) {
            byte[] b = new byte[(int) f.length()];
            int n = 0;
            while (n < b.length) { int r = in.read(b, n, b.length - n); if (r < 0) break; n += r; }
            lib = new JSONObject(new String(b, 0, n, StandardCharsets.UTF_8));
        } catch (Exception e) { lib = new JSONObject(); }
        return lib;
    }

    static synchronized void save(Context c, JSONObject l) {
        lib = l;
        File tmp = new File(c.getFilesDir(), FILE + ".tmp");
        try (FileOutputStream o = new FileOutputStream(tmp)) { o.write(l.toString().getBytes(StandardCharsets.UTF_8)); }
        catch (Exception e) { return; }
        tmp.renameTo(new File(c.getFilesDir(), FILE));
        SahraCarService s = instance;
        if (s == null) return;
        for (String id : new String[] { "root", "home", "liked", "playlists", "recent" }) s.notifyChildrenChanged(id);
        JSONArray pls = l.optJSONArray("playlists"); // a playlist open in the car shows its new songs too
        for (int i = 0; pls != null && i < pls.length(); i++) {
            JSONObject pl = pls.optJSONObject(i);
            if (pl != null) s.notifyChildrenChanged("pl|" + pl.optString("id"));
        }
    }

    /** Words in the app's language, as the page sent them. */
    static String label(Context c, String key, String fallback) {
        JSONObject labels = c != null ? lib(c).optJSONObject("labels") : null;
        String v = labels != null ? labels.optString(key, "") : "";
        return v.isEmpty() ? fallback : v;
    }
}
