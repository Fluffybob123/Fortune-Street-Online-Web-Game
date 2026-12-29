import type { BoardMap } from "@fortune-avenue/shared";

/** Small vector preview of a board's tile layout, used in board pickers. */
export function BoardThumbnail({ board, className = "" }: { board: BoardMap; className?: string }) {
  const districts = new Map(board.districts.map((district) => [district.id, district]));
  const tileById = new Map(board.tiles.map((tile) => [tile.id, tile]));
  return (
    <svg
      viewBox="0 0 160 120"
      className={`h-auto w-full rounded-xl border-2 border-ink/70 ${className}`}
      role="img"
      aria-label={`Tile layout of ${board.name}`}
      style={{ display: "block", backgroundColor: "#f7ecd6" }}
    >
      <rect x="0" y="0" width="160" height="120" fill="#f7ecd6" />
      <g opacity="0.06" fill="#2b2523">
        {Array.from({ length: 40 }).map((_, index) => (
          <circle key={index} cx={(index % 8) * 20 + 5} cy={Math.floor(index / 8) * 24 + 5} r="0.7" />
        ))}
      </g>
      {board.tiles.map((tile) =>
        tile.exits.map((exitId) => {
          const target = tileById.get(exitId);
          if (!target) return null;
          return (
            <line
              key={`${tile.id}-${exitId}`}
              x1={tile.x * 10 + 5}
              y1={tile.y * 10 + 5}
              x2={target.x * 10 + 5}
              y2={target.y * 10 + 5}
              stroke="#2b2523"
              strokeWidth="0.8"
              strokeDasharray="2 2"
              opacity="0.35"
            />
          );
        }),
      )}
      {board.tiles.map((tile) => {
        const district = tile.districtId ? districts.get(tile.districtId) : undefined;
        let fill = "#fffaf0";
        if (tile.type === "shop") fill = district?.color ?? "#9a5b17";
        else if (tile.type === "plot") fill = "#efe2c8";
        else if (tile.type === "bank") fill = "#f3cb6c";
        else if (tile.type === "venture") fill = "#f5c9a4";
        else if (tile.type === "broker") fill = "#c9def2";
        else if (tile.type === "rest") fill = "#cfe4c3";
        else if (tile.type === "boon") fill = "#ffe6a3";
        else if (tile.type === "boom") fill = "#f3c67a";
        else if (tile.type === "warp") fill = "#dccaf3";
        else if (tile.type === "arcade") fill = "#e8c7e8";
        return (
          <g key={tile.id}>
            <rect
              x={tile.x * 10 + 1.3}
              y={tile.y * 10 + 1.3}
              width="7.4"
              height="7.4"
              rx="2"
              fill={fill}
              stroke="#2b2523"
              strokeWidth="0.75"
            />
            {tile.type === "shop" ? (
              <rect
                x={tile.x * 10 + 2.6}
                y={tile.y * 10 + 2.4}
                width="4.8"
                height="1.7"
                rx="0.7"
                fill="#fffaf0"
                opacity="0.85"
              />
            ) : null}
            {tile.type === "plot" ? (
              <rect
                x={tile.x * 10 + 3}
                y={tile.y * 10 + 3}
                width="4"
                height="4"
                rx="0.9"
                fill={district?.color ?? "#9a5b17"}
                opacity="0.65"
              />
            ) : null}
          </g>
        );
      })}
    </svg>
  );
}
