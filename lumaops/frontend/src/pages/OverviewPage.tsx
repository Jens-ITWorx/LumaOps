import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { api, mutationId } from "../api/client";
import type { Device, DeviceState, RGBColor } from "../api/types";
import { LightTable } from "../components/LightTable";
import { ExactColor, PanelSection, PartChip, Swatches, partsOf, sharedEffects, useRecentColors } from "../components/LightPanel";
import { Dimmer, Pace, Spectrum } from "../components/LightSliders";
import { SceneNameDialog } from "../components/SceneNameDialog";
import { useToast } from "../components/Toast";
import { Button, ErrorPanel, Select } from "../components/ui";
import { formatNumber } from "../lib/format";
import { INVENTORY_KEY, useInventory, useSystemQuery } from "../lib/inventory";
import { usePreferences } from "../lib/preferences";
import { buildTable, effectName, isDark, isEffect, runningEffect, ledColors, level, sameColor, scaleTo, spectrumAt, spectrumPosition, type TablePart } from "../lib/table";
import { describeError } from "../lib/status";
import { cn, colorToHex } from "../lib/utils";

type Draft = Record<string, RGBColor[]>;
const FALLBACK: RGBColor = { red: 255, green: 180, blue: 94 };
const BLACK: RGBColor = { red: 0, green: 0, blue: 0 };

/** The light table: the hardware itself is the interface. */
export function OverviewPage() {
  const queryClient = useQueryClient();
  const { notify } = useToast();
  const { motion } = usePreferences();
  const system = useSystemQuery();
  const { query, devices } = useInventory();
  const [selection, setSelection] = useState<string[]>([]);
  const [speed, setSpeed] = useState(0.5);
  const [effectBusy, setEffectBusy] = useState(false);
  const { recent, remember } = useRecentColors();
  const [brush, setBrush] = useState<RGBColor | null>(null);
  const [brushOnly, setBrushOnly] = useState(false);
  const [naming, setNaming] = useState(false);
  const [draft, setDraft] = useState<Draft>({});
  // Gestures read and write faster than React renders: the refs are the truth, the state draws it.
  const draftRef = useRef<Draft>({});
  const dirty = useRef(new Set<string>());
  const version = useRef<Record<string, number>>({});
  const dimBase = useRef<Draft | null>(null);

  const layout = useMemo(() => buildTable(devices), [devices]);
  const stopped = Boolean(system.data?.emergency_stop);
  // One orchestrated moment: the leds ignite when the table opens.
  const [lit, setLit] = useState(!motion);
  const ready = Boolean(query.data);
  useEffect(() => {
    if (!ready || lit) return;
    const timer = window.setTimeout(() => setLit(true), 160);
    return () => window.clearTimeout(timer);
  }, [lit, ready]);

  const colors = useMemo(() => {
    const perDevice = new Map(devices.map((device) => [device.id, draft[device.id] ?? ledColors(device.state, device.led_count)]));
    return new Map(layout.parts.map((part) => [part.id, lit ? perDevice.get(part.deviceId)!.slice(part.start, part.start + part.count) : ledColors(undefined, part.count)]));
  }, [devices, draft, layout, lit]);

  const chosen = useMemo(() => layout.parts.filter((part) => selection.includes(part.id)), [layout, selection]);
  const targets = useMemo(() => (chosen.length ? chosen.filter((part) => part.writable) : layout.parts.filter((part) => part.global)), [chosen, layout]);

  const deviceById = useCallback((id: string): Device | undefined => devices.find((device) => device.id === id), [devices]);
  const current = useCallback((id: string): RGBColor[] => {
    const device = deviceById(id);
    return draftRef.current[id] ?? ledColors(device?.state, device?.led_count ?? 0);
  }, [deviceById]);

  const write = useCallback((part: TablePart, next: (color: RGBColor, index: number) => RGBColor, from = 0, to = part.count - 1) => {
    const list = [...current(part.deviceId)];
    for (let index = from; index <= to; index += 1) list[part.start + index] = next(list[part.start + index]!, part.start + index);
    draftRef.current = { ...draftRef.current, [part.deviceId]: list };
    dirty.current.add(part.deviceId);
    setDraft(draftRef.current);
  }, [current]);

  /** One command per device, with every led in it. The draft stays until the server confirmed the result. */
  const commit = useCallback(() => {
    const ids = [...dirty.current];
    dirty.current.clear();
    for (const id of ids) {
      const list = draftRef.current[id];
      const device = deviceById(id);
      if (!list || !device) continue;
      const mine = (version.current[id] ?? 0) + 1;
      version.current[id] = mine;
      const send = (state: DeviceState) => api<{ state?: DeviceState }>(`/api/v1/devices/${id}/state`, { method: "POST", headers: { "Idempotency-Key": mutationId() }, body: JSON.stringify({ state }) });
      const uniform = list.every((color) => sameColor(color, list[0]!));
      const off = device.capabilities.power && list.every(isDark);
      const run = async () => {
        try {
          const result = await send(off ? { power: false } : { power: true, colors: uniform ? [list[0]!] : list });
          // Brightness lives in the colours here; a separate hardware dimmer would count it twice.
          if (!off && result.state?.brightness != null && result.state.brightness < 100) await send({ brightness: 100 });
        } catch (error) {
          notify(`${device.alias || device.name} is niet aangepast. ${describeError(error)}`, "danger");
        }
        if (version.current[id] !== mine) return;
        await queryClient.invalidateQueries({ queryKey: INVENTORY_KEY });
        if (version.current[id] !== mine || dirty.current.has(id)) return;
        const rest = { ...draftRef.current };
        delete rest[id];
        draftRef.current = rest;
        setDraft(rest);
      };
      void run();
    }
  }, [deviceById, notify, queryClient]);

  /** A plain click chooses one thing; with shift, ctrl or from the chips it adds to what was chosen. */
  const select = useCallback((id: string | null, add = false) => {
    dimBase.current = null;
    setBrushOnly(false);
    const ids = id === "sticks" ? layout.sticks.map((part) => part.id) : id ? [id] : [];
    setSelection((value) => {
      if (!ids.length) return [];
      const all = ids.every((item) => value.includes(item));
      if (add) return all ? value.filter((item) => !ids.includes(item)) : [...new Set([...value, ...ids])];
      return all && value.length === ids.length ? [] : ids;
    });
    const part = layout.parts.find((item) => item.id === ids[0]);
    const first = part ? current(part.deviceId)[part.start] : undefined;
    if (first && !isDark(first)) setBrush(first);
  }, [current, layout]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || document.querySelector("dialog[open]")) return;
      dimBase.current = null;
      setBrushOnly(false);
      setSelection([]);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  if (query.isError && !query.data) return <ErrorPanel error={query.error} retry={() => void query.refetch()} />;
  if (!query.data) return <div className="light" aria-busy="true" aria-label="Licht laden"><div className="table table--loading" /></div>;
  if (!layout.parts.length) {
    return (
      <div className="view">
        <h1>Nog geen licht</h1>
        <p className="lead">LumaOps heeft geen apparaten met leds gevonden. Laat het opnieuw zoeken of controleer of de hardware aan de container gekoppeld is.</p>
        <Link className="button button--primary" to="/devices">Apparaten zoeken</Link>
      </div>
    );
  }

  // What the panel shows: the chosen leds, or the brush itself.
  const shownParts = chosen.length ? chosen : layout.parts.filter((part) => part.online);
  const leds = shownParts.flatMap((part) => colors.get(part.id) ?? []);
  const on = leds.filter((color) => !isDark(color));
  const firstLit = on[0];
  const activeBrush = brush ?? firstLit ?? FALLBACK;
  const sample = brushOnly ? [activeBrush] : leds;
  const uniform = sample.length > 0 && sample.every((color) => sameColor(color, sample[0]!));
  const top = sample[0] ? level(sample[0]) : 0;
  const evenLevel = sample.length > 0 && sample.every((color) => Math.abs(level(color) - top) < 3);
  const disabled = stopped || (!brushOnly && !targets.length);
  const shown = uniform && top > 4 ? sample[0]! : null;

  /** Colour from a slider position or a swatch; a swatch keeps the brightness that is set now. */
  const paintAll = (next: RGBColor) => {
    dimBase.current = null;
    setBrush(next);
    if (!brushOnly) targets.forEach((part) => write(part, () => next));
  };
  const chooseColor = (position: number) => {
    const strength = brushOnly ? level(activeBrush) / 255 : evenLevel && top > 4 ? top / 255 : 1;
    paintAll(scaleTo(spectrumAt(position), strength));
  };
  const pick = (color: RGBColor, exact: boolean) => {
    const strength = exact ? level(color) / 255 : brushOnly ? level(activeBrush) / 255 : evenLevel && top > 4 ? top / 255 : 1;
    const next = exact ? color : scaleTo(color, strength);
    paintAll(next);
    if (exact) remember(scaleTo(next, 1));
    commit();
  };
  const dim = (value: number) => {
    if (brushOnly) { setBrush(scaleTo(activeBrush, Math.max(0.02, value))); return; }
    // Always dim from the colours at the start of the gesture: repeated rounding would wash hues out.
    dimBase.current ??= Object.fromEntries(targets.map((part) => [part.deviceId, current(part.deviceId)]));
    const base = dimBase.current;
    targets.forEach((part) => write(part, (_, index) => {
      const source = base[part.deviceId]![index]!;
      return scaleTo(isDark(source) ? activeBrush : source, value);
    }));
  };
  const power = (next: boolean) => {
    dimBase.current = null;
    targets.forEach((part) => write(part, () => (next ? activeBrush : BLACK)));
    commit();
  };

  // Effects run on the hardware itself, per device: only those every chosen device knows are offered.
  const effectDevices = partsOf(targets, devices);
  const effects = sharedEffects(effectDevices);
  const running = new Set(effectDevices.map(runningEffect));
  const effect = running.size === 1 && [...running][0] && effects.includes([...running][0]!) ? [...running][0]! : "";
  const modeOf = (device: Device, name: string) => (device.modes ?? []).find((mode) => mode.name === name && isEffect(mode));
  const paced = Boolean(effect) && effectDevices.every((device) => { const mode = modeOf(device, effect); return mode?.speed_min != null && mode.speed_max != null && mode.speed_min !== mode.speed_max; });
  const zoneOnly = chosen.some((part) => part.id.includes(":")) && effectDevices.length === 1;

  const runEffect = async (name: string, pace = speed) => {
    if (!name) { paintAll(activeBrush); commit(); return; }
    setEffectBusy(true);
    const results = await Promise.allSettled(effectDevices.map((device) => {
      const mode = modeOf(device, name)!;
      const state: DeviceState = { power: true, mode_index: mode.index };
      if (mode.colors_min > 0) state.colors = Array.from({ length: mode.colors_min }, () => scaleTo(activeBrush, 1));
      if (mode.speed_min != null && mode.speed_max != null) state.speed = Math.round(mode.speed_min + (mode.speed_max - mode.speed_min) * pace);
      return api(`/api/v1/devices/${device.id}/state`, { method: "POST", headers: { "Idempotency-Key": mutationId() }, body: JSON.stringify({ state }) });
    }));
    setEffectBusy(false);
    const failed = results.filter((result) => result.status === "rejected");
    if (failed.length) notify(`${effectName(name)} is niet overal gestart. ${describeError((failed[0] as PromiseRejectedResult).reason)}`, "danger");
    else notify(`${effectName(name)} loopt op ${effectDevices.length === 1 ? "1 apparaat" : `${effectDevices.length} apparaten`}.`);
    const ids = new Set(effectDevices.map((device) => device.id));
    draftRef.current = Object.fromEntries(Object.entries(draftRef.current).filter(([id]) => !ids.has(id)));
    setDraft(draftRef.current);
    await queryClient.invalidateQueries({ queryKey: INVENTORY_KEY });
  };

  const only = chosen.length === 1 ? chosen[0] : undefined;
  const sticksChosen = layout.sticks.length > 0 && layout.sticks.every((part) => selection.includes(part.id));
  const title = brushOnly ? "Penseel"
    : !chosen.length ? "Alles"
    : only ? only.label
    : sticksChosen && chosen.length === layout.sticks.length ? "Geheugen"
    : `${chosen.length} onderdelen`;
  const note = stopped ? "Vergrendeld"
    : brushOnly ? "Kies een kleur en sleep over de leds."
    : only && !only.online ? "Niet aangesloten"
    : chosen.length && !targets.length ? "Deze leds zijn beveiligd tegen wijzigen."
    : effect ? `${effectName(effect)} kiest zelf de kleuren.`
    : on.length && on.length === leds.length ? `${leds.length === 1 ? "De led is" : `Alle ${formatNumber(leds.length)} leds`} aan`
    : on.length ? `${formatNumber(on.length)} van ${formatNumber(leds.length)} leds aan` : "Uit";
  const rest = layout.parts.filter((part) => part.kind !== "stick");

  return (
    <div className="light">
      <h1 className="sr-only">Licht</h1>
      <LightTable
        layout={layout}
        colors={colors}
        selected={chosen.map((part) => part.id)}
        onSelect={select}
        onPaint={(part, from, to) => { if (stopped) return; dimBase.current = null; write(part, () => activeBrush, from, to); if (!brush) setBrush(activeBrush); }}
        onPaintEnd={commit}
      />
      <aside className="panel" aria-label="Regie">
        <div className="panel__who">
          <div className="panel__title">
            <h2>{title}</h2>
            <button type="button" role="switch" className="power" aria-checked={on.length > 0} aria-label={on.length ? `${title} uitzetten` : `${title} aanzetten`} title={on.length ? "Uitzetten" : "Aanzetten"} disabled={disabled || brushOnly} onClick={() => power(!on.length)}><i /></button>
          </div>
          <p aria-live="polite">{note}{only ? <> <Link to={`/devices/${only.deviceId}`}>Instellingen</Link></> : null}</p>
        </div>

        <PanelSection title="Onderdelen" aside={chosen.length ? <button type="button" className="panel__link" onClick={() => select(null)}>Alles</button> : <span className="panel__hint">Shift-klik voor meer</span>}>
          <div className="chips" role="group" aria-label="Onderdelen kiezen">
            <PartChip label="Alles" colors={layout.parts.filter((part) => part.online).flatMap((part) => colors.get(part.id) ?? [])} pressed={!chosen.length && !brushOnly} onClick={() => select(null)} />
            {layout.sticks.length ? <PartChip label="Geheugen" title={layout.sticksLabel} colors={layout.sticks.flatMap((part) => colors.get(part.id) ?? [])} pressed={sticksChosen} onClick={() => select("sticks", true)} /> : null}
            {rest.map((part) => <PartChip key={part.id} label={part.label} colors={colors.get(part.id) ?? []} pressed={selection.includes(part.id)} disabled={!part.online} onClick={() => select(part.id, true)} />)}
          </div>
        </PanelSection>

        <PanelSection title="Kleur" aside={<output className={cn("panel__value", !uniform && "tool__mixed")}>{uniform ? (top < 5 ? "uit" : colorToHex(sample[0]).toUpperCase()) : "verschillend"}</output>}>
          <Swatches current={shown ? scaleTo(shown, 1) : null} recent={recent} disabled={disabled} onPick={pick} />
          <div className="tune">
          <Spectrum position={shown ? spectrumPosition(shown) : 0} known={Boolean(shown)} disabled={disabled} onChange={chooseColor} onCommit={() => { if (shown) remember(scaleTo(shown, 1)); commit(); }} />
          <ExactColor value={shown} disabled={disabled} onPick={(color) => pick(color, true)} />
          </div>
        </PanelSection>

        <PanelSection title="Helderheid" aside={<output className={cn("panel__value", !evenLevel && "tool__mixed")}>{evenLevel ? `${Math.round((top / 255) * 100)}%` : "verschillend"}</output>}>
          <Dimmer value={top / 255} known={evenLevel} color={shown} disabled={disabled} onChange={dim} onCommit={commit} />
        </PanelSection>

        {effects.length && !brushOnly ? (
          <PanelSection title="Effect" aside={zoneOnly ? <span className="panel__hint">Geldt voor het hele apparaat</span> : undefined}>
            <Select aria-label="Effect" value={effect} disabled={stopped || effectBusy} onChange={(event) => void runEffect(event.target.value)}>
              <option value="">Vaste kleur</option>
              {effects.map((name) => <option key={name} value={name}>{effectName(name)}</option>)}
            </Select>
            {paced ? <Pace value={speed} disabled={stopped || effectBusy} onChange={setSpeed} onCommit={() => void runEffect(effect)} /> : null}
          </PanelSection>
        ) : null}

        <div className="panel__actions">
          <Button variant="secondary" aria-pressed={brushOnly} disabled={stopped} onClick={() => { dimBase.current = null; setSelection([]); setBrushOnly(!brushOnly); }}>Schilderen</Button>
          <Button className="panel__save" onClick={() => setNaming(true)} disabled={!on.length}>Bewaar als scène</Button>
        </div>
      </aside>
      <SceneNameDialog open={naming} onClose={() => setNaming(false)} />
    </div>
  );
}
