-- W5 Task 3: the weight of a cup of an ingredient, and what the cook typed on a recipe line. Additive: existing rows (all Indian) stay empty.
-- AlterTable
ALTER TABLE "inventory" ADD COLUMN     "cupWeightGrams" DECIMAL(10,3),
ADD COLUMN     "cupWeightPer" TEXT;

-- AlterTable
ALTER TABLE "recipe_ingredient" ADD COLUMN     "enteredQuantity" DECIMAL(12,3),
ADD COLUMN     "enteredUnit" TEXT;
