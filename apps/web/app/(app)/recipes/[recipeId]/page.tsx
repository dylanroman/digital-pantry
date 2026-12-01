import { Alert } from "@repo/ui/alert";
import { Badge } from "@repo/ui/badge";
import { cn } from "@repo/ui/lib/utils";
import {
  ArrowLeft,
  Check,
  Clock,
  Info,
  TriangleAlert,
  Users,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { PageHeader } from "@/components/page-header";
import { AddMissing } from "@/components/recipes/add-missing";
import { RateRecipe } from "@/components/recipes/rate-recipe";
import { ReportRecipe } from "@/components/recipes/report-recipe";
import { Stars } from "@/components/recipes/stars";
import { serverGet, serverGetAll } from "@/lib/api/server";
import type { Pantry, RecipeDetail, RecipeLine } from "@/lib/api/types";
import {
  HAVE_ALL,
  haveText,
  isId,
  recipesHref,
  SAFE_TEMPERATURES,
} from "@/lib/recipes";

type Props = {
  params: Promise<{ recipeId: string }>;
  searchParams: Promise<{ pantry?: string; have?: string }>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { recipeId } = await params;
  if (!isId(recipeId)) notFound();
  const { data } = await serverGet<RecipeDetail>(`/recipes/${recipeId}`);
  return { title: data.title };
}

export default async function RecipePage({ params, searchParams }: Props) {
  const { recipeId } = await params;
  if (!isId(recipeId)) notFound();
  const { pantry: wanted, have } = await searchParams;
  const pantries = await serverGetAll<Pantry>("/pantries", {
    sortBy: "pantryName",
  });
  const pantry =
    wanted === "none"
      ? undefined
      : (pantries.find((p) => p.pantryId === wanted) ?? pantries[0]);
  const { data: recipe } = await serverGet<RecipeDetail>(
    `/recipes/${recipeId}`,
    { pantryId: pantry?.pantryId },
  );
  const backHref = recipesHref({
    pantry: pantry?.pantryId ?? "none",
    haveAll: pantry !== undefined && have === HAVE_ALL,
  });
  const of = (...kinds: RecipeLine["kind"][]) =>
    recipe.lines.filter((line) => kinds.includes(line.kind));
  const warnings = of("WARNING");
  const complete =
    recipe.haveCount !== null && recipe.haveCount >= recipe.requiredCount;

  return (
    <>
      <PageHeader
        eyebrow={
          <Link
            href={backHref}
            className="inline-flex items-center gap-1.5 rounded-sm hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
          >
            <ArrowLeft className="size-4" aria-hidden="true" />
            All recipes
          </Link>
        }
        title={recipe.title}
        description={recipe.description ?? undefined}
      />
      <div className="mb-6 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-muted-foreground">
        <Stars rating={recipe.rating} />
        {recipe.time ? (
          <span className="inline-flex items-center gap-1.5">
            <Clock className="size-4 shrink-0" aria-hidden="true" />
            {recipe.time}
          </span>
        ) : null}
        {recipe.servings ? (
          <span className="inline-flex items-center gap-1.5">
            <Users className="size-4 shrink-0" aria-hidden="true" />
            Serves or makes: {recipe.servings}
          </span>
        ) : null}
        {pantry && recipe.haveCount !== null ? (
          <Badge variant={complete ? "success" : undefined}>
            {haveText(recipe.haveCount, recipe.requiredCount)} in{" "}
            {pantry.pantryName}
          </Badge>
        ) : null}
      </div>

      <Alert className="mb-6 max-w-3xl">
        <Info aria-hidden="true" />
        <div className="space-y-1">
          <p>
            A community recipe that Digital Pantry hasn&apos;t tested. Check
            every ingredient for allergens.
          </p>
          {recipe.temperatures.length > 0 ? (
            <>
              <p className="font-medium">
                Safe temperatures (USDA), measured in the middle:
              </p>
              <ul className="list-disc space-y-0.5 pl-5">
                {recipe.temperatures.map((t) => (
                  <li key={t}>{SAFE_TEMPERATURES[t]}</li>
                ))}
              </ul>
            </>
          ) : null}
        </div>
      </Alert>
      {warnings.length > 0 ? (
        <Alert variant="error" className="mb-6 max-w-3xl">
          <TriangleAlert aria-hidden="true" />
          <ul className="space-y-1">
            {warnings.map((line, index) => (
              <li key={index}>{line.text}</li>
            ))}
          </ul>
        </Alert>
      ) : null}

      <div className="grid gap-8 lg:grid-cols-[22rem_minmax(0,1fr)]">
        <section aria-labelledby="ingredients" className="min-w-0">
          <h2
            id="ingredients"
            className="mb-3 font-display text-xl font-semibold"
          >
            Ingredients
          </h2>
          <ul aria-label="Ingredients" className="space-y-2">
            {of("INGREDIENT_HEADING", "INGREDIENT", "OPTIONAL_INGREDIENT").map(
              (line, index) =>
                line.kind === "INGREDIENT_HEADING" ? (
                  <li key={index} className="pt-2 font-semibold">
                    {line.text}
                  </li>
                ) : (
                  <li key={index} className="flex items-start gap-2">
                    {line.have === null ? (
                      <span
                        aria-hidden="true"
                        className="mt-2 size-1.5 shrink-0 rounded-full bg-muted-foreground"
                      />
                    ) : (
                      <span
                        className={cn(
                          "mt-1 grid size-4 shrink-0 place-items-center rounded-full border",
                          line.have
                            ? "border-primary bg-primary text-primary-foreground"
                            : "border-input",
                        )}
                      >
                        {line.have ? (
                          <Check className="size-3" aria-hidden="true" />
                        ) : null}
                        <span className="sr-only">
                          {line.have
                            ? "You have: "
                            : line.staple
                              ? "Kitchen staple: "
                              : line.kind === "OPTIONAL_INGREDIENT"
                                ? "Optional: "
                                : "Missing: "}
                        </span>
                      </span>
                    )}
                    <span className="min-w-0 break-words">
                      {line.text}
                      {line.staple && !line.have ? (
                        <span className="text-sm text-muted-foreground">
                          {" "}
                          (staple)
                        </span>
                      ) : null}
                    </span>
                  </li>
                ),
            )}
          </ul>
          {pantry && !complete ? (
            <div className="mt-5">
              <AddMissing
                pantryId={pantry.pantryId}
                pantryName={pantry.pantryName}
                recipeId={recipeId}
              />
            </div>
          ) : null}
        </section>

        <section aria-labelledby="steps" className="min-w-0">
          <h2 id="steps" className="mb-3 font-display text-xl font-semibold">
            Steps
          </h2>
          <ol aria-label="Steps" className="space-y-4">
            {numbered(of("STEP_HEADING", "STEP")).map(
              ({ line, number }, index) =>
                line.kind === "STEP_HEADING" ? (
                  <li key={index} className="pt-2 font-semibold">
                    {line.text}
                  </li>
                ) : (
                  <li key={index} className="flex gap-3">
                    <span
                      aria-hidden="true"
                      className="grid size-7 shrink-0 place-items-center rounded-full bg-primary-soft text-sm font-semibold text-primary-soft-foreground"
                    >
                      {number}
                    </span>
                    <p className="min-w-0 pt-0.5 break-words">{line.text}</p>
                  </li>
                ),
            )}
          </ol>
        </section>
      </div>

      <div className="mt-10 flex flex-wrap items-end justify-between gap-4 border-t border-border pt-6">
        <RateRecipe recipeId={recipeId} stars={recipe.myStars} />
        <ReportRecipe
          recipeId={recipeId}
          reported={recipe.reported}
          backHref={backHref}
        />
      </div>
      <p className="mt-6 text-sm text-muted-foreground">
        From{" "}
        <a
          href={recipe.source.url}
          target="_blank"
          rel="noreferrer"
          className="underline underline-offset-4"
        >
          {recipe.source.title}
        </a>{" "}
        in the Wikibooks Cookbook, by its contributors,{" "}
        <a
          href={recipe.source.licenseUrl}
          target="_blank"
          rel="license noreferrer"
          className="underline underline-offset-4"
        >
          {recipe.source.license}
        </a>
        . Changed: shortened and reformatted, without pictures and notes; safety
        information added. Wikibooks doesn&apos;t endorse Digital Pantry, and
        the ratings are from Digital Pantry users.
      </p>
    </>
  );
}

/** Steps are numbered through the whole recipe. */
function numbered(lines: RecipeLine[]) {
  return lines.map((line, index) => ({
    line,
    number: lines.slice(0, index + 1).filter((l) => l.kind === "STEP").length,
  }));
}
