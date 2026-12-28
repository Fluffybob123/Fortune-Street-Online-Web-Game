import type { Character } from "@fortune-avenue/shared";
import { CharacterFigure } from "./CharacterFigure";

type StandeeProps = {
  character: Character;
  className?: string;
  /** Draw a soft oval shadow under the feet. */
  shadow?: boolean;
  decorative?: boolean;
};

/** Full-body vector character standee. Uses the same figure as <Avatar>. */
export function Standee({ character, className, shadow = true, decorative = false }: StandeeProps) {
  return (
    <svg
      viewBox="0 0 120 190"
      className={className}
      role={decorative ? undefined : "img"}
      aria-label={decorative ? undefined : `${character.name} standee`}
      aria-hidden={decorative ? true : undefined}
      style={{ display: "block", overflow: "visible" }}
    >
      {decorative ? null : <title>{character.name}</title>}
      {shadow ? <ellipse cx="60" cy="176" rx="33" ry="6" fill="#2b2523" opacity="0.14" /> : null}
      <CharacterFigure look={character.look} />
    </svg>
  );
}
