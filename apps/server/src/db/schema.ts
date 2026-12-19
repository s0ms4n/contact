import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: uuid('id').primaryKey().defaultRandom(),
  username: text('username').notNull().unique(),
  passwordHash: text('password_hash').notNull(),
  isAdmin: boolean('is_admin').notNull().default(false),
  /** 'public' profiles can be viewed by anyone, 'private' only by the owner. */
  visibility: text('visibility').notNull().default('public'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const sessions = pgTable(
  'sessions',
  {
    /** sha256 of the cookie token; the raw token is never stored. */
    tokenHash: text('token_hash').primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  },
  (t) => [index('sessions_user_idx').on(t.userId)],
);

export const cards = pgTable(
  'cards',
  {
    number: text('number').primaryKey(),
    copyKey: text('copy_key').notNull(),
    name: text('name').notNull(),
    type: text('type').notNull(),
    set: text('set').notNull(),
    rarity: text('rarity'),
    cost: integer('cost'),
    inspiration: integer('inspiration'),
    keywords: jsonb('keywords').$type<string[]>().notNull().default([]),
    text: text('text').notNull().default(''),
    everyday: boolean('everyday').notNull().default(false),
    stage: integer('stage'),
    storyTitle: text('story_title'),
    artPath: text('art_path'),
    artSource: text('art_source'),
    status: text('status'),
    variant: text('variant'),
    errata: text('errata'),
    effects: jsonb('effects').$type<unknown[]>(),
  },
  (t) => [index('cards_set_idx').on(t.set), index('cards_type_idx').on(t.type)],
);

export const collectionEntries = pgTable(
  'collection_entries',
  {
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    cardNumber: text('card_number')
      .notNull()
      .references(() => cards.number, { onDelete: 'cascade' }),
    qty: integer('qty').notNull().default(0),
    foilQty: integer('foil_qty').notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.userId, t.cardNumber] })],
);
