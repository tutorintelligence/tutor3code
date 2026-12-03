import type { SVGProps } from "react";

/**
 * The Tutor³ mark. The view box extends as far below the disc's center as the "3" rises above it,
 * so centering the mark's box puts the disc, its visual weight, on a row's centerline. At its own
 * size the disc is 16px across, the size of a toolbar icon.
 */
export function Tutor3Mark(props: SVGProps<SVGSVGElement>) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width="22.35"
      height="26.83"
      viewBox="200.1 47.88 621.83 746.24"
      fill="currentColor"
      role="img"
      aria-label="Tutor³"
      {...props}
    >
      <path d="M421.98 450.04V391.906H641.899C627.695 282.788 534.687 198.453 421.98 198.453C299.421 198.453 200.101 298.072 200.101 421C200.101 543.928 299.421 643.547 421.98 643.547C534.687 643.547 627.695 559.212 641.899 450.094H421.98V450.04Z" />
      <path d="M653.84 47.88H814.44L752.97 145.05A92.08 92.08 0 1 1 648.56 277.4L695.82 252.27A38.54 38.54 0 1 0 708.3 202.22L678.37 157.84L714.06 101.41H653.84Z" />
    </svg>
  );
}
