# Vendored libraries

`three-orbit.min.js` is a minified ES-module bundle of only the parts of
[three.js](https://threejs.org) r187 (MIT licence, notice kept in the file)
that `assets/js/orbit-map.js` uses. It is loaded lazily, only when the
Vision section's map scrolls near.

To rebuild it after changing which classes `orbit-map.js` uses:

```sh
npm i three@0.187.0 esbuild
# entry.js: export { WebGLRenderer, Scene, ... } from 'three';
npx esbuild entry.js --bundle --minify --format=esm --legal-comments=inline --outfile=three-orbit.min.js
```
