import { CardDef, MAIN_DECK_SIZE, MAX_COPIES, SCENE_DECK_SIZE, STORY_COUNT } from './types.js';

export interface DeckList {
  mainCharacter: string | null;
  main: string[]; // card numbers, one entry per copy
  scene: string[];
  story: string[];
}

export interface DeckIssue {
  code: string;
  message: string;
}

/** Validate a deck against rule 102 (and the English regulation's deck-construction rules). Returns an empty array when legal. */
export function validateDeck(deck: DeckList, cards: ReadonlyMap<string, CardDef>): DeckIssue[] {
  const issues: DeckIssue[] = [];
  const bad = (code: string, message: string) => issues.push({ code, message });

  if (deck.main.length !== MAIN_DECK_SIZE)
    bad('main-size', `Main deck needs ${MAIN_DECK_SIZE} cards (has ${deck.main.length}).`);
  if (deck.scene.length !== SCENE_DECK_SIZE)
    bad('scene-size', `Scene deck needs ${SCENE_DECK_SIZE} cards (has ${deck.scene.length}).`);
  if (deck.story.length !== STORY_COUNT)
    bad('story-size', `Story deck needs ${STORY_COUNT} cards (has ${deck.story.length}).`);
  if (!deck.mainCharacter) bad('no-main-character', 'Choose a Main Character.');

  const typeCheck = (nums: string[], allowed: CardDef['type'][], zone: string) => {
    for (const n of new Set(nums)) {
      const c = cards.get(n);
      if (!c) bad('unknown-card', `Unknown card ${n} in ${zone}.`);
      else if (!allowed.includes(c.type)) bad('wrong-zone', `${c.name} (${c.type}) can't go in the ${zone}.`);
    }
  };
  typeCheck(deck.main, ['character', 'event', 'item'], 'main deck');
  typeCheck(deck.scene, ['scene'], 'scene deck');
  typeCheck(deck.story, ['story'], 'story deck');
  if (deck.mainCharacter) typeCheck([deck.mainCharacter], ['main_character'], 'main character slot');

  // 102.1.0 / 102.1.1: max 4 per card (variants share a copyKey); 102.1.2: Everyday scenes are unlimited.
  for (const list of [deck.main, deck.scene, deck.story]) {
    const counts = new Map<string, { k: number; c?: CardDef }>();
    for (const n of list) {
      const c = cards.get(n);
      const key = c?.copyKey ?? n;
      const e = counts.get(key) ?? { k: 0, c };
      e.k++;
      counts.set(key, e);
    }
    for (const [key, { k, c }] of counts) {
      if (c?.everyday) continue;
      if (k > MAX_COPIES) bad('too-many-copies', `${c?.name ?? key}: ${k} copies (max ${MAX_COPIES}).`);
    }
  }

  // 102.1.3: same main title, different subtitles (i.e. distinct stages 1-4).
  const stories = deck.story.map((n) => cards.get(n)).filter((c): c is CardDef => !!c && c.type === 'story');
  if (stories.length === STORY_COUNT) {
    if (new Set(stories.map((s) => s.storyTitle)).size !== 1)
      bad('story-title', 'All four Story cards must share one main title.');
    if (new Set(stories.map((s) => s.stage)).size !== STORY_COUNT)
      bad('story-stages', 'Story cards must cover stages I to IV once each.');
  }
  return issues;
}
