// Ad-hoc подпись для macOS. Без неё Apple Silicon считает скачанное приложение «повреждённым».
// Это не Developer ID: macOS всё равно спросит разрешение (Конфиденциальность и безопасность → Open Anyway).
const { execFileSync } = require('child_process');
const path = require('path');

exports.default = async (context) => {
  if (context.electronPlatformName !== 'darwin') return;
  const app = path.join(context.appOutDir, context.packager.appInfo.productFilename + '.app');
  execFileSync('codesign', ['--force', '--deep', '--sign', '-', app], { stdio: 'inherit' });
  // битая подпись должна ронять сборку, а не уезжать пользователям
  execFileSync('codesign', ['--verify', '--deep', '--strict', '--verbose=2', app], { stdio: 'inherit' });
};
