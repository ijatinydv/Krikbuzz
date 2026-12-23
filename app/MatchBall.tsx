import { memo } from "react";
export default memo(function MatchBall() {
  return (
    <svg className="match-ball" viewBox="0 0 360 220" aria-hidden="true">
      <defs>
        <radialGradient id="leather" cx=".34" cy=".21" r=".8">
          <stop stopColor="#ff9e92" />
          <stop offset=".19" stopColor="#ff5260" />
          <stop offset=".47" stopColor="#dc143e" />
          <stop offset=".8" stopColor="#790d2b" />
          <stop offset=".94" stopColor="#420f32" />
          <stop offset="1" stopColor="#a5538e" />
        </radialGradient>
        <linearGradient id="seam" x2=".6" y2="1">
          <stop stopColor="#ffcfa6" />
          <stop offset=".4" stopColor="#fff7e9" />
          <stop offset=".9" stopColor="#db9394" />
          <stop offset="1" stopColor="#94566b" />
        </linearGradient>
        <linearGradient id="tail">
          <stop stopColor="#fca4d7" stopOpacity="0" />
          <stop offset=".85" stopColor="#ffb3d7" stopOpacity=".85" />
        </linearGradient>
        <radialGradient id="halo">
          <stop stopColor="#ffa88d" stopOpacity=".7" />
          <stop offset="1" stopColor="#ee73ec" stopOpacity="0" />
        </radialGradient>
        <clipPath id="sphere">
          <circle r="74" />
        </clipPath>
        <filter id="grain">
          <feTurbulence
            baseFrequency=".62"
            numOctaves="3"
            stitchTiles="stitch"
          />
        </filter>
      </defs>
      <circle cx="235" cy="112" r="110" fill="url(#halo)" />
      <g transform="rotate(-22 240 110)" fill="url(#tail)">
        {[
          [-35, 72, 2],
          [17, 85, 1],
          [61, 63, 5],
          [15, 108, 9],
          [90, 140, 7],
          [40, 158, 2],
          [6, 175, 1],
          [43, 129, 3],
        ].map(([x, y, w]) => (
          <path key={y} d={`M${x} ${y} L245 ${y - w}v${w * 2}Z`} />
        ))}
      </g>
      <g transform="translate(240 110) rotate(-35)">
        <g clipPath="url(#sphere)">
          <circle r="74" fill="url(#leather)" />
          <circle
            r="74"
            filter="url(#grain)"
            opacity=".14"
            style={{ mixBlendMode: "overlay" }}
          />
          <g fill="none" strokeLinecap="round">
            <path
              d="M-28 -79 Q51 -12 -22 80"
              stroke="#680e29"
              strokeWidth="19"
              opacity=".56"
            />
            {[-9, -6, -3, 3, 6, 9].map((i) => (
              <path
                key={i}
                transform={`translate(${i} 0)`}
                d="M-28 -79 Q51 -12 -22 80"
                stroke="url(#seam)"
                strokeWidth="1.8"
                strokeDasharray="3.5 3"
              />
            ))}
            <path
              d="M-28 -79 Q51 -12 -22 80"
              stroke="#470e25"
              strokeWidth="2"
            />
            <path
              d="M-62 -37 A72 72 0 0 1 54 -48"
              stroke="#ffd9cc"
              strokeWidth="3"
              opacity=".7"
            />
            <path
              d="M-48 -26 Q-37 -51 -17 -52"
              stroke="#ffd4c1"
              strokeWidth="8"
              opacity=".23"
            />
          </g>
        </g>
      </g>
    </svg>
  );
});
