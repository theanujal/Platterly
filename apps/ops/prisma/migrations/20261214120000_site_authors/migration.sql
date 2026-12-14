-- Blog authors. Additive: a new table only; site_post keeps its author name as before.
-- CreateTable
CREATE TABLE "site_author" (
    "slug" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "role" TEXT NOT NULL DEFAULT '',
    "bio" TEXT NOT NULL DEFAULT '',
    "photo" TEXT,
    "linkedin" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "site_author_pkey" PRIMARY KEY ("slug")
);

-- CreateIndex
CREATE UNIQUE INDEX "site_author_name_key" ON "site_author"("name");

-- Every author name the posts already carry becomes an author (no photo or bio yet), so each post keeps its author.
-- The address is the name in lower case with each run of other characters as one hyphen. Two names that come out the
-- same keep only the first; the other one's posts show their name as plain text until an author is picked for them.
INSERT INTO "site_author" ("slug", "name", "updatedAt")
SELECT DISTINCT ON (slug) slug, name, CURRENT_TIMESTAMP
FROM (
    SELECT DISTINCT "author" AS name, trim(both '-' from regexp_replace(lower("author"), '[^a-z0-9]+', '-', 'g')) AS slug
    FROM "site_post"
    WHERE trim("author") <> ''
) AS names
WHERE slug <> ''
ORDER BY slug, name
ON CONFLICT DO NOTHING;
