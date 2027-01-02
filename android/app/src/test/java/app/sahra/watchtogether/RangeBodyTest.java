package app.sahra.watchtogether;

import static org.junit.Assert.*;

import java.io.ByteArrayInputStream;
import org.junit.Test;

public class RangeBodyTest {
    /** As the web view does it (input_stream_reader.cc): each skip's result goes through an int. */
    @Test public void aRangePast2GbIsReachedWithoutMovingTheBody() throws Exception {
        long start = 5_000_000_000L, left = start;
        RangeBody b = new RangeBody(new ByteArrayInputStream(new byte[] { 7, 8 }), start);
        assertEquals(0, b.available());
        while (left > 0) {
            int skipped = (int) b.skip(left);
            assertTrue("skip gave " + skipped, skipped > 0);
            left -= skipped;
        }
        assertEquals(7, b.read());
        assertEquals(1, b.skip(1));
        assertEquals(-1, b.read());
    }
}
