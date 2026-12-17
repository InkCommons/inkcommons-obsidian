// The Obsidian review's stylesheet checks. Run from the repository root: `npm run review`.
// The review compares features with the browser of the declared minAppVersion. These
// browsers approximate the Electron runtime the review reports ("Obsidian 1.6.5").
export default {
  plugins: ['stylelint-no-unsupported-browser-features'],
  rules: {
    'plugin/no-unsupported-browser-features': [true, { browsers: ['chrome 124'], severity: 'error' }],
    'declaration-block-no-duplicate-properties': true,
    'declaration-no-important': true,
    'selector-pseudo-class-disallowed-list': [['has'], { message: 'Avoid :has: it can cause broad selector invalidation.' }],
  },
};
