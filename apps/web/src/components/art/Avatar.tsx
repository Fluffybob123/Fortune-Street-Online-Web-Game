import { useId } from "react";
import type { Character } from "@fortune-avenue/shared";
import { CharacterFigure } from "./CharacterFigure";

type AvatarProps = {
  character: Character;
  className?: string;
  /** Optional ring colour for seat ownership. */
  ringColor?: string;
  decorative?: boolean;
};

/** Circular vector portrait built from the shared character figure. */
export function Avatar({ character, className, ringColor, decorative = false }: AvatarProps) {
  const clipId = `avatar-clip-${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
  return (
    <svg
      viewBox="0 0 96 96"
      className={className}
      role={decorative ? undefined : "img"}
      aria-label={decorative ? undefined : `${character.name} portrait`}
      aria-hidden={decorative ? true : undefined}
      style={{ display: "block" }}
    >
      {decorative ? null : <title>{character.name}</title>}
      <defs>
        <clipPath id={clipId}>
          <circle cx="48" cy="48" r="42.5" />
        </clipPath>
      </defs>
      <circle cx="48" cy="48" r="46" fill="#f7ecd6" />
      <g clipPath={`url(#${clipId})`}>
        <rect x="0" y="0" width="96" height="96" fill="#f8eedb" />
        <circle cx="48" cy="42" r="42" fill="#f1d9a8" opacity="0.55" />
        <circle cx="72" cy="24" r="16" fill="#fffaf0" opacity="0.45" />
        <circle cx="22" cy="70" r="20" fill="#fffaf0" opacity="0.32" />
        <g transform="translate(-16.5 -13) scale(1.08)">
          <CharacterFigure look={character.look} />
        </g>
      </g>
      <circle
        cx="48"
        cy="48"
        r="42.5"
        fill="none"
        stroke={ringColor ?? "#2b2523"}
        strokeWidth={ringColor ? 5 : 2.6}
      />
    </svg>
  );
}
