const path = require('node:path');
const { defineConfig } = require('wxt');

const fromRoot = (...segments) => path.resolve(__dirname, ...segments);

module.exports = defineConfig({
  srcDir: '.',
  entrypointsDir: 'entrypoints',
  publicDir: '.generated-public',
  outDir: 'dist/extension',
  outDirTemplate: '{{browser}}-mv{{manifestVersion}}{{modeSuffix}}',
  manifestVersion: 3,
  manifest: {
    name: '__MSG_appName__',
    short_name: '__MSG_appShortName__',
    description: '__MSG_appDescription__',
    default_locale: 'en_GB',
    browser_specific_settings: {
      gecko: {
        id: 'nightlytab@starlessnight13.github.io',
        data_collection_permissions: {
          required: ['none']
        }
      }
    },
    icons: {
      16: 'icon/icon-16.png',
      48: 'icon/icon-48.png',
      128: 'icon/icon-128.png',
      512: 'icon/icon-512.png'
    }
  },
  hooks: {
    'build:publicAssets': (_wxt, assets) => {
      assets.push(
        { absoluteSrc: fromRoot('license'), relativeDest: 'LICENSE.txt' },
        { absoluteSrc: fromRoot('NOTICE.md'), relativeDest: 'NOTICE.md' },
        { absoluteSrc: fromRoot('node_modules/lucide-static/LICENSE'), relativeDest: 'licenses/lucide.txt' },
        { absoluteSrc: fromRoot('node_modules/simple-icons/LICENSE.md'), relativeDest: 'licenses/simple-icons-license.md' },
        { absoluteSrc: fromRoot('node_modules/simple-icons/DISCLAIMER.md'), relativeDest: 'licenses/simple-icons-disclaimer.md' }
      );
    }
  },
  zip: {
    artifactTemplate: 'NightlyTab_{{version}}.zip',
    zipSources: false
  }
});
