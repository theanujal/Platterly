-- A kitchen's own options for a dish's Additional Details (2026-12-30). Additive: seven nullable text columns, null means none.
-- AlterTable
ALTER TABLE "menu_item" ADD COLUMN     "originCustom" TEXT,
ADD COLUMN     "baseTypeCustom" TEXT,
ADD COLUMN     "preparationMethodCustom" TEXT,
ADD COLUMN     "spiceLevelCustom" TEXT,
ADD COLUMN     "onionGarlicCustom" TEXT,
ADD COLUMN     "textureCustom" TEXT,
ADD COLUMN     "tasteProfileCustom" TEXT;
