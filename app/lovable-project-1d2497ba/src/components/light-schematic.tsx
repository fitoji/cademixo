export function LightSchematic() {
  const ink = "var(--foreground)";
  const paper = "var(--background)";
  const phases = ["var(--phase-live)", "var(--phase-second)", "var(--phase-third)"];
  const label = (x: number, y: number, title: string, detail: string[]) => <g fill={ink}><text x={x} y={y} fontSize="14" fontWeight="700">{title}</text>{detail.map((line, i) => <text key={line} x={x} y={y + 15 + i * 12} fontSize="11">{line}</text>)}</g>;
  const contactor = (x: number, y: number) => <g stroke={ink} strokeWidth="2" fill={paper}><rect x={x} y={y} width="66" height="38" />{[12, 33, 54].map(dx => <g key={dx}><circle cx={x + dx} cy={y - 5} r="3"/><circle cx={x + dx} cy={y + 43} r="3"/><path d={`M${x+dx-4} ${y+12} l6 12 m-3 -12 h6`} fill="none"/></g>)}</g>;
  return <svg viewBox="0 0 840 480" className="h-full w-full" role="img" aria-label="Esquema de arranque estrella-triángulo y circuito de mando" preserveAspectRatio="xMidYMid meet">
    {phases.map((color, i) => <g key={color} stroke={color} strokeWidth="3" fill="none"><path d={`M68 ${28+i*19} H470 M${137+i*22} ${28+i*19} V375`}/><circle cx={137+i*22} cy={28+i*19} r="3" fill={color}/></g>)}
    {["L1","L2","L3"].map((name, i) => <g key={name}><text x="34" y={32+i*19} fill={ink} fontSize="13" fontWeight="700">{name}</text><circle cx="68" cy={28+i*19} r="3.5" fill={paper} stroke={ink} strokeWidth="2"/></g>)}
    {label(54, 120, "Q1", ["Interruptor", "automático", "3P 25 A"])}
    {contactor(125, 112)}
    {label(54, 194, "F1", ["Fusibles", "3P 25 A"])}
    {[137,159,181].map(x => <g key={x} stroke={ink} strokeWidth="2" fill={paper}><rect x={x-6} y="178" width="12" height="35"/><path d={`M${x} 178 v35`}/></g>)}
    {label(54, 290, "KM1", ["Contactor", "de línea"])}
    {contactor(125, 280)}
    {label(54, 357, "RT1", ["Relé térmico", "16–25 A"])}
    <g stroke={ink} strokeWidth="2" fill={paper}><rect x="125" y="350" width="66" height="30"/>{[137,159,181].map(x => <circle key={x} cx={x} cy="365" r="5"/>)}<path d="M137 380 L141 414 M159 380 V412 M181 380 L175 414"/></g>
    <circle cx="159" cy="438" r="31" fill={paper} stroke={ink} strokeWidth="2.5"/><text x="147" y="449" fill={ink} fontSize="29" fontWeight="700">M</text>
    {label(206, 433, "M1", ["Motor trifásico", "7,5 kW · 400 V"])}
    {phases.map((color, i) => <path key={color} d={`M${181-i*22} ${235+i*13} H${505-i*20} V${435-i*16} H${312+i*20} V${294+i*3}`} fill="none" stroke={color} strokeWidth="3"/>)}
    <path d="M312 338 V359 L352 380 M352 338 V359 L312 380" stroke={ink} fill="none" strokeWidth="2"/>
    {contactor(300, 302)}{contactor(452, 302)}
    {label(375, 312, "KM3", ["Contactor", "estrella (Y)"])}{label(533, 312, "KM2", ["Contactor", "triángulo (Δ)"])}
    <rect x="534" y="20" width="290" height="238" rx="8" stroke="var(--muted-foreground)" strokeDasharray="5 3" fill="none"/>
    <text x="546" y="36" fill={ink} fontSize="13" fontWeight="700">Circuito de mando</text>
    <path d="M564 61 V238 H809" stroke={ink} strokeWidth="2" fill="none"/>
    <path d="M564 87 H599 M614 87 H665 M690 87 H758 M665 87 V129 H729 V87" stroke="var(--phase-live)" strokeWidth="2" fill="none"/>
    <path d="M600 80 V94 M614 80 V94 M665 87 L687 76 M688 87 H698 M665 129 L688 119 M689 129 H729" stroke={ink} strokeWidth="2" fill="none"/>
    {label(593, 63, "S0", ["Paro"])}{label(663, 63, "S1", ["Marcha"])}
    <text x="685" y="117" fill={ink} fontSize="10">KM1</text>
    {[{y:76,name:"KM1",text:"KM1"},{y:157,name:"KM3",text:"(Y)"},{y:204,name:"KM2",text:"(Δ)"}].map(({y,name,text}) => <g key={name}><rect x="758" y={y} width="41" height="23" fill={paper} stroke={ink} strokeWidth="2"/><text x="770" y={y-4} fontSize="10" fill={ink}>{name}</text><text x="768" y={y+16} fontSize="11" fill={ink}>{text}</text><path d={`M799 ${y+12} H812`} stroke={ink} strokeWidth="2"/></g>)}
    <rect x="615" y="180" width="25" height="25" fill={paper} stroke={ink} strokeWidth="2"/><path d="M618 201 L637 183 M640 191 H724 V169 H758 M724 191 V216 H758" stroke={ink} strokeDasharray="4 3" fill="none"/>
    {label(647, 185, "KT1", ["Temporizador", "5 s"])}
    <path d="M564 238 H809" stroke="var(--phase-third)" strokeWidth="3"/><text x="546" y="242" fill={ink} fontSize="12">N</text><text x="546" y="64" fill={ink} fontSize="12">L</text>
  </svg>;
}