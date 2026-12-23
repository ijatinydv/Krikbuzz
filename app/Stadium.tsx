export default function Stadium() {
  return (
    <svg
      className="ground"
      viewBox="0 0 900 310"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden
    >
      <defs>
        <linearGradient id="sky" x2="0" y2="1">
          <stop stopColor="#191746" />
          <stop offset=".46" stopColor="#6354c8" />
          <stop offset=".7" stopColor="#ec91ac" />
          <stop offset="1" stopColor="#272458" />
        </linearGradient>
        <radialGradient id="glow">
          <stop stopColor="white" stopOpacity=".88" />
          <stop offset="1" stopColor="#94abff" stopOpacity="0" />
        </radialGradient>
        <pattern id="light" width="6" height="6" patternUnits="userSpaceOnUse">
          <circle cx="3" cy="3" r="2.4" fill="white" />
        </pattern>
        <pattern
          id="crowd"
          width="71"
          height="21"
          patternUnits="userSpaceOnUse"
        >
          {Array.from({ length: 110 }, (_, i) => (
            <circle
              key={i}
              cx={(i * 31) % 71}
              cy={(i * i * 11) % 23}
              r={i % 4 === 0 ? 1.2 : 0.8}
              fill={
                ["#ffb793", "#c0caff", "#7167ae", "#7876a8", "#ffffff"][i % 5]
              }
            />
          ))}
        </pattern>
      </defs>
      <path fill="url(#sky)" d="M0 0H900V310H0z" />
      {[0, 1, 2, 3, 4].map((i) => (
        <path
          key={i}
          fill="#c8a3ff"
          opacity=".1"
          d={"M900 " + (64 + i * 14) + "l-350 45 220 -40z"}
        />
      ))}
      {[
        [207, 84, 0.7],
        [670, 98, 0.65],
        [822, 28, 1.1],
      ].map(([x, y, k]) => (
        <g
          key={x}
          transform={
            "translate(" + x + " " + y + ") scale(" + k + ") rotate(12)"
          }
        >
          <path d="M0 0L18 206H-4Z" fill="#212352" />
          <rect x="-39" y="-3" width="78" height="36" fill="#6c78ae" />
          <rect x="-36" width="72" height="30" fill="url(#light)" />
          <ellipse cy="15" rx="94" ry="73" fill="url(#glow)" />
        </g>
      ))}
      {Array.from({ length: 60 }, (_, i) => (
        <rect
          key={i}
          x={i * 16}
          y={178 - ((i * i) % 39)}
          width="15"
          height="50"
          fill="#48447a"
        />
      ))}
      <path d="M0 84Q470 264 900 115V310H0" fill="#181942" />
      {[0, 34, 66].map((y) => (
        <g key={y} transform={"translate(0 " + y + ")"}>
          <path
            d="M0 90Q470 270 900 121v28Q470 298 0 118Z"
            fill="url(#crowd)"
          />
          <path
            d="M0 90Q470 270 900 121"
            fill="none"
            stroke="#b7b2ff"
            strokeWidth="3"
          />
        </g>
      ))}
      <ellipse
        cx="500"
        cy="329"
        rx="470"
        ry="78"
        fill="#418b81"
        stroke="#b5a7ff"
        strokeWidth="5"
      />
    </svg>
  );
}
