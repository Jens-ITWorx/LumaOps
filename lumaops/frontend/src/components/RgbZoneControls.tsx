import { Fan } from "lucide-react";
import { useEffect, useState } from "react";
import type { DeviceState, DeviceZone, RGBColor } from "../api/types";
import { colorToHex, hexToColor } from "../lib/utils";
import { Badge, Button, Card, Field, Input, Select } from "./ui";

type ZonePattern = "static" | "rainbow" | "alternating" | "off";

interface ZoneDraft {
  pattern: ZonePattern;
  primary: string;
  secondary: string;
}

interface RgbZoneControlsProps {
  targetKey: string;
  zones: DeviceZone[];
  state: DeviceState;
  pendingZone?: number;
  disabled: boolean;
  onApply: (zoneIndex: number, state: DeviceState) => void;
}

export function RgbZoneControls({
  targetKey,
  zones,
  state,
  pendingZone,
  disabled,
  onApply,
}: RgbZoneControlsProps) {
  const [drafts, setDrafts] = useState<Record<number, ZoneDraft>>({});

  useEffect(() => {
    setDrafts(Object.fromEntries(zones.map((zone) => [zone.index, {
      pattern: "static",
      primary: zoneColor(state, zone),
      secondary: "#00c2a8",
    }])));
  }, [state, targetKey, zones]);

  const update = (zoneIndex: number, patch: Partial<ZoneDraft>) => {
    setDrafts((current) => ({
      ...current,
      [zoneIndex]: {
        ...(current[zoneIndex] ?? { pattern: "static", primary: "#5660ff", secondary: "#00c2a8" }),
        ...patch,
      },
    }));
  };

  return <div className="argb-zone-list">
    {zones.map((zone) => {
      const draft = drafts[zone.index] ?? { pattern: "static", primary: "#5660ff", secondary: "#00c2a8" };
      const automaticLedCount = zone.leds_min === zone.leds_max ? zone.led_count : zone.leds_max;
      const colors = patternColors(draft, automaticLedCount);
      return <Card className="argb-zone-card" data-testid={`argb-zone-${zone.index}`} key={zone.index}>
        <div className="argb-zone-card__heading">
          <span><Fan size={19} /></span>
          <div><h3>{zone.name}</h3><p>Individuele Aura-zone</p></div>
          <Badge tone="success">Alle {automaticLedCount} leds</Badge>
        </div>
        <Field label={`Modus voor ${zone.name}`}>
          <Select aria-label={`Modus voor ${zone.name}`} value={draft.pattern} onChange={(event) => update(zone.index, { pattern: event.target.value as ZonePattern })}>
            <option value="static">Vaste kleur</option>
            <option value="rainbow">Regenboogpatroon</option>
            <option value="alternating">Afwisselende kleuren</option>
            <option value="off">Uit</option>
          </Select>
        </Field>
        {draft.pattern !== "off" && draft.pattern !== "rainbow" ? <Field label="Hoofdkleur">
          <div className="large-color">
            <input aria-label={`Hoofdkleur voor ${zone.name} kiezen`} type="color" value={validColor(draft.primary)} onChange={(event) => update(zone.index, { primary: event.target.value })} />
            <Input aria-label={`Hoofdkleur voor ${zone.name}`} value={draft.primary.toUpperCase()} onChange={(event) => update(zone.index, { primary: event.target.value })} />
          </div>
        </Field> : null}
        {draft.pattern === "alternating" ? <Field label="Tweede kleur">
          <div className="large-color">
            <input aria-label={`Tweede kleur voor ${zone.name} kiezen`} type="color" value={validColor(draft.secondary)} onChange={(event) => update(zone.index, { secondary: event.target.value })} />
            <Input aria-label={`Tweede kleur voor ${zone.name}`} value={draft.secondary.toUpperCase()} onChange={(event) => update(zone.index, { secondary: event.target.value })} />
          </div>
        </Field> : null}
        <p className="mode-hint">De volledige header wordt automatisch gebruikt; een LED-aantal ingeven is niet nodig.</p>
        <Button className="full-width" busy={pendingZone === zone.index} disabled={disabled || pendingZone != null} onClick={() => onApply(zone.index, { power: true, colors })}>
          Alleen {zone.name} toepassen
        </Button>
      </Card>;
    })}
  </div>;
}

function zoneColor(state: DeviceState, zone: DeviceZone) {
  return colorToHex(state.colors?.[zone.start_index ?? 0] ?? state.colors?.[0]);
}

function patternColors(draft: ZoneDraft, count: number): RGBColor[] {
  if (draft.pattern === "off") return [{ red: 0, green: 0, blue: 0 }];
  if (draft.pattern === "static") return [hexToColor(validColor(draft.primary))];
  if (draft.pattern === "alternating") {
    const colors = [hexToColor(validColor(draft.primary)), hexToColor(validColor(draft.secondary))];
    return Array.from({ length: count }, (_, index) => colors[index % colors.length]!);
  }
  return Array.from({ length: count }, (_, index) => hslToRgb(index / Math.max(1, count)));
}

function hslToRgb(hue: number): RGBColor {
  const channel = (offset: number) => {
    const value = (offset + hue * 6) % 6;
    return Math.round(255 * (1 - Math.max(0, Math.min(value, 4 - value, 1))));
  };
  return { red: channel(5), green: channel(3), blue: channel(1) };
}

function validColor(value: string) {
  return /^#[0-9a-f]{6}$/i.test(value) ? value : "#000000";
}
