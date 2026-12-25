import type { Automation, RGBColor } from "../api/types";
import { formatTime } from "../lib/format";
import { Leds } from "./LightTable";

const DAY = 24 * 3_600_000;

/** The coming 24 hours as one strip: every planned scene burns from its start until the next one takes over. */
export function DayStrip({ automations, current, sceneLight, now }: { automations: Automation[]; current: RGBColor[]; sceneLight: (automation: Automation) => RGBColor[]; now: number }) {
  const runs = automations
    .filter((automation) => automation.enabled && automation.next_run_at)
    .map((automation) => ({ id: automation.id, name: automation.name, at: Date.parse(automation.next_run_at!), colors: sceneLight(automation) }))
    .filter((run) => run.at >= now && run.at < now + DAY)
    .sort((a, b) => a.at - b.at);
  const parts = [{ id: "now", name: "Nu", at: now, colors: current }, ...runs];

  return (
    <ol className="day" aria-label="Het licht van de komende 24 uur">
      {parts.map((part, index) => {
        const end = parts[index + 1]?.at ?? now + DAY;
        return (
          <li key={part.id} style={{ flexGrow: Math.max(1, (end - part.at) / 60_000) }}>
            <span className="day__light"><Leds colors={part.colors} /></span>
            <strong>{index ? formatTime(part.at) : "Nu"}</strong>
            <span className="day__name">{index ? part.name : runs.length ? "zoals het nu brandt" : "niets gepland, het licht blijft zoals het is"}</span>
          </li>
        );
      })}
    </ol>
  );
}
