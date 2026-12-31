// Sahra's front door on Cloudflare. Some home and mobile networks cannot reach Render's addresses at all, so the
// app talks to this Worker and the Worker talks to the room server. Pages, TMDB and the room WebSocket all pass through.
const ORIGIN = 'https://sahra-rooms.onrender.com';

export default {
  fetch(request, env) {
    const url = new URL(request.url);
    const target = new URL(url.pathname + url.search, (env && env.ORIGIN) || ORIGIN);
    const forward = new Request(target, request);
    // The room server sees Cloudflare's address for every visitor, so say who is really asking.
    forward.headers.set('x-sahra-ip', request.headers.get('cf-connecting-ip') || '');
    return fetch(forward, { redirect: 'manual' });
  },
};
