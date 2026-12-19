# Where card data comes from

Researched 2026-12-19. No official database, public API, or GitHub dataset exists for the Kayou MLP TCG.

| Source                                                                                                           | What it has                                                                                                                                                                                                                | Verdict                                                 |
| ---------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------- |
| [Kayou My Little Pony card game wiki](https://kayoumylittleponycardgame.miraheze.org) (Miraheze, MediaWiki 1.47) | One page per card (~1,000 articles, 1,645 images). Set lists (SD01, BP01, promos...) and rarity breakdowns. Each card page is a structured template with set, rarity, number, name, keyword, numbers and full effect text. | **Best source.**                                        |
| [PonyRec](https://ponyrec.net)                                                                                   | Deck builder and card database (Laravel app); the wiki links its card IDs (`ponyrec=127`).                                                                                                                                 | No documented API or terms. Ask the owner before using. |
| [GoldenTCG](https://goldentcg.app/catalog/my-little-pony)                                                        | 23 sets with images, printed ids, rarity, counts. No names or text.                                                                                                                                                        | Cross-check only.                                       |
| [Tier 4 guide](https://tier4.club/wp-content/uploads/2026/04/MLP-TCG-Complete-Guide.pdf)                         | Six starter deck lists with effect summaries.                                                                                                                                                                              | Spot-check only.                                        |
| Retail listings and review sites                                                                                 | Product names, rarity codes.                                                                                                                                                                                               | Not usable as data.                                     |

## The wiki's card template

A card page's source is a template call, for example `BP01-CR01 Twilight Sparkle`:
`{{CharacterV2|BP01|CR|01|Twilight Sparkle|Unicorn||4|5| {{Appear}} <effect text> | {{Synergy|Retired Event}}, {{Uninspire|Any|3}} || <flavor/art note>}}`.
It maps onto our schema: set, rarity, number, name, keywords, cost, inspiration, text, and effect triggers
(`{{Appear}}`, farewell, preplan...). Which of the two numbers is cost and which is Inspiration must be confirmed
against a printed card before parsing. Other card types (events, items, scenes, stories, main characters) have their
own templates that still need inspecting.

## Constraints

- **License:** wiki text is CC BY-SA 4.0. Card data derived from it must credit the wiki and stay CC BY-SA, so
  `data/cards/` gets its own license file, separate from the Apache-2.0 code. The game text itself belongs to Hasbro/Kayou.
- **robots.txt (Miraheze):** `/w/` (the API), `Special:` pages (Export) and `?action=` URLs are disallowed for generic
  bots. Plain `/wiki/<Page>` article pages are allowed. Some crawlers get a 2.5-10 s crawl delay.
  The API was called about six times during research (before this was noticed); no further API use.

## PonyRec: agreement (2026-12-19)

PonyRec's maker replied and supports the project:

- **Card data:** may be used; please credit PonyRec for it (done in `data/cards/CREDITS.md` and the README). Updated exports are
  published at <https://ponyrec.net/data-export> as sets are released and errors are fixed.
- **Images:** may be downloaded from PonyRec's image host, which is edge-cached. The images were given to PonyRec by Kayou US
  for PonyRec's own use and PonyRec has no licence to redistribute them, so **do not credit PonyRec for images** and never
  bundle or redistribute them. Contact only caches them on each installation's own disk.
- **What the export page offers** (checked 2026-12-19): card data only, as JSON, with cost, keywords, Inspiration and effects
  per card. One file for the 7 released sets (`/cards/export/all.json`, 1,043 cards), one that includes unreleased sets
  (`/cards/export/everything.json`, BP05 and SD02, community translations), and one per set (`/cards/export/BP01.json`).
  It has no art, no decks and no collections. It is a better source for future data updates than crawling, and could replace
  `scripts/crawl-ponyrec.ts`; not yet wired in.
- **Requested in return:** importing decks (and collections) from PonyRec so its users can move over easily. PonyRec has
  deck APIs, currently used for its Tabletop Simulator mod and its own simulator, and offered to expose them to Contact.
  Not built yet.

## Plan

1. Ask the wiki admins (talk page) for a data export or permission for a one-off API pull, saying it feeds an
   open-source, credited fan tool. This is the polite route and gives the cleanest data.
2. If they decline or don't answer, a one-off scraper reads allowed `/wiki/<Page>` pages at 10 s per request
   (about 3 hours for ~1,000 cards), run once by a maintainer and committed as JSON. Not a runtime feature.
3. Parser writes `data/cards/<set>.json`, validated by `cardFileSchema`, plus an attribution file.
4. Spot-check against the Tier 4 guide and printed cards, then review diffs per set by hand.
