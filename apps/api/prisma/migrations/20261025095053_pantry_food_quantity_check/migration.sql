-- AddCheckConstraint (not expressible in schema.prisma)
-- Pantry quantities can never be negative, even when written outside the API.
ALTER TABLE "pantry_food" ADD CONSTRAINT "pantry_food_quantity_non_negative" CHECK ("quantity" >= 0);
