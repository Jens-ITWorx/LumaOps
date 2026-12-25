import { Link } from "react-router-dom";
import type { Device } from "../api/types";
import { formatNumber } from "../lib/format";
import { deviceLabel } from "../lib/inventory";
import { ledColors } from "../lib/table";
import { DeviceArtFor, artKind } from "./DeviceArt";
import { Leds } from "./LightTable";

/** A device is recognised by its own light; words only add what the light cannot say. */
export function DeviceCard({ device, moduleLabel, memory }: { device: Device; moduleLabel?: string; memory?: Device[] }) {
  const notes = [device.online ? null : "niet aangesloten", device.room_name, device.read_only ? "alleen lezen" : null, device.blocked ? "geblokkeerd" : null, device.favorite ? "favoriet" : null].filter(Boolean);
  return (
    <Link to={`/devices/${device.id}`} className="device">
      {artKind(device) ? <DeviceArtFor device={device} memory={memory} /> : <Leds colors={ledColors(device.online ? device.state : undefined, device.led_count || 1)} haze={false} />}
      <strong>{moduleLabel || deviceLabel(device)}</strong>
      <span>{formatNumber(device.led_count)} leds{notes.length ? `, ${notes.join(", ")}` : ""}</span>
    </Link>
  );
}
