// electron-builder afterSign hook: VMP signing on Windows, after Sahra.exe's icon and version info are
// written (see vmp-sign.js for why the order matters).
exports.default = require('./vmp-sign').afterSign;
