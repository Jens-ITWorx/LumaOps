import { Link } from "react-router-dom";
import type { DeviceGroup } from "../api/types";
import { ledColors } from "../lib/table";
import { DeviceArt, memoryModules } from "./DeviceArt";
import { Leds } from "./LightTable";

export function DeviceGroupCard({ group }: { group: DeviceGroup }) {
  const memory = group.devices.length > 0 && group.devices.every((device) => device.device_type === "dram");
  return (
    <Link to={`/device-groups/${group.id}`} className="device">
      {memory
        ? <DeviceArt kind="memory" colors={[]} {...memoryModules(group.devices)} />
        : <Leds colors={group.devices.flatMap((device) => ledColors(device.online ? device.state : undefined, device.led_count))} haze={false} />}
      <strong>{group.name}</strong>
      <span><span>{group.module_count} modules, {group.led_count} leds</span>{group.online_count < group.module_count ? `, ${group.online_count} aangesloten` : ""}{group.mixed ? ", verschillend ingesteld" : ""}</span>
    </Link>
  );
}
