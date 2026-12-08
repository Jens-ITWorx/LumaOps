import { Power } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { Capabilities, DeviceMode, DeviceState } from "../api/types";
import { hexToColor, colorToHex } from "../lib/utils";
import { Button, Card, CardHeader, Field, Input, Select } from "./ui";

const DIRECTION_FLAGS = 2 | 4 | 8;

interface RgbControlPanelProps {
  targetKey: string;
  capabilities: Capabilities;
  state: DeviceState;
  modes: DeviceMode[];
  pending: boolean;
  disabled: boolean;
  onApply: (state: DeviceState) => void;
}

export function RgbControlPanel({
  targetKey,
  capabilities,
  state,
  modes,
  pending,
  disabled,
  onApply,
}: RgbControlPanelProps) {
  const defaultColorMode = findColorMode(modes);
  const [modeIndex, setModeIndex] = useState<number | undefined>(
    state.mode_index ?? defaultColorMode?.index,
  );
  const [colors, setColors] = useState<string[]>(() => stateColors(state, modes));
  const [brightness, setBrightness] = useState(state.brightness ?? 100);
  const [speed, setSpeed] = useState(state.speed ?? 0);
  const [direction, setDirection] = useState(state.direction ?? 0);
  const synchronizedTarget = useRef("");
  const dirty = useRef(false);

  useEffect(() => {
    const changedTarget = synchronizedTarget.current !== targetKey;
    if (!changedTarget && dirty.current) return;
    synchronizedTarget.current = targetKey;
    dirty.current = false;
    const nextModeIndex = state.mode_index ?? findColorMode(modes)?.index;
    setModeIndex(nextModeIndex);
    setColors(stateColors({ ...state, mode_index: nextModeIndex }, modes));
    setBrightness(state.brightness ?? 100);
    setSpeed(state.speed ?? modes.find((mode) => mode.index === nextModeIndex)?.speed_min ?? 0);
    setDirection(state.direction ?? 0);
  }, [modes, state, targetKey]);

  const selectedMode = modes.find((mode) => mode.index === modeIndex);
  const colorSlots = modeColorSlots(selectedMode, capabilities.rgb);
  const applyColorSlots = colorSlots;
  const supportsDirection = Boolean((selectedMode?.flags ?? 0) & DIRECTION_FLAGS);
  const supportsSpeed = selectedMode?.speed_min != null && selectedMode.speed_max != null;

  const selectMode = (nextIndex: number) => {
    dirty.current = true;
    const nextMode = modes.find((mode) => mode.index === nextIndex);
    setModeIndex(nextIndex);
    setColors(resizeColors(colors, modeColorSlots(nextMode, capabilities.rgb)));
    setSpeed(clamp(state.speed ?? nextMode?.speed_min ?? 0, nextMode?.speed_min, nextMode?.speed_max));
    setBrightness(state.brightness ?? 100);
    setDirection(state.direction ?? 0);
  };

  const updateColor = (index: number, value: string) => {
    dirty.current = true;
    const next = resizeColors(colors, Math.max(colorSlots, index + 1));
    next[index] = value;
    setColors(next);
    if (selectedMode?.name.toLocaleLowerCase() === "direct" && defaultColorMode) {
      setModeIndex(defaultColorMode.index);
    }
  };

  const apply = () => {
    const command: DeviceState = { power: true };
    if (modeIndex != null) command.mode_index = modeIndex;
    if (applyColorSlots) command.colors = colors.slice(0, applyColorSlots).map(hexToColor);
    if (selectedMode?.brightness) command.brightness = brightness;
    if (supportsSpeed) command.speed = speed;
    if (supportsDirection) command.direction = direction;
    dirty.current = false;
    onApply(command);
  };

  return <Card className="control-panel">
    <CardHeader title="Bediening" description="Elke modus gebruikt uitsluitend de parameters die de hardware ondersteunt." />
    <div className="power-actions">
      <Button onClick={() => onApply({ power: true })} disabled={!capabilities.power || disabled}>
        <Power size={16} /> Aan
      </Button>
      <Button variant="secondary" onClick={() => onApply({ power: false })} disabled={!capabilities.power || disabled}>
        Uit
      </Button>
    </div>
    {capabilities.effect && modes.length ? <Field label="Effectmodus">
      <Select aria-label="Effectmodus" value={modeIndex ?? ""} onChange={(event) => selectMode(Number(event.target.value))}>
        {modes.map((mode) => <option key={mode.index} value={mode.index}>{mode.name}</option>)}
      </Select>
    </Field> : null}
    {colorSlots ? <Field label={colorSlots > 1 ? "Effectkleuren" : "Statische kleur"}>
      <div className="effect-colors">
        {resizeColors(colors, colorSlots).map((color, index) => <div className="effect-color" key={`${targetKey}-color-${index}`}>
          {colorSlots > 1 ? <span>Kleur {index + 1}</span> : null}
          <div className="large-color">
            <input aria-label={`Kleur ${index + 1} kiezen`} type="color" value={validColor(color)} onChange={(event) => updateColor(index, event.target.value)} />
            <Input aria-label={`Kleur ${index + 1}`} value={color.toUpperCase()} onChange={(event) => updateColor(index, event.target.value)} />
          </div>
        </div>)}
      </div>
    </Field> : <p className="mode-hint">Deze hardwaremodus genereert zijn kleuren automatisch.</p>}
    {selectedMode?.brightness ? <Field label={`Helderheid · ${brightness}%`}>
      <input aria-label="Helderheid" className="range" type="range" min="0" max="100" value={brightness} onChange={(event) => { dirty.current = true; setBrightness(Number(event.target.value)); }} />
    </Field> : null}
    {supportsSpeed ? <Field label={`Snelheid · ${speed}`}>
      <input aria-label="Snelheid" className="range" type="range" min={selectedMode.speed_min ?? 0} max={selectedMode.speed_max ?? 0} value={speed} onChange={(event) => { dirty.current = true; setSpeed(Number(event.target.value)); }} />
    </Field> : null}
    {supportsDirection ? <Field label="Richting">
      <Select aria-label="Richting" value={direction} onChange={(event) => { dirty.current = true; setDirection(Number(event.target.value)); }}>
        <option value={0}>Vooruit</option>
        <option value={1}>Achteruit</option>
      </Select>
    </Field> : null}
    <Button className="full-width" onClick={apply} busy={pending} disabled={disabled}>
      Instellingen toepassen
    </Button>
  </Card>;
}

function findColorMode(modes: DeviceMode[]) {
  return modes.find((mode) => mode.name.toLocaleLowerCase() === "custom")
    ?? modes.find((mode) => mode.name.toLocaleLowerCase() === "static")
    ?? modes.find((mode) => mode.name.toLocaleLowerCase() === "direct");
}

function modeColorSlots(mode: DeviceMode | undefined, rgb: boolean) {
  if (!rgb) return 0;
  if (!mode) return 1;
  if (mode.colors_min > 0) return mode.colors_min;
  return ["direct", "custom"].includes(mode.name.toLocaleLowerCase()) ? 1 : 0;
}

function stateColors(state: DeviceState, modes: DeviceMode[]) {
  const mode = modes.find((candidate) => candidate.index === state.mode_index);
  const count = modeColorSlots(mode, true);
  const values = (state.colors ?? []).map(colorToHex);
  return resizeColors(values.length ? values : ["#5660ff"], count || 1);
}

function resizeColors(colors: string[], count: number) {
  if (!count) return [];
  const seed = colors[0] ?? "#5660ff";
  return Array.from({ length: count }, (_, index) => colors[index] ?? seed);
}

function validColor(value: string) {
  return /^#[0-9a-f]{6}$/i.test(value) ? value : "#000000";
}

function clamp(value: number, minimum: number | null | undefined, maximum: number | null | undefined) {
  return Math.max(minimum ?? value, Math.min(maximum ?? value, value));
}
