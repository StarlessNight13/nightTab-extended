const path = require('node:path');

const projectRoot = __dirname;

module.exports = {
  root: path.join(projectRoot, 'src'),
  publicDir: path.join(projectRoot, '.generated-public'),
  base: './',
  server: {
    host: '0.0.0.0'
  },
  build: {
    outDir: path.join(projectRoot, 'dist', 'web'),
    emptyOutDir: true
  }
};
