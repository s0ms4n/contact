# Card data

Every `*.json` file in this folder is loaded into the database when the server starts (upserted by card `number`,
so re-running is safe). The format is validated by `cardFileSchema` in `packages/shared/src/cards.ts`:

```json
{
  "set": "SD01",
  "cards": [
    {
      "number": "SD01-C01",
      "name": "Example",
      "type": "character",
      "set": "SD01",
      "rarity": "C",
      "cost": 1,
      "inspiration": 2,
      "keywords": ["Pony"],
      "text": "..."
    }
  ]
}
```

Types: `character`, `event`, `item`, `scene`, `main_character`, `story`. Scenes may set `"everyday": true`. Stories need
`stage` (1-4) and a shared `storyTitle`. Do not add artwork here; art is fetched and cached at runtime.
Admins can also import a file of this shape at `POST /api/admin/cards/import`.
