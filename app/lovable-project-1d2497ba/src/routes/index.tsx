import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { LightEditor } from "@/components/light-editor";
import { DepthEditor } from "@/components/depth-editor";
import {
  MousePointer2, Library, Folder, Shapes, Settings2, LineChart, Settings, Play, X, Plus, Search, Filter,
  ChevronRight, ChevronDown, FileText, Pin, SlidersHorizontal, Timer, Maximize2, Cpu, MemoryStick,
  CheckCircle2, Clock, ClipboardList, Minus, Pencil, Square, Type, Hand, Spline, Slash, ArrowLeftRight,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Slider } from "@/components/ui/slider";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/")({
  head: () => ({ meta: [{ title: "cadeMixo — Editor de esquemas eléctricos" }, { name: "description", content: "Editor de esquemas eléctricos con interfaces clara y neón." }, { property: "og:title", content: "cadeMixo — Editor de esquemas eléctricos" }, { property: "og:description", content: "Esquemas eléctricos con interfaces clara y neón." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary_large_image" }] }),
  component: Index,
});

const menus = ["Archivo", "Editar", "Ver", "Simulación", "Herramientas", "Ventana", "Ayuda"];
const rail = [
  { icon: MousePointer2, label: "Editor", active: true }, { icon: Library, label: "Biblioteca" },
  { icon: Folder, label: "Proyectos" }, { icon: Shapes, label: "Símbolos" }, { icon: Settings2, label: "Macros" },
  { icon: LineChart, label: "Mediciones" }, { icon: Settings, label: "Ajustes" },
];
const cats = ["Alimentación", "Protecciones", "Contactores", "Relés", "Pulsadores", "Selectores", "Temporizadores", "Motores", "Señalización", "Bornes", "Auxiliares"];

function Index() {
  const [theme, setTheme] = useState<"neon" | "light" | "depth">("neon");
  const setLight = (on: boolean) => setTheme(on ? "light" : "neon");
  if (theme === "light") return <LightEditor onSwitch={() => setTheme("neon")} onDepth={() => setTheme("depth")} />;
  if (theme === "depth") return <DepthEditor onNeon={() => setTheme("neon")} onLight={() => setTheme("light")} />;
  return (
    <div className="flex h-screen min-h-[760px] flex-col overflow-hidden bg-background text-foreground text-sm">
      {/* Top bar */}
      <header className="flex h-11 shrink-0 items-center gap-4 border-b px-4">
        <div className="flex items-center gap-2">
          <div className="size-6 rounded-full bg-linear-to-br from-primary to-neon-magenta glow" />
          <span className="text-lg font-bold">cadeMixo</span>
          <span className="text-xs text-muted-foreground">v0.17.0</span>
        </div>
        <Button variant="outline" size="sm" className="shrink-0" onClick={() => setLight(true)}><ArrowLeftRight />UI clara</Button>
        <Button variant="outline" size="sm" className="shrink-0" onClick={() => setTheme("depth")}><ArrowLeftRight />UI 2.5D</Button>
        <nav className="flex min-w-0 gap-1 overflow-x-auto">
          {menus.map((m) => (
            <Button key={m} variant={m === "Simulación" ? "secondary" : "ghost"} size="sm"
              className={cn(m === "Simulación" && "border border-primary/50 text-primary glow")}>
              {m === "Simulación" && <Play />}{m}
            </Button>
          ))}
        </nav>
        <div className="ml-auto flex gap-1 text-muted-foreground"><Minus className="size-4" /><Square className="size-4" /><X className="size-4" /></div>
      </header>

      <div className="flex min-h-0 flex-1">
        {/* Rail */}
        <aside className="flex w-20 shrink-0 flex-col items-center gap-2 py-3">
          {rail.map(({ icon: I, label, active }) => (
            <button key={label} className={cn("flex w-16 flex-col items-center gap-1 rounded-lg py-2 text-xs text-muted-foreground hover:bg-accent",
              active && "border border-primary/60 bg-accent text-foreground glow")}>
              <I className="size-5" />{label}
            </button>
          ))}
        </aside>

        <div className="flex min-w-0 flex-1 flex-col">
          {/* File tabs */}
          <div className="flex h-10 items-center gap-2 px-2">
            <Button variant="ghost" size="icon" className="size-8"><FileText /></Button>
            {[["Cuadro_maniobra.cad", true], ["Bomba_alternancia.cad", false]].map(([n, a]) => (
              <div key={n as string} className={cn("flex items-center gap-2 rounded-t-md border-b-2 px-3 py-1.5", a ? "border-primary bg-card" : "border-transparent text-muted-foreground")}>
                <FileText className="size-4" />{n}{a && <X className="size-3.5" />}
              </div>
            ))}
            <Button variant="ghost" size="icon" className="size-8"><Plus /></Button>
          </div>

          <div className="flex min-h-0 flex-1 gap-3 px-2 pb-2">
            {/* Components panel */}
            <section className="flex w-64 shrink-0 flex-col rounded-xl border bg-card/80 p-3">
              <div className="mb-3 flex items-center justify-between font-semibold">Componentes<X className="size-4 text-muted-foreground" /></div>
              <div className="relative mb-2">
                <Search className="absolute left-2.5 top-2.5 size-4 text-muted-foreground" />
                <Input placeholder="Buscar componente..." className="pl-8 pr-8" />
                <Filter className="absolute right-2.5 top-2.5 size-4 text-muted-foreground" />
              </div>
              <div className="flex-1 overflow-auto">
                {cats.map((c) => c === "Contactores" ? (
                  <Collapsible key={c} defaultOpen>
                    <CollapsibleTrigger className="flex w-full items-center gap-2 border-b py-2"><ChevronDown className="size-4" />{c}</CollapsibleTrigger>
                    <CollapsibleContent className="grid grid-cols-2 gap-2 py-2">
                      {["Contactor", "Auxiliar", "Térmico", "Guardamotor"].map((x, i) => (
                        <button key={x} className={cn("flex flex-col items-center gap-1 rounded-lg border bg-secondary py-3 text-xs", i === 0 && "border-primary glow")}>
                          <SlidersHorizontal className="size-6" />{x}
                        </button>
                      ))}
                    </CollapsibleContent>
                  </Collapsible>
                ) : (
                  <div key={c} className="flex items-center gap-2 border-b py-2"><ChevronRight className="size-4" />{c}</div>
                ))}
              </div>
            </section>

            {/* Canvas */}
            <section className="relative min-w-0 flex-1 overflow-hidden rounded-xl grid-bg">
              <Schematic />
              <div className="absolute right-3 top-3 w-56 rounded-lg border bg-card/90 p-3">
                <div className="text-lg font-bold text-primary">Cuadro de maniobra</div>
                <div className="text-muted-foreground">Arranque estrella–triángulo<br />Motor trifásico 15 kW<br />400 V AC · 50 Hz</div>
              </div>
              <div className="absolute right-6 top-36 w-52 space-y-2 rounded-lg border border-dashed border-primary/60 bg-card/80 p-3">
                <div className="font-semibold text-primary">Estados (simulación)</div>
                <State c="bg-neon-green" t="K1 – Energizado" />
                <State c="border-2 border-neon-yellow" t="K2 – Pendiente (10 s)" />
                <State c="bg-muted-foreground" t="K3 – Desenergizado" />
                <div className="flex items-center gap-2"><Timer className="size-4" />T1 – 3,8 s / 10,0 s</div>
              </div>
              <RadialTools />
            </section>

            {/* Right column */}
            <div className="flex w-80 shrink-0 flex-col gap-3">
              <Inspector />
              <Telemetry />
            </div>
          </div>
        </div>
      </div>

      {/* Status bar */}
      <footer className="flex h-11 shrink-0 items-center gap-6 border-t px-4">
        <span className="flex items-center gap-2 text-neon-green"><Play className="size-4 fill-current" />Simulación activa</span>
        <span className="flex items-center gap-2"><Clock className="size-4" />Tiempo: 00:00:27,4</span>
        <span className="flex items-center gap-2"><ClipboardList className="size-4" />Eventos: 12</span>
        <span className="flex items-center gap-2"><CheckCircle2 className="size-4 text-neon-green" />Sin errores</span>
        <div className="ml-auto flex items-center gap-6">
          <span>120 FPS</span>
          <span className="flex items-center gap-2"><Cpu className="size-4" />CPU 6 %</span>
          <span className="flex items-center gap-2"><MemoryStick className="size-4" />RAM 412 MB</span>
          <span className="flex w-40 items-center gap-2">100 %<Slider defaultValue={[50]} className="flex-1" /></span>
        </div>
      </footer>
    </div>
  );
}

function State({ c, t }: { c: string; t: string }) {
  return <div className="flex items-center gap-2"><span className={cn("size-3 rounded-full", c)} />{t}</div>;
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <div className="grid grid-cols-[110px_1fr] items-center gap-2"><span className="text-muted-foreground text-xs">{label}</span>{children}</div>;
}

function Inspector() {
  return (
    <section className="rounded-xl border border-primary/50 bg-card/80 p-3 glow">
      <div className="mb-3 flex items-center gap-2 font-semibold"><SlidersHorizontal className="size-4" />Inspector
        <Pin className="ml-auto size-4 text-primary" /><X className="size-4 text-muted-foreground" /></div>
      <div className="mb-3 flex items-center gap-3">
        <div className="flex size-14 items-center justify-center rounded-lg border bg-secondary"><SlidersHorizontal /></div>
        <div><div className="text-lg font-bold">K1</div><div className="text-muted-foreground">Contactor</div></div>
      </div>
      <Tabs defaultValue="p">
        <TabsList className="w-full"><TabsTrigger value="p">Propiedades</TabsTrigger><TabsTrigger value="s">Simulación</TabsTrigger><TabsTrigger value="n">Notas</TabsTrigger></TabsList>
        <TabsContent value="p" className="space-y-2 pt-2">
          <Field label="Referencia"><Input defaultValue="K1" className="h-8" /></Field>
          <Field label="Tipo"><Select defaultValue="c"><SelectTrigger className="h-8 w-full"><SelectValue placeholder="Contactor" /></SelectTrigger>
            <SelectContent><SelectItem value="c">Contactor</SelectItem><SelectItem value="r">Relé</SelectItem></SelectContent></Select></Field>
          <Field label="Estado"><Select defaultValue="e"><SelectTrigger className="h-8 w-full border-neon-green/60 bg-neon-green/10"><SelectValue placeholder="● Energizado" /></SelectTrigger>
            <SelectContent><SelectItem value="e">● Energizado</SelectItem><SelectItem value="d">○ Desenergizado</SelectItem></SelectContent></Select></Field>
          <Field label="Tensión bobina"><Input defaultValue="230 V AC" className="h-8" /></Field>
          {[["Contactos (3)", false], ["Enlaces", false], ["Datos técnicos", true], ["Apariencia", false]].map(([t, open]) => (
            <Collapsible key={t as string} defaultOpen={open as boolean}>
              <CollapsibleTrigger className="group flex w-full items-center gap-2 border-b py-1.5 font-medium">
                <ChevronRight className="size-4 transition-transform group-data-[state=open]:rotate-90" />{t}</CollapsibleTrigger>
              <CollapsibleContent className="space-y-2 py-2 pl-4">
                {t === "Datos técnicos" ? <>
                  <Field label="In (AC-3)"><Input defaultValue="25 A" className="h-7" /></Field>
                  <Field label="Potencia (400 V)"><Input defaultValue="11 kW" className="h-7" /></Field>
                </> : <span className="text-xs text-muted-foreground">Sin datos</span>}
              </CollapsibleContent>
            </Collapsible>
          ))}
        </TabsContent>
        <TabsContent value="s" className="pt-2 text-muted-foreground">Parámetros de simulación.</TabsContent>
        <TabsContent value="n" className="pt-2 text-muted-foreground">Sin notas.</TabsContent>
      </Tabs>
    </section>
  );
}

function Telemetry() {
  return (
    <section className="rounded-xl border border-primary/50 bg-card/80 p-3 glow">
      <div className="mb-2 flex items-center font-semibold">Telemetría de simulación<Maximize2 className="ml-auto size-4" /></div>
      <div className="flex gap-3">
        <svg viewBox="0 0 200 80" className="h-24 flex-1">
          <path d="M5 70 H30 V15 H60 V70 H95 V15 H110 V70 H150 V15 H195" fill="none" stroke="var(--neon-green)" strokeWidth="2.5" />
          <path d="M5 5 V75 H195" fill="none" stroke="var(--muted-foreground)" strokeWidth="1" />
        </svg>
        <div className="w-20 space-y-1 text-xs">
          {[["K1", "1", true], ["K2", "0"], ["K3", "0"], ["T1", "3,8 s", true]].map(([k, v, on]) => (
            <div key={k as string} className="flex justify-between rounded bg-secondary px-2 py-0.5"><span>{k}</span><span className={cn(on && "text-neon-green")}>{v}</span></div>
          ))}
        </div>
      </div>
    </section>
  );
}

function RadialTools() {
  const tools = [Pencil, Square, Type, Hand, Spline, Slash, Slash];
  return (
    <div className="absolute bottom-6 right-6 size-44 rounded-full border border-primary/50 bg-card/80 glow">
      {tools.map((I, i) => {
        const a = (i / tools.length) * Math.PI * 2 - Math.PI / 2;
        return <I key={i} className="absolute size-5" style={{ left: 88 + Math.cos(a) * 62 - 10, top: 88 + Math.sin(a) * 62 - 10 }} />;
      })}
      <div className="absolute left-1/2 top-1/2 flex size-14 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border border-primary bg-secondary"><MousePointer2 /></div>
    </div>
  );
}

function Schematic() {
  const cy = "var(--neon-cyan)", mg = "var(--neon-magenta)", yl = "var(--neon-yellow)", fg = "var(--foreground)";
  const T = (x: number, y: number, t: string, s = 14, c = fg, w = 600) => <text x={x} y={y} fill={c} fontSize={s} fontWeight={w}>{t}</text>;
  const lamp = (x: number, c: string, n: string, l: string) => (
    <g key={n}><line x1={x} y1={500} x2={x} y2={540} stroke={yl} strokeWidth="2" />
      <circle cx={x} cy={555} r="15" fill="none" stroke={c} strokeWidth="3" />
      <path d={`M${x - 10} ${545}L${x + 10} ${565}M${x + 10} ${545}L${x - 10} ${565}`} stroke={c} strokeWidth="3" />
      {T(x - 10, 595, n)}{T(x - 22, 615, l, 13, fg, 400)}</g>
  );
  const coil = (x: number, n: string, l: string) => (
    <g key={n}><rect x={x - 18} y={445} width="36" height="20" fill="none" stroke={fg} strokeWidth="2" />{T(x + 25, 450, n)}{T(x + 25, 468, l, 12, fg, 400)}</g>
  );
  return (
    <svg viewBox="0 0 700 640" className="absolute inset-0 h-full w-[78%]" preserveAspectRatio="xMinYMin meet">
      {[["L1", 30, cy], ["L2", 55, mg], ["L3", 80, mg], ["N", 105, yl]].map(([n, y, c]) => (
        <g key={n as string}>{T(15, (y as number) + 5, n as string, 16, n === "N" ? yl : cy, 700)}
          <line x1="45" y1={y as number} x2="620" y2={y as number} stroke={c as string} strokeWidth="3" style={{ filter: `drop-shadow(0 0 4px ${c})` }} /></g>
      ))}
      {[[90, yl, 80], [115, mg, 55], [140, cy, 30]].map(([x, c, y]) => (
        <g key={x as number}><line x1={x as number} y1={y as number} x2={x as number} y2="520" stroke={c as string} strokeWidth="3" />
          <rect x={(x as number) - 6} y="165" width="12" height="40" fill="var(--background)" stroke={fg} strokeWidth="2" />
          <line x1={(x as number) - 10} y1="270" x2={x as number} y2="300" stroke={fg} strokeWidth="2.5" /></g>
      ))}
      <rect x="70" y="375" width="90" height="35" fill="var(--background)" stroke={fg} strokeWidth="2" />
      {T(170, 180, "F1")}{T(170, 198, "32 A", 13, fg, 400)}{T(170, 290, "Q1")}{T(170, 308, "63 A", 13, fg, 400)}
      {T(170, 395, "F2")}{T(170, 413, "25–32 A", 13, fg, 400)}
      <circle cx="115" cy="540" r="38" fill="var(--background)" stroke={fg} strokeWidth="3" />{T(100, 552, "M", 32, fg, 800)}
      {T(165, 530, "M1")}{T(165, 548, "15 kW", 13, fg, 400)}{T(165, 566, "3~ 400 V", 13, fg, 400)}
      <path d="M77 540 H45 V585 M32 585 H58 M37 592 H53" stroke="var(--neon-green)" strokeWidth="2" fill="none" />
      <path d="M330 30 V420 M330 420 H630 M460 420 V385 M630 420 V500 M465 420 V445 M630 420 V445 M330 420 V445 M330 270 H420 V360 H330" stroke={cy} strokeWidth="2.5" fill="none" />
      <path d="M465 385 V360 H520" stroke={cy} strokeWidth="2.5" fill="none" />
      <rect x="485" y="365" width="35" height="30" fill="var(--background)" stroke={fg} strokeWidth="2" />
      {T(530, 370, "T1")}{T(530, 388, "10 s", 13, fg, 400)}
      {T(355, 150, "S0")}{T(355, 168, "Paro", 13, fg, 400)}{T(355, 225, "S1")}{T(355, 243, "Marcha", 13, fg, 400)}
      {T(355, 300, "K1")}{T(430, 330, "K1")}{T(475, 412, "K3")}{T(640, 412, "K2")}
      <path d="M330 500 H630" stroke={yl} strokeWidth="2.5" />
      {coil(330, "K1", "Línea")}{coil(465, "K2", "Estrella")}{coil(630, "K3", "Triángulo")}
      {lamp(330, "var(--neon-green)", "H1", "Marcha")}{lamp(435, "var(--neon-yellow)", "H2", "Estrella")}
      {lamp(540, "var(--neon-cyan)", "H3", "Triángulo")}{lamp(635, "var(--neon-red)", "H4", "Fallo")}
    </svg>
  );
}
