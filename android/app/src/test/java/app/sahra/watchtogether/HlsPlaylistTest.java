package app.sahra.watchtogether;

import static org.junit.Assert.*;

import org.junit.Test;

public class HlsPlaylistTest {
    static final String BASE = "http://10.1.2.3:8080/live/tok/5.m3u8?token=a";

    @Test public void piecesPointAtTheServerTheListCameFrom() {
        String in = "#EXTM3U\r\n#EXT-X-KEY:METHOD=AES-128,URI=\"key.bin\",IV=0x1\r\n#EXTINF:4,\r\n/hls/1.ts?a=$1\r\n#EXTINF:4,\r\n2.ts\r\n#EXTINF:4,\r\nhttps://cdn.test/3.ts\r\n";
        String want = "#EXTM3U\n#EXT-X-KEY:METHOD=AES-128,URI=\"http://10.1.2.3:8080/live/tok/key.bin\",IV=0x1\n#EXTINF:4,\nhttp://10.1.2.3:8080/hls/1.ts?a=$1\n"
            + "#EXTINF:4,\nhttp://10.1.2.3:8080/live/tok/2.ts\n#EXTINF:4,\nhttps://cdn.test/3.ts\n\n";
        assertEquals(want, HlsPlaylist.absolute(in, BASE));
    }

    @Test public void oddReferences() {
        assertEquals("http://10.1.2.3:8080/live/tok/5.m3u8?q=2", HlsPlaylist.resolve(BASE, "?q=2"));
        assertEquals("http://other.test/x.ts", HlsPlaylist.resolve(BASE, "//other.test/x.ts"));
        assertEquals("data:text/plain,1", HlsPlaylist.resolve(BASE, "data:text/plain,1"));
    }

    @Test public void onlyHlsLists() {
        assertTrue(HlsPlaylist.is("http://a/1.m3u8", "http://b/x", "text/plain"));
        assertTrue(HlsPlaylist.is("http://a/1", "http://b/x", "application/vnd.apple.mpegurl"));
        assertFalse(HlsPlaylist.is("http://a/get.php?type=m3u_plus", "http://b/get.php?f=x.m3u8", "audio/x-mpegurl"));
    }
}
