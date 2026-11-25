# TTG public demo

This static site contains TTG's homepage and fictional parent, trainer, and player previews. It uses the existing gold player card, logo, silhouette, attribute bars, medals, rewards, and read-only trainer Notes tab.

The public demo has no accounts, backend API, private records, credentials, uploads, or official score acceptance. All profile data is fictional. Missing drill targets remain unset. This site is authorized for public client review; the functional local application remains separate.

Source screens are copied from `../ttg-progression` using its `scripts/prepare-hosted-demo.mjs` script. Run that script before publishing later visual edits. The explicit file list excludes private application code and runtime data. Preserve this site's `.openai/hosting.json` identity and publish updates through the Sites source and deployment workflow.

Install dependencies with the Sites install helper, then build with its build helper. Next.js exports the complete site into `out/`, including all nine fictional player routes. The hosting manifest publishes only that directory.
