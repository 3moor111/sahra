// electron-builder hooks that give the packaged app castlabs' VMP signature, which Widevine needs before
// Netflix, Prime Video, Disney+ and other streaming sites will play protected video in a release build.
//
// When it runs matters: the signature covers the exact bytes of the executable, so nothing may touch it afterwards.
//  - Windows: electron-builder rewrites Sahra.exe (icon, version info) in its signing step, which comes AFTER
//    afterPack. Signed in afterPack, the VMP signature was broken by that rewrite, and Prime Video refused
//    the licence ("Denied.UnsupportedCdmVersion": an untrusted device). So Windows signs in afterSign.
//  - macOS: castlabs requires VMP signing before Apple code signing, so it stays in afterPack.
//
// One-time setup on the build machine (free castlabs EVS account):
//   python -m pip install --upgrade castlabs-evs
//   python -m castlabs_evs.account signup      (or: reauth, on a new machine)
//
// Without that setup the build still finishes but prints a warning, and protected video will not play
// in that build. Set SAHRA_REQUIRE_VMP=1 to make the build fail instead (recommended for releases).
const { execFileSync } = require('child_process');
const path = require('path');

const PYTHON = process.env.PYTHON || (process.platform === 'win32' ? 'python' : 'python3');
// castlabs' tool prints characters such as → that the Windows console codepage cannot encode, which crashes it.
const PY_ENV = { ...process.env, PYTHONIOENCODING: 'utf-8', PYTHONUTF8: '1' };

async function vmpSign(context) {
  const { appOutDir, electronPlatformName } = context;
  if (!['win32', 'darwin'].includes(electronPlatformName)) return;
  // castlabs' tool takes the folder that holds the app (Sahra.exe on Windows, Sahra.app on macOS) and finds the
  // executable itself. On macOS this runs before Apple code signing, as castlabs requires.
  const target = appOutDir;
  try {
    // The upload is ~240 MB. On a slow connection the default 50 MB parts hit the 300 s per-part timeout and the
    // whole upload fails, so compress it, send smaller parts, retry more and allow longer per part.
    execFileSync(PYTHON, ['-m', 'castlabs_evs.vmp', 'sign-pkg', '-z',
      '--multipart-part-size', '20', '--multipart-retries', '8', '--upload-timeout', '900',
      target], { stdio: 'inherit', env: PY_ENV });
    execFileSync(PYTHON, ['-m', 'castlabs_evs.vmp', 'verify-pkg', target], { stdio: 'inherit', env: PY_ENV });
    console.log('  • VMP signed for Widevine:', target);
  } catch (e) {
    const msg = 'VMP signing skipped: protected video (Netflix, Disney+…) will not play in this build. '
      + 'Set up castlabs EVS once: "python -m pip install castlabs-evs" then "python -m castlabs_evs.account signup".';
    if (process.env.SAHRA_REQUIRE_VMP === '1') throw new Error(msg);
    console.warn('\n  ⚠ ' + msg + '\n');
  }
}

// afterPack: macOS only (before Apple code signing).
exports.default = async (context) => { if (context.electronPlatformName === 'darwin') await vmpSign(context); };
// afterSign (build/vmp-sign-win.js): Windows, once electron-builder has finished editing the executable.
exports.afterSign = async (context) => { if (context.electronPlatformName === 'win32') await vmpSign(context); };
