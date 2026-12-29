import { cn } from "@merqo/ui/primitives";
import type { MetricsResult } from "@/lib/metrics-client";
import type { RegistryRow } from "@/lib/products";
import { ProductTile } from "./product-tile";

/** A basis that never leaves one tile to stretch across a wide row by itself. */
function wideBasis(count: number) {
  if (count % 3 !== 1) return "xl:basis-[calc(33.333%-0.667rem)]";
  return count % 2 === 0
    ? "xl:basis-[calc(50%-0.5rem)]"
    : "xl:basis-[calc(25%-0.75rem)]";
}

export function ProductGrid({
  tiles,
  now,
}: {
  tiles: { product: RegistryRow; result: MetricsResult | null }[];
  now: number;
}) {
  return (
    <ul className="flex flex-wrap gap-4">
      {tiles.map(({ product, result }) => (
        <li
          key={product.slug}
          className={cn(
            "grid min-w-0 grow basis-full sm:basis-[calc(50%-0.5rem)]",
            wideBasis(tiles.length),
          )}
        >
          <ProductTile name={product.name} result={result} now={now} />
        </li>
      ))}
    </ul>
  );
}
