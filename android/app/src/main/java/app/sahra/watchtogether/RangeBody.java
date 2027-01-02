package app.sahra.watchtogether;

import java.io.FilterInputStream;
import java.io.IOException;
import java.io.InputStream;

/**
 * The body of an answer to a range request, handed to a web view (shouldInterceptRequest). It already starts at the byte the page
 * asked for, but Android's web view skips that many bytes again before it reads: a film moved forward or back then
 * got nothing (it stood still) or bytes from another place (its sound could not be decoded). That first skip is
 * answered without moving. A web view that does not skip reads the same bytes.
 */
final class RangeBody extends FilterInputStream {
    /** The web view keeps the result of one skip in 32 bits: a skip past 2 GB told in one go came out negative, so
     * a film bigger than that whose index is at its end (most .mp4 files) stayed black. It asks again for the rest. */
    private static final long MAX_SKIP = 1L << 30;
    /** What one read may ask for once reading has begun (an unknown amount makes the web view read 2 KB at a time). */
    private static final int READ_SIZE = 64 * 1024;

    private long lead;
    private boolean begun;

    /** start: the first byte of the range, as in the answer's Content-Range. */
    RangeBody(InputStream in, long start) { super(in); lead = start; }

    @Override public int read() throws IOException { begun = true; return in.read(); }
    @Override public int read(byte[] b, int off, int len) throws IOException { begun = true; return in.read(b, off, len); }

    @Override public long skip(long n) throws IOException {
        if (!begun && lead > 0) { long s = Math.max(0, Math.min(Math.min(n, lead), MAX_SKIP)); lead -= s; return s; }
        begun = true;
        return in.skip(Math.min(n, MAX_SKIP));
    }

    /** Unknown until reading begins: the web view takes this for the size of the whole file and refuses a range beyond it. */
    @Override public int available() { return begun ? READ_SIZE : 0; }
    @Override public boolean markSupported() { return false; }
}
