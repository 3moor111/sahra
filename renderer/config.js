/* Supabase project for accounts, friends, presence and watch history.
 * The publishable key is browser-safe; access is controlled by row-level security (supabase/schema.sql). */
window.SAHRA_CONFIG = {
  // YouTube account sign-in: Google OAuth clients from the Google Cloud console (YouTube Data API v3).
  // "Desktop app" client for Windows/Mac, "TVs and Limited Input devices" client for Android and TV.
  // Installed-app client secrets are not confidential (Google's own guidance); they identify the app.
  youtube: {
    desktop: { clientId: '', clientSecret: '' },
    tv: { clientId: '', clientSecret: '' },
  },
  supabaseUrl: 'https://erqqgeuiyqtvuynozrvn.supabase.co',
  supabaseAnonKey: 'sb_publishable_ZXAR54oZoKVKZFLGVmTDEw_4ISUCQGC',
};
