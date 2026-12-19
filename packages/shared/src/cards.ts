import { z } from 'zod';
import type { CardDef } from '@contact/engine';

export const cardTypes = ['character', 'event', 'item', 'scene', 'main_character', 'story', 'token'] as const;

const effectSchema = z.object({
  trigger: z.enum(['appear', 'farewell', 'preplan', 'passive', 'activated', 'static', 'inspire', 'story']),
  ops: z.array(z.unknown()).optional(),
  text: z.string(),
});

/** One card in a data file (data/cards/*.json) or an admin import. */
export const cardSchema = z.object({
  number: z.string().min(1).max(40),
  copyKey: z.string().max(40).optional(),
  name: z.string().min(1).max(200),
  type: z.enum(cardTypes),
  set: z.string().min(1).max(40),
  rarity: z.string().max(20).optional(),
  cost: z.number().int().min(0).max(20).optional(),
  inspiration: z.number().int().min(-20).max(99).optional(),
  keywords: z.array(z.string().max(60)).default([]),
  text: z.string().max(4000).default(''),
  everyday: z.boolean().optional(),
  stage: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]).optional(),
  storyTitle: z.string().max(200).optional(),
  artPath: z.string().max(300).optional(),
  artSource: z.string().url().max(500).optional(),
  status: z.enum(['released', 'upcoming', 'chinese-exclusive']).optional(),
  variant: z.string().max(40).optional(),
  errata: z.string().max(1000).optional(),
  effects: z.array(effectSchema).optional(),
});

/** Compile-time check that the schema output stays assignable to the engine's CardDef. */
export type ParsedCard = z.output<typeof cardSchema>;
const _assignable = (c: ParsedCard): CardDef => c;
void _assignable;

export const cardFileSchema = z.object({
  set: z.string().min(1),
  cards: z.array(cardSchema).min(1),
});
export type CardFile = z.output<typeof cardFileSchema>;
