// The Obsidian review's stylesheet checks. Run from the repository root: `npm run review`.
// The review compares features with the Chromium of an Obsidian release and names that
// release in its findings: "is only partially supported by Obsidian 1.11.4". Obsidian 1.11.4
// runs on Electron 39, that is Chromium 142. run.mjs prints the findings with the review's label.
export const obsidian = { chrome: 142, label: 'Obsidian 1.11.4' };

export default {
  plugins: ['stylelint-no-unsupported-browser-features'],
  rules: {
    'plugin/no-unsupported-browser-features': [true, { browsers: [`chrome ${obsidian.chrome}`], severity: 'error' }],
    'declaration-block-no-duplicate-properties': true,
    'declaration-no-important': true,
    'selector-pseudo-class-disallowed-list': [['has'], { message: 'Avoid :has — it can cause significant performance issues due to broad selector invalidation' }],
  },
};
