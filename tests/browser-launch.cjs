const { chromium } = require('playwright');
const { existsSync } = require('node:fs');

module.exports = () => {
  const executablePath =
    process.env.CHROMIUM_PATH ||
    (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined);
  return chromium.launch({ executablePath, headless: true, args: ['--no-sandbox'] });
};
