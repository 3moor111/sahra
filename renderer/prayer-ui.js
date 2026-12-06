/* Prayer breaks in the app (times from prayer.js, window.SahraPrayer).
 * The host's app (or someone watching alone) watches the clock for the host's city: 2 minutes before the
 * adhan everyone gets a heads-up; at the adhan the film pauses for the whole room and a prayer card covers
 * it. A live channel cannot wait, so it is muted under the card instead. The host presses play to go on.
 * Guests never compute times: they show what the room server relays ('prayer' messages). */
const Prayer = {
  card: null, // the break on screen: { name, at, city, tz }
  muted: false, // a live channel muted under the card
  roomMode: null, // what the room server says: { city } or null
  timer: null,

  METHOD_LABELS: {
    en: { MuslimWorldLeague: 'Muslim World League', Egyptian: 'Egyptian General Authority', UmmAlQura: 'Umm al-Qura (Makkah)', Dubai: 'Dubai', Kuwait: 'Kuwait', Qatar: 'Qatar', Karachi: 'Karachi', Turkey: 'Diyanet (Turkey)', Tehran: 'Tehran', Singapore: 'Singapore, Malaysia, Indonesia', NorthAmerica: 'ISNA (North America)', MoonsightingCommittee: 'Moonsighting Committee', Morocco: 'Morocco (Ministry of Habous)' },
    ar: { MuslimWorldLeague: 'رابطة العالم الإسلامي', Egyptian: 'الهيئة المصرية العامة للمساحة', UmmAlQura: 'أم القرى (مكة)', Dubai: 'دبي', Kuwait: 'الكويت', Qatar: 'قطر', Karachi: 'كراتشي', Turkey: 'رئاسة الشؤون الدينية (تركيا)', Tehran: 'طهران', Singapore: 'سنغافورة وماليزيا وإندونيسيا', NorthAmerica: 'أمريكا الشمالية (ISNA)', MoonsightingCommittee: 'لجنة رؤية الهلال', Morocco: 'المغرب (وزارة الأوقاف)' },
  },

  get lang() { return settings.get().lang === 'ar' ? 'ar' : 'en'; },
  get on() { return !!settings.get().prayerBreak; },
  get cityId() {
    const s = settings.get().prayerCity;
    return s && SahraPrayer.CITIES.some((c) => c.id === s) ? s : SahraPrayer.cityFromTz(Intl.DateTimeFormat().resolvedOptions().timeZone);
  },
  /** '' in settings means "follow the city's country". */
  get method() { return settings.get().prayerMethod || SahraPrayer.methodFor(SahraPrayer.city(this.cityId).cc); },
  get cityLabel() { return SahraPrayer.cityName(this.cityId, this.lang); },
  /** Whether this app decides breaks: the host in a room, or someone watching alone. */
  get deciding() { return Room.inRoom ? Room.isHost : !!Player.source; },

  init() {
    this.bindSettings();
    $('#prayerOn').addEventListener('change', (e) => this.setOn(e.target.checked));
    this.timer = setInterval(() => this.tick(), 20000);
    this.tick();
  },

  setOn(on) {
    settings.set({ prayerBreak: !!on });
    $('#setPrayer').checked = !!on;
    $('#prayerOn').checked = !!on;
    this.syncMode();
    this.renderToday();
    RoomUI.render();
  },

  // ---------- Settings ----------
  bindSettings() {
    const citySel = $('#setPrayerCity'), methodSel = $('#setPrayerMethod');
    $('#setPrayer').checked = this.on;
    $('#setPrayer').addEventListener('change', (e) => this.setOn(e.target.checked));
    citySel.addEventListener('change', () => { settings.set({ prayerCity: citySel.value }); this.fillSettings(); this.syncMode(); RoomUI.render(); });
    methodSel.addEventListener('change', () => { settings.set({ prayerMethod: methodSel.value }); this.renderToday(); });
    this.fillSettings();
  },

  /** City and method lists in the person's language (again after a language change). */
  fillSettings() {
    const lang = this.lang, citySel = $('#setPrayerCity'), methodSel = $('#setPrayerMethod');
    citySel.innerHTML = '';
    for (const c of SahraPrayer.CITIES) citySel.append(el('option', { value: c.id }, lang === 'ar' ? c.ar : c.en));
    citySel.value = this.cityId;
    const labels = this.METHOD_LABELS[lang];
    const auto = SahraPrayer.methodFor(SahraPrayer.city(this.cityId).cc);
    methodSel.innerHTML = '';
    methodSel.append(el('option', { value: '' }, t('prayer.auto', { m: labels[auto] })));
    for (const m of SahraPrayer.METHODS) methodSel.append(el('option', { value: m }, labels[m]));
    methodSel.value = settings.get().prayerMethod || '';
    this.renderToday();
  },

  /** Today's five times in the chosen city, the next one marked: the host can check them against the mosque. */
  renderToday() {
    const box = $('#prayerToday');
    if (!box) return;
    const now = Date.now();
    const times = SahraPrayer.timesFor(this.cityId, new Date(), this.method);
    const next = SahraPrayer.NAMES.find((n) => times[n].getTime() > now);
    box.innerHTML = '';
    for (const n of SahraPrayer.NAMES) {
      box.append(el('div', { class: 'pt' + (n === next ? ' next' : '') }, el('span', {}, SahraPrayer.prayerName(n, this.lang)), el('b', {}, this.fmt(times[n].getTime(), SahraPrayer.city(this.cityId).tz))));
    }
  },

  fmt(at, tz) {
    try { return new Date(at).toLocaleTimeString(this.lang === 'ar' ? 'ar-EG' : 'en-US', { timeZone: tz || undefined, hour: 'numeric', minute: '2-digit' }); }
    catch { return new Date(at).toLocaleTimeString(); }
  },

  // ---------- The clock ----------
  fired() {
    try { return new Set(JSON.parse(localStorage.getItem('sahra.prayerFired') || '[]')); } catch { return new Set(); }
  },
  remember(key) {
    const keys = [...this.fired(), key].slice(-30);
    try { localStorage.setItem('sahra.prayerFired', JSON.stringify(keys)); } catch {}
  },

  tick() {
    this.syncMode();
    if ($('#s-settings')?.classList.contains('active')) this.renderToday();
    if (!this.on || !this.deciding) return;
    const city = SahraPrayer.city(this.cityId);
    const ev = SahraPrayer.dueEvent(SahraPrayer.around(city.id, new Date(), this.method), Date.now(), this.fired());
    if (!ev) return;
    this.remember(ev.key);
    if (ev.phase === 'soon') this.soon(ev);
    else this.start(ev);
  },

  /** Room server knows whether this host has breaks on (guests see it in the room card). */
  syncMode() {
    if (!Room.inRoom || !Room.isHost || !Room.has('prayer')) return;
    const want = this.on ? this.cityLabel : null;
    if ((this.roomMode?.city ?? null) === want) return;
    this.roomMode = want ? { city: want } : null; // until the server confirms; stops repeats
    Room.send({ type: 'prayer', phase: 'mode', on: !!want, city: want || '' });
  },

  soon(ev) {
    const p = SahraPrayer.prayerName(ev.name, this.lang);
    toast(t('prayer.soon', { p, c: this.cityLabel }), 6000);
    if (Room.inRoom) {
      RoomUI.system(t('prayer.soon', { p, c: this.cityLabel }));
      if (Room.has('prayer')) Room.send({ type: 'prayer', phase: 'soon', name: ev.name, at: ev.at, city: this.cityLabel, tz: SahraPrayer.city(this.cityId).tz });
    }
  },

  /** At the adhan: pause the film for everyone (or mute a live channel), show the card, tell the room. */
  start(ev) {
    const brk = { name: ev.name, at: ev.at, city: this.cityLabel, tz: SahraPrayer.city(this.cityId).tz };
    const a = Player.adapter, st = a?.state?.();
    if (a && st && !st.live && !st.paused) {
      a.apply({ paused: true, time: st.time });
      if (Room.inRoom && Player.kind !== 'stream' && Player.kind !== 'screen')
        Room.send({ type: 'sync', action: 'pause', paused: true, time: st.time, rate: Room.baseRate(st), at: Room.serverNow() });
    }
    this.show(brk, true);
    if (Room.inRoom) {
      RoomUI.system(t('prayer.started', { p: SahraPrayer.prayerName(ev.name, this.lang), c: brk.city }));
      if (Room.has('prayer')) Room.send({ type: 'prayer', phase: 'break', ...brk });
    }
  },

  /** The host's Resume button: play for everyone and close the card. */
  resume() {
    const a = Player.adapter, st = a?.state?.();
    this.close();
    if (a && st && !st.live) {
      a.apply({ paused: false, time: st.time });
      if (Room.inRoom && Player.kind !== 'stream' && Player.kind !== 'screen')
        Room.send({ type: 'sync', action: 'play', paused: false, time: st.time, rate: Room.baseRate(st), at: Room.serverNow() });
    }
    if (Room.inRoom && Room.has('prayer')) Room.send({ type: 'prayer', phase: 'end' });
  },

  // ---------- From the room ----------
  onJoined(msg) {
    this.roomMode = msg.prayerMode || null;
    if (msg.prayer) this.show(msg.prayer, false);
    else this.close();
    this.syncMode();
  },
  onSettings(msg) {
    if ('prayerMode' in msg) this.roomMode = msg.prayerMode || null;
    this.syncMode();
  },
  onMessage(msg) {
    const p = SahraPrayer.prayerName(msg.name, this.lang);
    if (msg.phase === 'soon') { toast(t('prayer.soon', { p, c: msg.city }), 6000); RoomUI.system(t('prayer.soon', { p, c: msg.city })); }
    else if (msg.phase === 'break') { this.show(msg, false); RoomUI.system(t('prayer.started', { p, c: msg.city })); }
    else if (msg.phase === 'end') this.close();
  },
  onLeft() { this.roomMode = null; this.close(); },

  // ---------- The card ----------
  /** `mine`: this app called the break (it can resume); otherwise only the host (or a guest with control) can. */
  show(brk, mine) {
    this.card = brk;
    const st = Player.adapter?.state?.();
    if (st?.live && !this.muted) { this.muted = true; Player.prayerMute = true; Player.setDuck(Player.duckF, 0.6); }
    $('#prayerCard')?.remove();
    const canResume = mine || (Room.inRoom ? Room.isHost : true);
    const card = el('div', { id: 'prayerCard', class: 'prayer-card', role: 'dialog', 'aria-live': 'assertive', 'aria-label': t('prayer.break') },
      el('div', { class: 'pc-inner' },
        el('div', { class: 'pc-moon', 'aria-hidden': 'true' }),
        el('span', { class: 'micro' }, t('prayer.break')),
        el('h2', {}, SahraPrayer.prayerName(brk.name, this.lang)),
        el('p', { class: 'pc-when' }, t('prayer.at', { time: this.fmt(brk.at, brk.tz), city: brk.city || '' })),
        el('p', { class: 'muted' }, t(canResume ? 'prayer.waitYou' : 'prayer.waitHost')),
        canResume ? el('button', { class: 'btn btn-primary', type: 'button', onclick: () => this.resume() }, icon('i-play'), el('span', {}, t('prayer.resume'))) : null));
    $('#s-player .player').append(card);
    if (App.screen !== 'player' && Player.source) toast(t('prayer.started', { p: SahraPrayer.prayerName(brk.name, this.lang), c: brk.city || '' }), 6000);
  },

  close() {
    this.card = null;
    $('#prayerCard')?.remove();
    if (this.muted) { this.muted = false; Player.prayerMute = false; Player.setDuck(Player.duckF, 0.6); }
  },

  /** For trying it out from the developer console: Prayer.debugBreak('maghrib'). */
  debugBreak(name = 'maghrib') { this.start({ name, at: Date.now() }); },
};
