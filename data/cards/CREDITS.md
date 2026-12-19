# Credits and license for card data

The JSON files in this folder (`*.json`) are a compilation of community-maintained data and are licensed
**CC BY-SA 4.0** (see `LICENSE-CC-BY-SA-4.0.txt`), separately from the Apache-2.0 code in the rest of the repository.
If you reuse or adapt this data you must credit the sources below and share your version under the same license.

## Sources

- **[PonyRec](https://ponyrec.net)**: card stats (cost, Inspiration), rarity, sets, keywords, release status, story
  stages and titles, and the text of events, items, scenes, stories and tokens. Thanks to its maker for supporting this project.
- **[Kayou My Little Pony card game wiki](https://kayoumylittleponycardgame.miraheze.org)** (CC BY-SA 4.0): character
  ability text, taken from each card's article. The wiki revision each text came from is recorded in
  `.cache/wiki/*.json` when the importer runs; article history lists the contributors.
- Printed cards were consulted to settle one disagreement between the two sources (BP02-U13: cost 9, Inspiration 8,
  as PonyRec has it).

## Rights holders

"My Little Pony" and all card names, text and artwork belong to Hasbro and Kayou. This is an unofficial fan project.
No artwork is stored in this repository; images are downloaded by each installation from the configured source.

## Regenerating

`npx tsx scripts/crawl-ponyrec.ts && npx tsx scripts/crawl-wiki.ts && npx tsx scripts/build-cards.ts`
(rate-limited and resumable; see `docs/CARD-DATA.md`). Known gaps are listed by the build in `.cache/build-report.txt`.
