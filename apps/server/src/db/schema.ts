import {
  boolean,
  customType,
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
  /** Set when an administrator resets the password: the person must choose a new one before doing anything else. */
  mustChangePassword: boolean('must_change_password').notNull().default(false),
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

export const decks = pgTable(
  'decks',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    mainCharacter: text('main_character'),
    main: jsonb('main').$type<string[]>().notNull().default([]),
    scene: jsonb('scene').$type<string[]>().notNull().default([]),
    story: jsonb('story').$type<string[]>().notNull().default([]),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('decks_user_idx').on(t.userId)],
);

/** One row per started game: seed + deck snapshots + action log are enough to rebuild it exactly. */
export const games = pgTable(
  'games',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    code: text('code').notNull(),
    seed: integer('seed').notNull(),
    /** Per seat: user id, username, deck name and the deck list as played. */
    seats: jsonb('seats')
      .$type<{ userId: string; username: string; deckName: string; deck: unknown }[]>()
      .notNull(),
    log: jsonb('log').$type<{ p: 0 | 1; a: unknown }[]>().notNull().default([]),
    status: text('status').notNull().default('playing'),
    winner: text('winner'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('games_status_idx').on(t.status)],
);

const bytea = customType<{ data: Uint8Array; driverData: Uint8Array }>({
  dataType: () => 'bytea',
});

/** A player's optional table look: a play mat, a deck sleeve and a Scene sleeve (kind: mat | sleeve | scene). */
export const userAssets = pgTable(
  'user_assets',
  {
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    kind: text('kind').notNull(),
    mime: text('mime').notNull(),
    data: bytea('data').notNull(),
    /** Bumped on every change; clients put it in the image URL so browsers can cache it for good. */
    version: integer('version').notNull().default(1),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.kind] })],
);
