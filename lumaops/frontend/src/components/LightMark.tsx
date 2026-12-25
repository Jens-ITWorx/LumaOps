import { deviceColors, useInventory } from "../lib/inventory";

/** The mark is a small strip that burns in the colours of the real hardware. */
export function LightMark() {
  const { devices } = useInventory();
  const colors = [...new Set(devices.filter((device) => device.online).flatMap((device) => deviceColors(device, 4)).filter((color) => color !== "#000000"))].slice(0, 5);
  return <span className="mark" aria-hidden>{colors.map((color) => <i key={color} style={{ background: color }} />)}</span>;
}
