-- Recipes cooked together: for each recipe, the others of its most recent cook session.
CREATE TABLE recipe_companions (
    recipe_id    UUID    NOT NULL REFERENCES recipes(id) ON DELETE CASCADE,
    companion_id UUID    NOT NULL REFERENCES recipes(id) ON DELETE CASCADE,
    position     INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (recipe_id, companion_id),
    CHECK (recipe_id <> companion_id)
);
CREATE INDEX idx_recipe_companions_companion ON recipe_companions (companion_id);
