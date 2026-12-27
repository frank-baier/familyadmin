-- Ratings from 1.0 to 5.0 in tenths. Existing ones go down by one star to make room at the top;
-- 0 came from the Paprika import and always meant "not rated".
ALTER TABLE recipes ALTER COLUMN rating TYPE NUMERIC(2, 1);
UPDATE recipes SET rating = CASE WHEN rating < 1 THEN NULL ELSE GREATEST(rating - 1, 1) END WHERE rating IS NOT NULL;
ALTER TABLE recipes ADD CONSTRAINT recipes_rating_range CHECK (rating BETWEEN 1 AND 5);

-- Every time a recipe was cooked, once per day.
CREATE TABLE recipe_cookings (
    id         UUID        NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
    recipe_id  UUID        NOT NULL REFERENCES recipes(id) ON DELETE CASCADE,
    cooked_on  DATE        NOT NULL,
    cooked_by  UUID        REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (recipe_id, cooked_on)
);
