'use strict';

const build = require('@microsoft/sp-build-web');

build.addSuppression(`Warning - [sass] The local CSS class 'ms-Grid' is not camelCase and will not be type-safe.`);

if (process.argv.indexOf('--sbom') !== -1) {
  const path = require('path');
  const sbomTools = process.env.SPFX_SBOM_TOOLS || path.resolve(__dirname, '..', 'SpfxSbomTools');
  require(path.join(sbomTools, 'Configure-Sbom'))(build);
}

build.initialize(require('gulp'));
