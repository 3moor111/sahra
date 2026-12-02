// electron-builder afterPack hook: gives the packaged app castlabs' VMP signature, which Widevine
// needs before Netflix, Disney+ and other streaming sites will play protected video in a release build.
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

exports.default = async function vmpSign(context) {
  const { appOutDir, electronPlatformName } = context;
  if (!['win32', 'darwin'].includes(electronPlatformName)) return;
  // On macOS the signature goes on the .app bundle, before Apple code signing (which runs after this hook).
  const target = electronPlatformName === 'darwin'
    ? path.join(appOutDir, `${context.packager.appInfo.productFilename}.app`)
    : appOutDir;
  try {
    execFileSync(PYTHON, ['-m', 'castlabs_evs.vmp', 'sign-pkg', target], { stdio: 'inherit' });
    execFileSync(PYTHON, ['-m', 'castlabs_evs.vmp', 'verify-pkg', target], { stdio: 'inherit' });
    console.log('  • VMP signed for Widevine:', target);
  } catch (e) {
    const msg = 'VMP signing skipped: protected video (Netflix, Disney+…) will not play in this build. '
      + 'Set up castlabs EVS once: "python -m pip install castlabs-evs" then "python -m castlabs_evs.account signup".';
    if (process.env.SAHRA_REQUIRE_VMP === '1') throw new Error(msg);
    console.warn('\n  ⚠ ' + msg + '\n');
  }
};
