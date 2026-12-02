const W = { power: "var(--wire-power)", ctl: "var(--wire-control)", blue: "var(--wire-blue)", violet: "var(--wire-violet)", ink: "var(--foreground)" };

function Defs() {
  return <defs>
    <linearGradient id="d-face" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="var(--metal-light)"/><stop offset="1" stopColor="var(--metal-mid)"/></linearGradient>
    <linearGradient id="d-side" x1="0" x2="1"><stop offset="0" stopColor="var(--metal-mid)"/><stop offset="1" stopColor="var(--metal-dark)"/></linearGradient>
    <linearGradient id="d-motor" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="var(--metal-light)"/><stop offset=".5" stopColor="var(--metal-mid)"/><stop offset="1" stopColor="var(--metal-dark)"/></linearGradient>
    <radialGradient id="d-red" cx=".35" cy=".3"><stop offset="0" stopColor="oklch(0.85 0.12 27)"/><stop offset="1" stopColor="var(--wire-red)"/></radialGradient>
    <radialGradient id="d-green" cx=".35" cy=".3"><stop offset="0" stopColor="oklch(0.92 0.15 142)"/><stop offset="1" stopColor="var(--primary)"/></radialGradient>
    <filter id="d-shadow" x="-30%" y="-30%" width="160%" height="170%"><feDropShadow dx="4" dy="7" stdDeviation="4" floodColor="black" floodOpacity=".55"/></filter>
  </defs>;
}

/** Box with front face, top and right side to fake depth. */
function Block({ x, y, w, h, d = 10, children }: { x: number; y: number; w: number; h: number; d?: number; children?: React.ReactNode }) {
  return <g filter="url(#d-shadow)">
    <path d={`M${x} ${y} l${d} ${-d} h${w} l${-d} ${d}z`} fill="var(--metal-light)"/>
    <path d={`M${x + w} ${y} l${d} ${-d} v${h} l${-d} ${d}z`} fill="url(#d-side)"/>
    <rect x={x} y={y} width={w} height={h} fill="url(#d-face)" stroke="var(--metal-dark)" strokeWidth=".8"/>
    {children}
  </g>;
}

function Contactor({ x, y, label }: { x: number; y: number; label: string }) {
  return <g>
    <Block x={x} y={y} w={66} h={86}>
      {[0, 1, 2].map(i => <g key={i}><rect x={x + 5 + i * 20} y={y + 5} width="16" height="14" rx="2" fill="var(--metal-dark)"/><circle cx={x + 13 + i * 20} cy={y + 12} r="4" fill="var(--metal-light)"/><rect x={x + 5 + i * 20} y={y + 67} width="16" height="14" rx="2" fill="var(--metal-dark)"/><circle cx={x + 13 + i * 20} cy={y + 74} r="4" fill="var(--metal-light)"/></g>)}
      <rect x={x + 6} y={y + 30} width="54" height="26" fill="oklch(0.3 0.01 250)"/>
      <rect x={x + 10} y={y + 48} width="46" height="4" fill="var(--primary)"/>
    </Block>
    <text x={x - 50} y={y + 50} fill={W.ink} fontSize="15" fontWeight="700">{label}</text>
  </g>;
}

function Breaker({ x, y }: { x: number; y: number }) {
  return <Block x={x} y={y} w={84} h={90}>
    {[0, 1, 2].map(i => <g key={i}><rect x={x + 4 + i * 27} y={y + 6} width="22" height="78" fill="var(--metal-light)" stroke="var(--metal-mid)"/><rect x={x + 8 + i * 27} y={y + 36} width="14" height="12" fill={i === 1 ? "var(--wire-red)" : "var(--metal-dark)"}/></g>)}
  </Block>;
}

function Relay({ x, y }: { x: number; y: number }) {
  return <Block x={x} y={y} w={84} h={80}>
    {[0, 1, 2].map(i => <circle key={i} cx={x + 16 + i * 26} cy={y + 12} r="6" fill="var(--metal-dark)"/>)}
    <circle cx={x + 52} cy={y + 50} r="15" fill="var(--metal-light)" stroke="var(--metal-dark)" strokeWidth="2"/><path d={`M${x + 52} ${y + 50} l8 -8`} stroke="var(--metal-dark)" strokeWidth="2.5"/>
  </Block>;
}

export function DepthSchematic() {
  const wire = (d: string, c: string, w = 3.5) => <path d={d} stroke={c} strokeWidth={w} fill="none" strokeLinejoin="round"/>;
  return <svg viewBox="0 0 860 560" className="h-full w-full" role="img" aria-label="Esquema 2.5D de arranque estrella-triángulo" preserveAspectRatio="xMidYMid meet">
    <Defs/>
    {["L1", "L2", "L3", "N", "PE"].map((n, i) => <text key={n} x={62 + i * 36} y="22" fill={W.ink} fontSize="15" fontWeight="700">{n}</text>)}
    {[0, 1, 2].map(i => wire(`M${72 + i * 36} 30 V80`, W.power))}
    {wire("M180 30 V250 M216 30 V360 H560 V420", W.ctl, 3)}
    {wire("M180 30 V330", "var(--metal-light)", 3)}
    {[0, 1, 2].map(i => wire(`M${72 + i * 27} 180 V210 M${72 + i * 27} 290 V${330 + i * 12} H${600 - i * 10} V430 M${72 + i * 27} ${330 + i * 12} H${230 + i * 6} V420 M${400 + i * 8} ${330 + i * 12} V420`, W.power))}
    {wire("M640 410 V340 H720 V350", W.ctl, 3)}
    {wire("M460 530 H700 V500 M300 530 H460", W.power, 3)}
    <Breaker x={62} y={86}/>
    <text x="160" y="140" fill={W.ink} fontSize="16" fontWeight="700">Q1</text>
    <Relay x={62} y={210}/>
    <text x="160" y="260" fill={W.ink} fontSize="16" fontWeight="700">F1</text>
    <Contactor x={220} y={420} label="KM1"/><Contactor x={380} y={420} label="KM2"/><Contactor x={540} y={420} label="KM3"/>
    <g filter="url(#d-shadow)">
      <rect x="660" y="390" width="40" height="70" rx="6" fill="var(--metal-dark)"/>
      <rect x="690" y="372" width="120" height="106" rx="40" fill="url(#d-motor)"/>
      {[0, 1, 2, 3, 4, 5].map(i => <path key={i} d={`M${712 + i * 14} 378 v94`} stroke="var(--metal-dark)" strokeOpacity=".4" strokeWidth="3"/>)}
      <ellipse cx="700" cy="425" rx="22" ry="50" fill="var(--metal-mid)" stroke="var(--metal-dark)"/>
      <circle cx="754" cy="425" r="20" fill="var(--metal-dark)" stroke="var(--metal-light)" strokeWidth="2"/>
      <text x="743" y="432" fill="var(--metal-light)" fontSize="18" fontWeight="700">M</text>
    </g>
    <text x="820" y="410" fill={W.ink} fontSize="15" fontWeight="700">M1</text><text x="820" y="428" fill={W.ink} fontSize="11">3~ 400V</text>
    <rect x="300" y="14" width="540" height="300" rx="4" stroke="var(--muted-foreground)" strokeDasharray="4 4" fill="none"/>
    {wire("M330 60 V290 H810 M330 290", W.ctl, 2.5)}
    {wire("M410 60 H780 V230 M490 60 V260 M600 60 V260 M700 60 V200", W.blue, 1.5)}
    {wire("M330 200 H700 M490 200 V290 M600 200 V290", W.ctl, 2.5)}
    <g filter="url(#d-shadow)"><circle cx="330" cy="60" r="11" fill="url(#d-red)"/><circle cx="330" cy="130" r="11" fill="url(#d-green)"/></g>
    <text x="350" y="66" fill={W.ink} fontSize="15" fontWeight="700">S0</text><text x="350" y="136" fill={W.ink} fontSize="15" fontWeight="700">S1</text>
    {[{ x: 410, y: 130, n: "KM1" }, { x: 490, y: 130, n: "KM2" }, { x: 600, y: 230, n: "KM3" }, { x: 700, y: 230, n: "KM3" }].map(({ x, y, n }, i) => <g key={i}><path d={`M${x} ${y - 14} l10 26`} stroke={W.ink} strokeWidth="2"/><text x={x + 12} y={y - 6} fill={W.ink} fontSize="13" fontWeight="700">{n}</text></g>)}
    <Block x={740} y={60} w={52} h={46} d={8}><circle cx="766" cy="84" r="14" fill="var(--metal-light)" stroke="var(--metal-dark)" strokeWidth="2"/><path d="M766 84 v-9 M766 84 h7" stroke="var(--metal-dark)" strokeWidth="2"/></Block>
    <text x="740" y="44" fill={W.ink} fontSize="14" fontWeight="700">KT1</text>
  </svg>;
}
