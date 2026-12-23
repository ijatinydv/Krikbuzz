import type { Ball } from "../server/cricket";
import { ChartNoAxesColumn } from "lucide-react";
export function Crease({ ball, balls }: { ball: Ball; balls: Ball[] }) {
  const s = ball.state;
  const recent = balls.filter(
    (b) => b.game === ball.game && b.innings === ball.innings,
  );
  const totals = new Map<number, number>();
  for (const item of recent)
    totals.set(item.over, (totals.get(item.over) || 0) + item.runs);
  return (
    <div className="crease">
      {!s.ended ? (
        [s.striker, s.partner].map((index, i) => {
          const player = s.players[index];
          return (
            <div key={index}>
              <small>{i === 0 ? "On strike" : "Non-striker"}</small>
              <b>
                {player.name}
                {i === 0 && <sup>✦</sup>}
              </b>
              <strong>
                {player.runs} <span>({player.balls})</span>
              </strong>
            </div>
          );
        })
      ) : (
        <div>
          <small>End of innings</small>
          <b>{s.runs} runs</b>
        </div>
      )}
      <div className="mini">
        <small>
          <ChartNoAxesColumn /> Runs per over
        </small>
        <div className="histogram">
          {Array.from({ length: 20 }, (_, i) => {
            const n = totals.get(i + 1);
            return (
              <i
                key={i}
                title={
                  "Over " +
                  (i + 1) +
                  (n === undefined ? " · pending" : " · " + n + " runs")
                }
                style={{
                  height:
                    n === undefined
                      ? "100%"
                      : Math.max(
                          9,
                          (100 * n) / Math.max(12, ...totals.values()),
                        ) + "%",
                }}
                className={
                  n === undefined
                    ? "pending"
                    : i === ball.over - 1
                      ? "current"
                      : ""
                }
              />
            );
          })}
        </div>
      </div>
    </div>
  );
}
