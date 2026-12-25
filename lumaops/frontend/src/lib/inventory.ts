import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { api } from "../api/client";
import type { Device, DeviceGroup, Page, Room, SystemStatus } from "../api/types";
import { colorToHex } from "./utils";

/**
 * The one source of truth for inventory figures. Every counter, lens, the chain view
 * and the ambient glow are derived from this same list, so they can never disagree.
 * Hidden devices are included (as /system counts them) and filtered per view.
 */
export const INVENTORY_KEY = ["devices", "all"] as const;

export function useInventoryQuery() {
  return useQuery({
    queryKey: INVENTORY_KEY,
    queryFn: () => api<Page<Device>>("/api/v1/devices?limit=500&include_hidden=true"),
  });
}

/** Same cache entry as the inventory (one request), with hidden devices filtered out for pickers and lists. */
export function useVisibleDevicesQuery() {
  return useQuery({
    queryKey: INVENTORY_KEY,
    queryFn: () => api<Page<Device>>("/api/v1/devices?limit=500&include_hidden=true"),
    select: (page: Page<Device>) => ({ ...page, items: page.items.filter((device) => !device.hidden) }),
  });
}

export function useDeviceGroupsQuery() {
  return useQuery({ queryKey: ["device-groups"], queryFn: () => api<DeviceGroup[]>("/api/v1/device-groups") });
}

export function useRoomsQuery() {
  return useQuery({ queryKey: ["rooms"], queryFn: () => api<Room[]>("/api/v1/rooms") });
}

export function useSystemQuery() {
  return useQuery({ queryKey: ["system"], queryFn: () => api<SystemStatus>("/api/v1/system"), refetchInterval: 30_000 });
}

export interface InventoryFigures {
  total: number;
  online: number;
  offline: number;
  hidden: number;
  readOnly: number;
  blocked: number;
  leds: number;
  onlineLeds: number;
  /** Leds of online devices that are powered and not black: what actually burns. */
  litLeds: number;
  lit: number;
  /** Online, RGB-capable and writable: exactly the set a global colour command targets. */
  writable: Device[];
}

export function deriveFigures(devices: Device[]): InventoryFigures {
  const online = devices.filter((device) => device.online);
  return {
    total: devices.length,
    online: online.length,
    offline: devices.length - online.length,
    hidden: devices.filter((device) => device.hidden).length,
    readOnly: devices.filter((device) => device.read_only).length,
    blocked: devices.filter((device) => device.blocked).length,
    leds: devices.reduce((sum, device) => sum + (device.led_count ?? 0), 0),
    onlineLeds: online.reduce((sum, device) => sum + (device.led_count ?? 0), 0),
    litLeds: online.filter(isLit).reduce((sum, device) => sum + (device.led_count ?? 0), 0),
    lit: online.filter(isLit).length,
    writable: online.filter((device) => device.capabilities?.rgb && !device.read_only && !device.blocked),
  };
}

export function useInventory() {
  const query = useInventoryQuery();
  const devices = query.data?.items;
  const figures = useMemo(() => deriveFigures(devices ?? []), [devices]);
  return { query, devices: devices ?? [], figures };
}

/** Powered and showing at least one non-black colour (or reported on without colour data). */
export function isLit(device: Pick<Device, "state">): boolean {
  if (device.state?.power === false) return false;
  const colors = device.state?.colors ?? [];
  if (!colors.length) return device.state?.power === true;
  return colors.some((color) => color.red + color.green + color.blue > 0);
}

/** Distinct desired colours of a device, in LED order, capped for display. */
export function deviceColors(device: Pick<Device, "state">, max = 12): string[] {
  if (device.state?.power === false) return [];
  const colors = device.state?.colors ?? [];
  const unique: string[] = [];
  for (const color of colors) {
    const hex = colorToHex(color);
    if (unique[unique.length - 1] !== hex) unique.push(hex);
    if (unique.length >= max) break;
  }
  return unique;
}

export function deviceLabel(device: Pick<Device, "alias" | "name">): string {
  return device.alias || device.name;
}
