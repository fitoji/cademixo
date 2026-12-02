import { useState } from "react";
import { ArrowLeftRight, Box, Folder, Library, Shapes, ToggleLeft, Cpu, Timer, Cog, Shield, Rows3, Tag, Layers, File, FolderOpen, Save, Undo2, Redo2, MousePointer2, Minus, Spline, Circle, Square, Type, Hand, ZoomOut, ZoomIn, Maximize, Grid3X3, Magnet, Play, StopCircle, SkipForward, Search, ChevronDown, ChevronRight, X, Plus, CheckCircle2, Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Slider } from "@/components/ui/slider";
import { DepthSchematic } from "@/components/depth-schematic";

const nav = [["Componentes", Box], ["Proyectos", Folder], ["Librería", Library], ["Símbolos", Shapes], ["Contactos", ToggleLeft], ["Relés", Cpu], ["Temporizadores", Timer], ["Motores", Cog], ["Protecciones", Shield], ["Bornes", Rows3], ["Etiquetas", Tag], ["Macros", Layers]] as const;
const tools = [File, FolderOpen, Save, Undo2, Redo2, MousePointer2, Minus, Spline, Circle, Square, Type, Hand, ZoomOut, ZoomIn, Maximize, Grid3X3, Magnet, Layers];
const signals = [{ n: "S1", c: "bg-wire-control", s: "var(--wire-control)", p: "M0 14 H60 V4 H100 V14 H160 V4 H220", v: 1 }, { n: "KM1", c: "bg-wire-power", s: "var(--wire-power)", p: "M0 14 H90 V4 H220", v: 1 }, { n: "KM2", c: "bg-wire-blue", s: "var(--wire-blue)", p: "M0 14 H100 V4 H180 V14 H220", v: 0 }, { n: "KM3", c: "bg-wire-violet", s: "var(--wire-violet)", p: "M0 14 H130 V4 H220", v: 1 }, { n: "M1", c: "bg-wire-control", s: "var(--wire-control)", p: "M0 14 H100 V4 H220", v: 1 }];
const states = [["KM1", "Contactor principal", true], ["KM2", "Contactor estrella", false], ["KM3", "Contactor triángulo", true], ["KT1", "Temporizador (t = 10 s)", null], ["M1", "Motor trifásico", true]] as const;
const events = [["00:00:00,000", "Inicio de simulación"], ["00:00:02,314", "S1 activado"], ["00:00:02,320", "KM1 energizado"], ["00:00:02,325", "KM2 energizado (estrella)"], ["00:00:12,331", "KT1 finalizado"], ["00:00:12,337", "KM2 desenergizado"]];

export function DepthEditor({ onNeon, onLight }: { onNeon: () => void; onLight: () => void }) {
  const [running, setRunning] = useState(true);
  return <div className="depth-editor flex h-dvh min-h-[700px] flex-col bg-background text-foreground text-xs">
    <header className="flex h-10 shrink-0 items-center gap-3 border-b px-4">
      <span className="text-lg font-bold">cadeMixo</span>
      <nav className="hidden min-w-0 flex-1 gap-1 xl:flex">{["Archivo", "Editar", "Ver", "Insertar", "Simulación", "Diagnóstico", "Herramientas", "Ventana", "Ayuda"].map(m => <Button key={m} variant="ghost" size="sm">{m}</Button>)}</nav>
      <div className="ml-auto flex items-center gap-2"><Button variant="outline" size="sm" onClick={onNeon}><ArrowLeftRight/>UI neón</Button><Button variant="outline" size="sm" onClick={onLight}><ArrowLeftRight/>UI clara</Button></div>
    </header>
    <div className="flex h-12 shrink-0 items-center gap-1 border-b px-3">
      <div className="flex min-w-0 flex-1 gap-1 overflow-x-auto">{tools.map((Icon, i) => <Button key={i} size="icon" variant={i === 5 ? "default" : "ghost"} className="shrink-0"><Icon/></Button>)}</div>
      <Select defaultValue="edit"><SelectTrigger className="h-8 w-28 shrink-0"><SelectValue/></SelectTrigger><SelectContent><SelectItem value="edit">Edición</SelectItem><SelectItem value="view">Vista</SelectItem></SelectContent></Select>
      <Button size="sm" className="shrink-0" onClick={() => setRunning(!running)}><Play/>{running ? "Simulación" : "Simular"}</Button>
    </div>
    <main className="depth-grid grid min-h-0 flex-1 gap-2 p-2">
      <aside className="depth-nav depth-raised row-span-1 overflow-auto rounded-lg bg-card p-1">{nav.map(([n, Icon], i) => <button key={n} className={`flex w-full items-center gap-2 rounded-md px-3 py-2.5 text-left ${i === 0 ? "bg-primary text-primary-foreground" : "hover:bg-muted"}`}><Icon className="size-4 shrink-0"/>{n}</button>)}</aside>
      <aside className="depth-hide depth-raised overflow-auto rounded-lg bg-card p-3">
        <h2 className="mb-2 text-sm font-bold">Componentes</h2>
        <div className="relative mb-2"><Input aria-label="Buscar componente" placeholder="Buscar componente..." className="h-8 pr-7 text-xs"/><Search className="absolute right-2 top-2.5 size-3.5 text-muted-foreground"/></div>
        {["Alimentación", "Protecciones", "Contactores", "Relés", "Temporizadores", "Motores", "Pulsadores", "Selectores", "Señalización", "Bornes", "Auxiliares"].map(c => c === "Contactores"
          ? <details key={c} open className="border-b py-1.5"><summary className="flex cursor-pointer list-none items-center gap-2 font-semibold"><ChevronDown className="size-3"/>{c}</summary><div className="grid grid-cols-2 gap-2 py-2">{["Contactor 3P", "Contactor 4P", "Inversor", "Estrella-Triángulo"].map(n => <button key={n} className="depth-raised flex h-20 flex-col items-center justify-center gap-2 rounded-md border bg-muted text-[10px] hover:border-primary"><Cpu className="size-7"/>{n}</button>)}</div></details>
          : <div key={c} className="flex items-center gap-2 border-b py-1.5 font-semibold"><ChevronRight className="size-3"/>{c}</div>)}
      </aside>
      <section className="flex min-h-0 min-w-0 flex-col">
        <div className="flex h-8 shrink-0 items-end overflow-hidden">{["Arranque_estrella_triangulo.cad", "Bomba_impulsion.cad", "Cinta_transportadora.cad"].map((n, i) => <span key={n} className={`flex h-full items-center gap-2 px-3 ${i === 0 ? "rounded-t-md border-b-2 border-primary bg-card text-primary" : "hidden text-muted-foreground lg:flex"}`}><span className="truncate">{n}</span><X className="size-3 shrink-0"/></span>)}<Button variant="ghost" size="icon" className="size-8"><Plus/></Button></div>
        <div className="depth-canvas depth-raised min-h-0 flex-1 rounded-lg border p-2"><DepthSchematic/></div>
      </section>
      <aside className="depth-hide depth-raised min-h-0 overflow-auto rounded-lg bg-card p-2">
        <Tabs defaultValue="diag"><TabsList className="w-full"><TabsTrigger value="insp">Inspector</TabsTrigger><TabsTrigger value="diag">Diagnóstico</TabsTrigger><TabsTrigger value="sim">Simulación</TabsTrigger></TabsList>
          <TabsContent value="diag" className="space-y-2">
            <div className="flex items-center gap-2 rounded-md bg-muted p-2"><CheckCircle2 className="size-6 shrink-0 text-primary"/><div className="min-w-0"><strong>{running ? "Simulación en ejecución" : "Simulación en pausa"}</strong><p className="text-muted-foreground">Circuito OK · Sin fallos</p></div><span className="ml-auto rounded border bg-background px-2 py-1 font-mono">00:00:18,430</span></div>
            <h3 className="flex items-center gap-1 font-semibold"><ChevronDown className="size-3"/>Señales (tiempo real)</h3>
            {signals.map(s => <div key={s.n} className="grid grid-cols-[12px_36px_1fr_12px] items-center gap-2"><span className={`size-2.5 rounded-sm ${s.c}`}/><span>{s.n}</span><svg viewBox="0 0 220 18" className="h-4 w-full" preserveAspectRatio="none"><path d={s.p} stroke={s.s} strokeWidth="2" fill="none"/></svg><span>{s.v}</span></div>)}
            <h3 className="flex items-center gap-1 pt-1 font-semibold"><ChevronDown className="size-3"/>Estados</h3>
            {states.map(([k, d, on]) => <div key={k} className="grid grid-cols-[34px_1fr_auto] gap-2"><strong>{k}</strong><span className="truncate">{d}</span><span className={`flex items-center gap-1 ${on ? "text-primary" : ""}`}>{on === null ? <><Check className="size-3"/>Finalizado</> : <><span className={`size-2 rounded-full ${on ? "bg-primary" : "bg-muted-foreground"}`}/>{on ? "Energizado" : "Desenergizado"}</>}</span></div>)}
            <h3 className="flex items-center gap-1 pt-1 font-semibold"><ChevronDown className="size-3"/>Medidas</h3>
            <div className="grid grid-cols-3 gap-2">{[["Tensión (L-L)", "400 V", 75], ["Corriente (M1)", "14,8 A", 70], ["Potencia", "7,5 kW", 100]].map(([l, v, p]) => <div key={l} className="rounded-md border bg-muted p-2"><p className="truncate text-muted-foreground">{l}</p><strong className="text-lg">{v}</strong><div className="mt-1 h-1.5 rounded bg-background"><div className="h-full rounded bg-primary" style={{ width: `${p}%` }}/></div></div>)}</div>
          </TabsContent>
          <TabsContent value="insp" className="p-2">KM1 · Contactor 3P · 400 V AC</TabsContent>
          <TabsContent value="sim" className="p-2">Modo de arranque: Estrella → Triángulo (10 s)</TabsContent>
        </Tabs>
      </aside>
      <section className="depth-hide depth-raised col-span-2 rounded-lg bg-card p-3">
        <h2 className="mb-3 font-bold">Controles virtuales</h2>
        <div className="grid grid-cols-3 gap-2">{[["S1", "Marcha", "url(#)"], ["S0", "Paro", ""], ["S2", "Manual / Auto", ""]].map(([k, l], i) => <button key={k} className="depth-raised flex flex-col items-center gap-2 rounded-md border bg-muted py-3"><span className={`size-12 rounded-full border-4 border-background ${i === 0 ? "bg-primary" : i === 1 ? "bg-wire-red" : "bg-secondary"}`} style={{ boxShadow: "inset -4px -6px 10px oklch(0 0 0 / 45%), inset 4px 4px 8px oklch(1 0 0 / 30%)" }}/><span className="text-center"><strong>{k}</strong><br/>{l}</span></button>)}</div>
      </section>
      <section className="depth-raised min-w-0 rounded-lg bg-card p-3">
        <h2 className="mb-2 font-bold">Timeline de simulación</h2>
        <div className="mb-2 flex items-center gap-1"><Button size="icon" className="size-7" onClick={() => setRunning(!running)}><Play/></Button><Button size="icon" variant="secondary" className="size-7"><StopCircle/></Button><Button size="icon" variant="secondary" className="size-7"><SkipForward/></Button><span className="ml-2 rounded border px-2 py-1">× 1,0</span></div>
        <div className="space-y-1.5">{[["KM1", "bg-wire-power", "13%", "87%"], ["KM2", "bg-wire-blue", "24%", "14%"], ["KM3", "bg-wire-violet", "57%", "40%"], ["M1", "bg-wire-control", "0%", "100%"]].map(([n, c, l, w]) => <div key={n} className="grid grid-cols-[36px_1fr] items-center"><span>{n}</span><div className="relative h-2.5 rounded bg-muted"><div className={`absolute h-full rounded ${c}`} style={{ left: l, width: w }}/><div className="absolute -top-1 h-4.5 w-0.5 bg-primary" style={{ left: "61%" }}/></div></div>)}</div>
      </section>
      <section className="depth-hide depth-raised overflow-auto rounded-lg bg-card p-3">
        <h2 className="mb-2 font-bold">Eventos</h2>
        {events.map(([t, e]) => <div key={t} className="grid grid-cols-[10px_90px_1fr] items-center gap-2 py-0.5"><span className="size-2 rounded-full bg-primary"/><span className="font-mono">{t}</span><span className="truncate">{e}</span></div>)}
      </section>
    </main>
    <footer className="flex h-8 shrink-0 items-center gap-4 border-t px-4 text-[11px]"><span className="flex items-center gap-2"><span className="size-2.5 rounded-full bg-primary"/>{running ? "Simulación activa" : "Simulación en pausa"}</span><span className="hidden sm:inline">Revisión: 248</span><span className="hidden sm:inline">9.577 elementos</span><span className="ml-auto hidden md:inline">120 FPS</span><span className="hidden md:inline">Cuadrícula: 10 mm</span><span>100 %</span><Slider defaultValue={[60]} className="w-24" aria-label="Zoom"/></footer>
  </div>;
}
