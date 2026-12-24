## [2.17.11](https://github.com/maxgfr/omnilingo/compare/v2.17.10...v2.17.11) (2026-12-24)


### Bug Fixes

* **ai:** look for the Claude and Codex CLIs in ~/.local/bin ([9aa3e44](https://github.com/maxgfr/omnilingo/commit/9aa3e4493cb0601aa508defc7b80737c25acf9a4))
* **conjugation:** ask before replacing a verb already saved ([7cb30b6](https://github.com/maxgfr/omnilingo/commit/7cb30b6f084dda9c788802caa2b49911e16c8820))
* **conversation:** keep an evaluation in progress when the page is left ([70ad822](https://github.com/maxgfr/omnilingo/commit/70ad8223fab96d63a2fb5347091e3ba7eb15182f))

## [2.17.10](https://github.com/maxgfr/omnilingo/compare/v2.17.9...v2.17.10) (2026-12-24)


### Bug Fixes

* **conjugation:** accept each form when only one word of the answer has several ([394b17d](https://github.com/maxgfr/omnilingo/commit/394b17d1c9f0bcaa582f3fd6096f7ae311fe15d0))
* **conjugation:** take what is in parentheses in a form as optional ([b40973a](https://github.com/maxgfr/omnilingo/commit/b40973ae9e66c03613d1bf01234764ce34fd85cd))
* **conversation:** do not export while an answer is being written ([3b72753](https://github.com/maxgfr/omnilingo/commit/3b727532bd40d6248f0aa70dbb24249648d109d0))
* **conversation:** say on the evaluation too that the end was not saved ([a63f29d](https://github.com/maxgfr/omnilingo/commit/a63f29d2d89d4ed3d4c4403b260f8ecb04d3e23f))
* **db:** keep the copy of the data when the app is opened twice during an update ([b1a48f3](https://github.com/maxgfr/omnilingo/commit/b1a48f3dabc6198581d89612b3c356c2e847af4e))
* **grammar:** do not go on with the questions asked about another lesson ([674608f](https://github.com/maxgfr/omnilingo/commit/674608f561c39b9bee4525d4a30fe2ca2029536e))
* **grammar:** start the exercises of a new lesson unanswered ([bff54ac](https://github.com/maxgfr/omnilingo/commit/bff54acaa8d6f6ac3dfdc7a9644725a7a78ef6ae))
* **settings:** do not offer a key to another provider by way of a local one ([3e33c5b](https://github.com/maxgfr/omnilingo/commit/3e33c5b07bd3f672225bb9fa9a5a832e69282a3e))
* **tools:** do not show the previous answer under a new question ([25b673a](https://github.com/maxgfr/omnilingo/commit/25b673aa05f4a5dcc72fe9f30804dde6130b4750))

## [2.17.9](https://github.com/maxgfr/omnilingo/compare/v2.17.8...v2.17.9) (2026-12-23)


### Bug Fixes

* **ci:** never cancel a release while its installers are being built ([9906795](https://github.com/maxgfr/omnilingo/commit/9906795bb11897ab57750731850b9e3ab99a03b2))

## [2.17.8](https://github.com/maxgfr/omnilingo/compare/v2.17.7...v2.17.8) (2026-12-23)


### Bug Fixes

* **ai:** ask Codex for the chosen model ([ff24def](https://github.com/maxgfr/omnilingo/commit/ff24defbaf524682921ea7d0961f81cc320d163c))
* **ai:** make Codex, custom servers and newer models answer ([63e34b9](https://github.com/maxgfr/omnilingo/commit/63e34b9b4891cd9fe5b169973aa870518cb47f3c))
* **conjugation:** accept any form of a verb that has several ([e31fc24](https://github.com/maxgfr/omnilingo/commit/e31fc24ae689245a9ede9f5f50aa6a26d50008c9))
* **conversation:** do not start without a language pair ([3a2b516](https://github.com/maxgfr/omnilingo/commit/3a2b5162baf8fa25f862fb0e20e18a8a2b25edc5))
* **conversation:** give access to every saved conversation ([1043e10](https://github.com/maxgfr/omnilingo/commit/1043e10014b357d6cd927208c359957875a1abdc))
* **conversation:** save as it goes, and never block after Stop ([da77644](https://github.com/maxgfr/omnilingo/commit/da776441b08401862445fb2778702956802f143f))
* **corrector:** do not call faultless a text without its corrections ([e0fe6f1](https://github.com/maxgfr/omnilingo/commit/e0fe6f113c172b14ef647cebb9cfb616c0d6149f))
* **db:** never leave the database half-written ([ef8c147](https://github.com/maxgfr/omnilingo/commit/ef8c147a28dc6cba4f2578e7a01d2888f8da0595))
* **dictionary:** never replace a saved entry without asking ([592fef1](https://github.com/maxgfr/omnilingo/commit/592fef1a5219ecf2bd0a7b473770a566e34d6ccb))
* **grammar:** delete a lesson completed in an earlier version ([0a445af](https://github.com/maxgfr/omnilingo/commit/0a445afac9c69e3db9f0b7545bb0ac8211c5817b))
* **grammar:** keep a lesson when the page is left and opened again ([fc36e29](https://github.com/maxgfr/omnilingo/commit/fc36e29bb920d2877fd5db3bd7dbd1bc932b93ac))
* **grammar:** keep the right option of a multiple choice question ([27b537d](https://github.com/maxgfr/omnilingo/commit/27b537d6395c009dc2501f1e77104c00cc261a84))
* **mcp:** keep the optional bridge on this machine ([c8bbf01](https://github.com/maxgfr/omnilingo/commit/c8bbf01d1f5c93670684437edbead6fea206cf8f))
* **settings:** delete everything, and say what could not be ([e19c6d1](https://github.com/maxgfr/omnilingo/commit/e19c6d15a5ba37637367cc0f61844988f9e0e3ea))
* **settings:** never erase a saved key or a language pair by accident ([a2f6ce2](https://github.com/maxgfr/omnilingo/commit/a2f6ce2849ed8fb85f10e05b9fd0201e0445814c))
* **study:** check what the AI answers and say when it did not ([62434d2](https://github.com/maxgfr/omnilingo/commit/62434d2e57e82c2060b69c287ea1cda9cb1f4ad7))
* **tools:** keep recent searches that differ by their case ([c0366aa](https://github.com/maxgfr/omnilingo/commit/c0366aaaa1ef436c9fb76c8d8cd0a6158f27e38e))
* **ui:** say that the data could not be read instead of showing an empty app ([5409c00](https://github.com/maxgfr/omnilingo/commit/5409c00a59478bfa1e8017b83a91ae8b961d13f6))
* **update:** keep a copy of the data before an update removes it ([6d8b80e](https://github.com/maxgfr/omnilingo/commit/6d8b80e8e8f038d7332dc4e8a15d74b095f2c63d))

## [2.17.7](https://github.com/maxgfr/omnilingo/compare/v2.17.6...v2.17.7) (2026-12-23)


### Bug Fixes

* **deps:** update pqbox to 1.4.2 ([954cad3](https://github.com/maxgfr/omnilingo/commit/954cad32cbcc7298536deb48d2770c56ebbaf647))
* **deps:** update semver ([ab8fab0](https://github.com/maxgfr/omnilingo/commit/ab8fab0e28910deb2972a08c3df98bef6c82adb1))

## [2.17.6](https://github.com/maxgfr/omnilingo/compare/v2.17.5...v2.17.6) (2026-12-07)


### Bug Fixes

* **deps:** update serde_json to 1.0.157 for RustSec advisories ([62f5b6d](https://github.com/maxgfr/omnilingo/commit/62f5b6dacab262078195762a4addb8ad13df0511))

## [2.17.5](https://github.com/maxgfr/omnilingo/compare/v2.17.4...v2.17.5) (2026-12-07)


### Bug Fixes

* update shared crypto and LLM dependencies ([825c9a5](https://github.com/maxgfr/omnilingo/commit/825c9a5930842e958f18dd9bbb6282fbc56ad9fb))

## [2.17.4](https://github.com/maxgfr/omnilingo/compare/v2.17.3...v2.17.4) (2026-12-06)


### Bug Fixes

* **ci:** pin PQBox policy at its merged main commit ([77e7ad5](https://github.com/maxgfr/omnilingo/commit/77e7ad569e0c0e2132ee3813517d17f4828dcfdb))
* **security:** align application cryptography with pqbox ([23b2948](https://github.com/maxgfr/omnilingo/commit/23b2948c3ab8b0c126d2a48d2bf507df99de26c6))
* **security:** update SQLite and vulnerable dependencies ([aacf47f](https://github.com/maxgfr/omnilingo/commit/aacf47f5cdf004e58b76525e2878c77c522778c6))

## [2.17.3](https://github.com/maxgfr/omnilingo/compare/v2.17.2...v2.17.3) (2026-10-23)


### Bug Fixes

* **deps:** bump tokio to 1.54.1 for RUSTSEC-2026-0384 ([#27](https://github.com/maxgfr/omnilingo/issues/27)) ([646d099](https://github.com/maxgfr/omnilingo/commit/646d099092ab46f6ad0ff8eca942818a50d89402))

## [2.17.2](https://github.com/maxgfr/omnilingo/compare/v2.17.1...v2.17.2) (2026-10-20)


### Bug Fixes

* **deps:** align tauri npm packages with rust crates ([#25](https://github.com/maxgfr/omnilingo/issues/25)) ([b1d7581](https://github.com/maxgfr/omnilingo/commit/b1d7581e09d280ea145e7cd48247cccb3653e58f))

## [2.17.1](https://github.com/maxgfr/omnilingo/compare/v2.17.0...v2.17.1) (2026-10-20)


### Bug Fixes

* **deps:** update dependencies with security advisories ([#24](https://github.com/maxgfr/omnilingo/issues/24)) ([fdc1ec8](https://github.com/maxgfr/omnilingo/commit/fdc1ec8c3326cee746807caed9e7cf16340f30ac))

# [2.17.0](https://github.com/maxgfr/omnilingo/compare/v2.16.2...v2.17.0) (2026-04-11)


### Features

* add saved dictionary entries ([6b47310](https://github.com/maxgfr/omnilingo/commit/6b473107d522ae54e110f4f77c94ae8a7e80a9e6))

## [2.16.2](https://github.com/maxgfr/omnilingo/compare/v2.16.1...v2.16.2) (2026-04-11)


### Bug Fixes

* remove FreeDict and local dictionary infrastructure ([a786bfc](https://github.com/maxgfr/omnilingo/commit/a786bfc267bab1c0ed166afcd13d82f7389b8a7d))

## [2.16.1](https://github.com/maxgfr/omnilingo/compare/v2.16.0...v2.16.1) (2026-04-10)


### Bug Fixes

* remove grammar SRS and completion tracking ([00e98ec](https://github.com/maxgfr/omnilingo/commit/00e98ecd4d41468efde21865fd59bed2dab0922f))

# [2.16.0](https://github.com/maxgfr/omnilingo/compare/v2.15.0...v2.16.0) (2026-04-10)


### Features

* improve dictionary search with stop words and multi-token matching ([7a8ecc9](https://github.com/maxgfr/omnilingo/commit/7a8ecc9dde1c5840b83b9fbd005e6ba2314296e4))

# [2.15.0](https://github.com/maxgfr/omnilingo/compare/v2.14.4...v2.15.0) (2026-04-10)


### Features

* add dark mode styling and fix database persistence location ([366dc0d](https://github.com/maxgfr/omnilingo/commit/366dc0d266245fa06ce3bd2cc88c7733ddfaf1e2))

## [2.14.4](https://github.com/maxgfr/omnilingo/compare/v2.14.3...v2.14.4) (2026-04-10)


### Bug Fixes

* embed FreeDict catalog at compile time ([90953e2](https://github.com/maxgfr/omnilingo/commit/90953e2dd957c7afdf252cbfefd6edeae7e576e7))

## [2.14.3](https://github.com/maxgfr/omnilingo/compare/v2.14.2...v2.14.3) (2026-04-10)


### Bug Fixes

* version ([602e243](https://github.com/maxgfr/omnilingo/commit/602e243c24d6ad8110341d3e10545d86e9de6a00))

## [2.14.2](https://github.com/maxgfr/omnilingo/compare/v2.14.1...v2.14.2) (2026-04-10)


### Bug Fixes

* Remove TODO.md ([c5d2f49](https://github.com/maxgfr/omnilingo/commit/c5d2f49b018f36f8b85b6150616a388cab2f1efd))

## [2.14.1](https://github.com/maxgfr/omnilingo/compare/v2.14.0...v2.14.1) (2026-04-10)


### Bug Fixes

* Remove search.py script from UI/UX Pro Max project, eliminating the BM25 search engine functionality for style guides. ([2dbaa94](https://github.com/maxgfr/omnilingo/commit/2dbaa94c7a254c608e7ba83caabd75fdd8ac5d68))

# [2.14.0](https://github.com/maxgfr/omnilingo/compare/v2.13.2...v2.14.0) (2026-04-10)


### Bug Fixes

* consolidate state management and remove mobile support ([7f3d2f0](https://github.com/maxgfr/omnilingo/commit/7f3d2f020e1e30b2c5c3470f741fa565ad94925b))
* correct language direction in AI prompts and remove favorites ([977352e](https://github.com/maxgfr/omnilingo/commit/977352eafd2b0369715b0f01a038b5b178abce1c))


### Features

* replace SRS flashcards with favorites lists and enhance tools ([6122359](https://github.com/maxgfr/omnilingo/commit/61223595ee385ff93b11fe188b32e50e3440deac))
* simplify learning features and fix dictionary parsing ([2c09ac8](https://github.com/maxgfr/omnilingo/commit/2c09ac818327b8836e61b75a8ff82ff8bf1cfafe))

## [2.13.2](https://github.com/maxgfr/omnilingo/compare/v2.13.1...v2.13.2) (2026-04-07)


### Bug Fixes

* add zustand state management and improve error handling ([3fe65d5](https://github.com/maxgfr/omnilingo/commit/3fe65d5a4e5e3e332eeaa365780152ccb0203eca))

## [2.13.1](https://github.com/maxgfr/omnilingo/compare/v2.13.0...v2.13.1) (2026-04-07)


### Bug Fixes

* remove STT, stats, and unused UI components ([e8b160e](https://github.com/maxgfr/omnilingo/commit/e8b160eb6f50fb1e4cbd60798d28c0ede843e615))

# [2.13.0](https://github.com/maxgfr/omnilingo/compare/v2.12.1...v2.13.0) (2026-04-05)


### Features

* add persistent chat history and AI content generation ([db6c363](https://github.com/maxgfr/omnilingo/commit/db6c363d9e143f40e0f4e12e00c906aa511b1670))

## [2.12.1](https://github.com/maxgfr/omnilingo/compare/v2.12.0...v2.12.1) (2026-04-01)


### Bug Fixes

* add Reverso-style AI tools and learning features ([2630ffd](https://github.com/maxgfr/omnilingo/commit/2630ffd9a00f1aab04d85751792ac49fc123e65f))

# [2.12.0](https://github.com/maxgfr/omnilingo/compare/v2.11.7...v2.12.0) (2026-03-31)


### Features

* add Reverso-style AI linguistic tools with 10 interconnected features ([3994e93](https://github.com/maxgfr/omnilingo/commit/3994e93fd797bb7d4e9501681faa3581491d41b9))

## [2.11.7](https://github.com/maxgfr/omnilingo/compare/v2.11.6...v2.11.7) (2026-03-31)


### Bug Fixes

* add code-review-expert, sigma, and skill-forge skills ([991f25a](https://github.com/maxgfr/omnilingo/commit/991f25a41c142374700e7bb6cf3fe9479a13c419))
* ds store ([e68423b](https://github.com/maxgfr/omnilingo/commit/e68423bce0dc4ae0c9418656f8649625ac011434))

## [2.11.6](https://github.com/maxgfr/omnilingo/compare/v2.11.5...v2.11.6) (2026-03-30)


### Bug Fixes

* update vulnerable deps (tar, rustls-webpki) and configure cargo audit ([96d7f70](https://github.com/maxgfr/omnilingo/commit/96d7f70db78e3161bb32d22b84bb105773febafa))

## [2.11.5](https://github.com/maxgfr/omnilingo/compare/v2.11.4...v2.11.5) (2026-03-30)


### Bug Fixes

* security hardening, bug fixes, and CI improvements ([42168d1](https://github.com/maxgfr/omnilingo/commit/42168d1007ca4f75cf6c6f6e3a8a03c899854acc))

## [2.11.4](https://github.com/maxgfr/omnilingo/compare/v2.11.3...v2.11.4) (2026-03-22)


### Bug Fixes

* mobile file export, update handler guards, iOS release build ([f7ccdb2](https://github.com/maxgfr/omnilingo/commit/f7ccdb26306cc8a6dcb12b00d00775878b7f0e95))

## [2.11.3](https://github.com/maxgfr/omnilingo/compare/v2.11.2...v2.11.3) (2026-03-22)


### Bug Fixes

* use correct iOS simulator target name (aarch64-sim) ([14543d8](https://github.com/maxgfr/omnilingo/commit/14543d8fd00840be13871dbbf30b9df01524c6c1))

## [2.11.2](https://github.com/maxgfr/omnilingo/compare/v2.11.1...v2.11.2) (2026-03-20)


### Bug Fixes

* build iOS for simulator in CI (no code signing required) ([e9a2547](https://github.com/maxgfr/omnilingo/commit/e9a25476f89ace889b0efa7106c848dfd3305d88))

## [2.11.1](https://github.com/maxgfr/omnilingo/compare/v2.11.0...v2.11.1) (2026-03-20)


### Bug Fixes

* use bunx tauri instead of cargo tauri in mobile CI ([d64666e](https://github.com/maxgfr/omnilingo/commit/d64666efc9a771134ff9d4d4bc38766c70f1fa3d))

# [2.11.0](https://github.com/maxgfr/omnilingo/compare/v2.10.1...v2.11.0) (2026-03-20)


### Features

* add iOS & Android mobile support (Tauri v2) ([547458d](https://github.com/maxgfr/omnilingo/commit/547458d1941d80f1655dbea49e6a043319a89ea4))

## [2.10.1](https://github.com/maxgfr/omnilingo/compare/v2.10.0...v2.10.1) (2026-03-18)


### Bug Fixes

* remove mcp-bridge permission from default capabilities ([fd670e3](https://github.com/maxgfr/omnilingo/commit/fd670e368e311203334810337e24d832c9e02a00))

# [2.10.0](https://github.com/maxgfr/omnilingo/compare/v2.9.0...v2.10.0) (2026-03-18)


### Features

* 52 E2E tests passing, fix Settings pair display order ([14408b0](https://github.com/maxgfr/omnilingo/commit/14408b0ba1d5881d53346f981f5a2b27e540f5a2))

# [2.9.0](https://github.com/maxgfr/omnilingo/compare/v2.8.0...v2.9.0) (2026-03-18)


### Features

* restore all 12 views, add 272 tests across all user journeys ([0c497c6](https://github.com/maxgfr/omnilingo/commit/0c497c6781abdc486e350690842f27305eddee8a))

# [2.8.0](https://github.com/maxgfr/omnilingo/compare/v2.7.1...v2.8.0) (2026-03-18)


### Features

* refactor onboarding with Zod, add 71 tests ([d58831b](https://github.com/maxgfr/omnilingo/commit/d58831b3ad24c0a0bd8056b23aa1f150539ff9e8))

## [2.7.1](https://github.com/maxgfr/omnilingo/compare/v2.7.0...v2.7.1) (2026-03-18)


### Bug Fixes

* onboarding skipping AI/dictionary steps, add MCP bridge ([5b14f1c](https://github.com/maxgfr/omnilingo/commit/5b14f1c8d4a7b736ae6c35eae89aa503d9a7ebe5))

# [2.7.0](https://github.com/maxgfr/omnilingo/compare/v2.6.3...v2.7.0) (2026-03-18)


### Features

* add Zod validation for all backend data ([cc9dff2](https://github.com/maxgfr/omnilingo/commit/cc9dff2b0b3e314000e38657a611819a70f92b42))

## [2.6.3](https://github.com/maxgfr/omnilingo/compare/v2.6.2...v2.6.3) (2026-03-18)


### Bug Fixes

* move useState hook before early returns (Rules of Hooks) ([5ae6af3](https://github.com/maxgfr/omnilingo/commit/5ae6af36ba8529789ddaad16e5f17ac817da6cad))

## [2.6.2](https://github.com/maxgfr/omnilingo/compare/v2.6.1...v2.6.2) (2026-03-18)


### Bug Fixes

* white screen caused by dark_mode type mismatch ([da062c7](https://github.com/maxgfr/omnilingo/commit/da062c7e0041cd5890e8682989096cb3e4b71450))

## [2.6.1](https://github.com/maxgfr/omnilingo/compare/v2.6.0...v2.6.1) (2026-03-18)


### Bug Fixes

* show full dictionary catalog with search, remove AI generator ([783939d](https://github.com/maxgfr/omnilingo/commit/783939dd527ded9a2e6700bfee8ba05b7686ce0d))

# [2.6.0](https://github.com/maxgfr/omnilingo/compare/v2.5.0...v2.6.0) (2026-03-18)


### Features

* remove French locale, default to English, add AI test button ([1dd6707](https://github.com/maxgfr/omnilingo/commit/1dd670721a448af532b473c1473bf28d3a6b2485))

# [2.5.0](https://github.com/maxgfr/omnilingo/compare/v2.4.0...v2.5.0) (2026-03-18)


### Features

* B2 level, AI onboarding, theme selector, GLM coding plan ([9ec7adf](https://github.com/maxgfr/omnilingo/commit/9ec7adf13535a8ce927acada5f4855b3c8387c12))

# [2.4.0](https://github.com/maxgfr/omnilingo/compare/v2.3.1...v2.4.0) (2026-03-18)


### Features

* fix language pair display, add B2 level, AI setup in onboarding ([2515cbd](https://github.com/maxgfr/omnilingo/commit/2515cbd3046d39e7cf4f6c8d6a796b354ac720d4))

## [2.3.1](https://github.com/maxgfr/omnilingo/compare/v2.3.0...v2.3.1) (2026-03-18)


### Bug Fixes

* Codex CLI path detection for brew/npm installs ([f01c743](https://github.com/maxgfr/omnilingo/commit/f01c7439f4ef773fc26832fdac2bdd029b4c275a))

# [2.3.0](https://github.com/maxgfr/omnilingo/compare/v2.2.1...v2.3.0) (2026-03-18)


### Features

* simplify app — reduce navigation from 12 to 5 items ([dd0879c](https://github.com/maxgfr/omnilingo/commit/dd0879c44e29247dee491960b9c2b92285521ee9))

## [2.2.1](https://github.com/maxgfr/omnilingo/compare/v2.2.0...v2.2.1) (2026-03-18)


### Bug Fixes

* restore ad-hoc macOS signing to fix "damaged app" error ([c3613a1](https://github.com/maxgfr/omnilingo/commit/c3613a1d9c0e81ca0f15fe49b39d19b882b964a6))

# [2.2.0](https://github.com/maxgfr/omnilingo/compare/v2.1.2...v2.2.0) (2026-03-18)


### Features

* add Linux builds, commitlint for conventional commits ([a4768d5](https://github.com/maxgfr/omnilingo/commit/a4768d5b73831f7703eb26daff40439f1fc542c2))

## [2.1.2](https://github.com/maxgfr/omnilingo/compare/v2.1.1...v2.1.2) (2026-03-18)


### Bug Fixes

* switch to semantic-release, fix macOS notarization error ([a323253](https://github.com/maxgfr/omnilingo/commit/a323253efd222aef2e2f4982f69f30bb311de077))

# Changelog

## [2.1.1](https://github.com/maxgfr/omnilingo/compare/v2.1.0...v2.1.1) (2026-03-18)


### Bug Fixes

* merge release build into release-please workflow ([eef5ecb](https://github.com/maxgfr/omnilingo/commit/eef5ecbb720b0901fb8636d5413e03e30a371710))
* trigger release build on release published event ([072e75c](https://github.com/maxgfr/omnilingo/commit/072e75c254b775fe9ca8512c728c75274875c78c))

## [2.1.0](https://github.com/maxgfr/omnilingo/compare/v2.0.0...v2.1.0) (2026-03-18)


### Features

* add i18n with react-i18next, AI translation support ([21cf540](https://github.com/maxgfr/omnilingo/commit/21cf540457ea571b49ae9d48a4b991552b909117))
* add Stats, Quiz, Onboarding, Word of Day, Favorites, FTS5 ([b19963e](https://github.com/maxgfr/omnilingo/commit/b19963e910c7a74baea9e43fd19ecabd76b9d177))
* AI config overhaul + export/import progression ([6fffea6](https://github.com/maxgfr/omnilingo/commit/6fffea62656c051143acfea0847a0d1efc18965b))
* AI generators, flashcards, conversation mode, streak calendar ([51cfd24](https://github.com/maxgfr/omnilingo/commit/51cfd247157302e598ff5c4d9c6e29f02d2ff3a4))
* complete i18n coverage, add auto-update system ([509ea41](https://github.com/maxgfr/omnilingo/commit/509ea41b256d9b6dac2b09349b916a99674d108f))
* dictionary catalog fix, multi-pair switcher, empty state CTA ([143a297](https://github.com/maxgfr/omnilingo/commit/143a29722ddb2709c7ebc2d7de58e9d53e13037e))
* download dictionaries from onboarding + Settings ([8b4db3a](https://github.com/maxgfr/omnilingo/commit/8b4db3abe725296eff1b770d5e4369b87ebafc68))
* dynamic model catalog from models.dev API ([8c32d0b](https://github.com/maxgfr/omnilingo/commit/8c32d0b6b0d01f782cc342afe1f1271d95833db1))
* free model input, Claude Code + Codex providers, aliases ([1933fd0](https://github.com/maxgfr/omnilingo/commit/1933fd0392c6cc55129b748e92c93c27d5f1c8c1))
* import dictionaries from CSV/TSV/JSON files ([33155a1](https://github.com/maxgfr/omnilingo/commit/33155a14a88165702bb72c21e8a05987b3b0c0be))
* Ollama detection, notifications, Settings improvements ([0103f9a](https://github.com/maxgfr/omnilingo/commit/0103f9aeadc2770e890f7b28cc51ee1fe3eb759d))
* proper onboarding (native + target lang + level) + TODO.md ([dfad331](https://github.com/maxgfr/omnilingo/commit/dfad3310f158032e104542b0c78eb780349c7019))
* remove static data, dictionary-first approach ([fd61043](https://github.com/maxgfr/omnilingo/commit/fd61043a5156d47b8d631c36acc4d7846cc1b4a1))
* semantic release automation with auto-update support ([21c47dd](https://github.com/maxgfr/omnilingo/commit/21c47ddd3a9436309d58e0c799de1137fef3f2ed))
* Settings cleanup — delete words, models, translations, cache ([2999459](https://github.com/maxgfr/omnilingo/commit/2999459019856d254600c983e1dea0952b897557))
* translate UI to English, fix TTS, add STT recording ([b2585dc](https://github.com/maxgfr/omnilingo/commit/b2585dc12fae96f5b12554c2cbc4f04d99cde121))
* UX improvements — mic button, error logging, transitions ([dc295fb](https://github.com/maxgfr/omnilingo/commit/dc295fb76c4e4a5256c0dcc1760e048fa6669e21))
* UX overhaul — favorites, spelling, reverse cards, cmd+K, more ([73bf691](https://github.com/maxgfr/omnilingo/commit/73bf691949baf658908563f1d9e2e80bfc044b9c))


### Bug Fixes

* AI-driven empty states across all views ([333452b](https://github.com/maxgfr/omnilingo/commit/333452bd00ba82348c05f7ba54691633caadbd2c))
* app crash — skip updater plugin in dev mode ([8b20fa8](https://github.com/maxgfr/omnilingo/commit/8b20fa85e55315926e98a6d82d115bc9f25e5f0b))
* complete i18n coverage — 331 keys synced en/fr ([882726d](https://github.com/maxgfr/omnilingo/commit/882726d429eafd55b675458bfb5a3e1676491e2a))
* default AI provider to claude-code (no API key needed) ([c05d506](https://github.com/maxgfr/omnilingo/commit/c05d5061aad23273329d7a3f97b0da4851459dd5))
* translate all Rust backend + AI prompts to English ([f3d86d9](https://github.com/maxgfr/omnilingo/commit/f3d86d9143517dae9fa87688aea2b0590810e3c0))
* TTS/STT improvements, whisper-rs 0.16 API fix ([3f5c760](https://github.com/maxgfr/omnilingo/commit/3f5c760e52647f40e713a0c153a9faa3530e6940))
