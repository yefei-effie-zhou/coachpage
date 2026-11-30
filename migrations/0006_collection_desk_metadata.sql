ALTER TABLE collection_resources ADD COLUMN rating INTEGER CHECK (rating BETWEEN 1 AND 10);
ALTER TABLE collection_resources ADD COLUMN murmurs_json TEXT CHECK (murmurs_json IS NULL OR json_valid(murmurs_json));
ALTER TABLE collection_decks ADD COLUMN cover_color TEXT;
