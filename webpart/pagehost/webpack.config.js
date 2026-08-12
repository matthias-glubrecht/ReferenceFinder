const path = require('path');
const webpack = require('webpack');

const wurzel = path.resolve(__dirname, '..');

module.exports = {
  entry: path.resolve(wurzel, 'temp/pagehost-lib/pagehost/index.js'),

  output: {
    path: path.resolve(wurzel, '../service/package/LAYOUTS/ReferenceFinder'),
    filename: 'reference-finder-page.js'
  },

  resolve: {
    extensions: ['.js'],
    modules: [path.resolve(wurzel, 'node_modules'), 'node_modules'],
    alias: {
      // Im Web Part loest die SPFx-Werkzeugkette dieses Modul auf; hier wird die deutsche
      // Sprachdatei direkt eingebunden. Sie ist ein AMD-Modul, das webpack von sich aus versteht.
      ReferenceFinderWebPartStrings: path.resolve(
        wurzel, 'src/webparts/referenceFinder/loc/de-de.js')
    }
  },

  plugins: [
    // Die Klassennamen stehen bereits in der erzeugten *.module.scss.js; das zugehoerige
    // Stylesheet liefert die ASPX-Seite als eigene Datei aus.
    new webpack.NormalModuleReplacementPlugin(
      /\.module\.css$/, path.resolve(__dirname, 'empty-css.js'))
  ]
};
