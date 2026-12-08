export type HealthStatus = "healthy" | "degraded" | "unhealthy" | "unknown";

export interface ErrorEnvelope {
  error: {
    code: string;
    message: string;
    request_id: string;
    details: Record<string, unknown>;
    recovery: string[];
  };
}

export interface Page<T> {
  items: T[];
  total: number;
  limit: number;
  offset: number;
}

export interface RGBColor {
  red: number;
  green: number;
  blue: number;
}

export interface DeviceState {
  power?: boolean | null;
  brightness?: number | null;
  colors?: RGBColor[] | null;
  mode?: string | null;
  mode_index?: number | null;
  speed?: number | null;
  direction?: number | null;
  zone_index?: number | null;
  led_index?: number | null;
}

export interface Capabilities {
  power: boolean;
  restore: boolean;
  rgb: boolean;
  brightness: boolean;
  color_temperature: boolean;
  effect: boolean;
  speed: boolean;
  direction: boolean;
  multiple_colors: boolean;
  per_zone: boolean;
  per_segment: boolean;
  per_led: boolean;
  profiles: boolean;
  readable_state: boolean;
  max_leds: number;
  min_brightness: number;
  max_brightness: number;
  min_speed: number | null;
  max_speed: number | null;
}

export interface DeviceZone {
  index: number;
  name: string;
  type: number;
  led_count: number;
  leds_min: number;
  leds_max: number;
  start_index?: number;
  resizable_effects_only?: boolean;
  segments?: Array<Record<string, unknown>>;
}

export interface DeviceMode {
  index: number;
  name: string;
  flags: number;
  speed_min: number | null;
  speed_max: number | null;
  brightness: boolean;
  colors_min: number;
  colors_max: number;
}

export interface Device {
  id: string;
  connector_id: string;
  external_id: string;
  fingerprint: string;
  source: string;
  device_type: string;
  owner: string;
  name: string;
  alias: string | null;
  vendor: string | null;
  model: string | null;
  serial: string | null;
  location: string | null;
  ip_address: string | null;
  firmware_version: string | null;
  controller_index: number | null;
  capabilities: Capabilities;
  state: DeviceState;
  zones: DeviceZone[];
  modes: DeviceMode[];
  metadata: Record<string, unknown>;
  led_count: number;
  online: boolean;
  hidden: boolean;
  favorite: boolean;
  exclude_global: boolean;
  read_only: boolean;
  blocked: boolean;
  experimental: boolean;
  room_id: string | null;
  room_name?: string | null;
  tags: string[];
  error_status: string | null;
  last_detected_at: string | null;
  last_command_at: string | null;
}

export interface DeviceGroup {
  id: string;
  kind: "device-family";
  device_type: string;
  connector_id: string;
  name: string;
  vendor: string | null;
  model: string | null;
  online: boolean;
  online_count: number;
  module_count: number;
  led_count: number;
  capabilities: Capabilities;
  state: DeviceState;
  modes: DeviceMode[];
  mixed: boolean;
  devices: Device[];
}

export interface ComponentHealth {
  status: HealthStatus;
  message: string;
  connected?: boolean;
  details?: Record<string, unknown>;
}

export interface SystemStatus {
  name: string;
  version: string;
  openrgb_version: string;
  sdk_protocol: number;
  environment: string;
  mock_mode: boolean;
  health: {
    status: HealthStatus;
    components: Record<string, ComponentHealth>;
    checked_at: string;
  };
  devices: { total: number; online: number; offline: number };
  active_scene: Scene | null;
  recent_commands: Command[];
  warnings: Activity[];
  emergency_stop: boolean;
}

export interface Room {
  id: string;
  name: string;
  description: string | null;
  sort_order: number;
  device_count: number;
}

export interface Group {
  id: string;
  name: string;
  description: string | null;
  dynamic_query: { tags?: string[]; match?: "all" | "any" } | null;
  sort_order: number;
  device_count: number;
  devices?: Device[];
}

export interface SceneItem {
  id: string;
  target_type: "device" | "group";
  target_id: string;
  state: DeviceState;
  required: boolean;
  sort_order: number;
}

export interface Scene {
  id: string;
  name: string;
  description: string | null;
  favorite: boolean;
  version: number;
  item_count?: number;
  items?: SceneItem[];
  last_applied_at: string | null;
}

export interface Automation {
  id: string;
  name: string;
  description: string | null;
  enabled: boolean;
  trigger: Record<string, unknown>;
  actions: Array<Record<string, unknown>>;
  timezone: string;
  cooldown_seconds: number;
  conflict_key: string | null;
  last_run_at: string | null;
  next_run_at: string | null;
  last_error: string | null;
}

export interface AutomationRun {
  id: string;
  automation_id: string;
  status: string;
  trigger: Record<string, unknown>;
  result: unknown;
  error: string | null;
  started_at: string;
  finished_at: string | null;
}

export interface SceneApplyResult {
  scene_id: string;
  status: "succeeded" | "failed";
  applied: Array<{ device_id: string; status: string }>;
  failed: Array<{ device_id: string; error: string }>;
  skipped: Array<{ device_id: string; reason: string }>;
  rolled_back: Array<{ device_id: string; status: string }>;
}

export interface Command {
  id: string;
  target_id: string;
  status: string;
  action: string;
  created_at: string;
  finished_at: string | null;
}

export interface Activity {
  id: string;
  category: string;
  severity: string;
  title: string;
  message: string;
  created_at: string;
}

export interface SetupState {
  completed: boolean;
  current_step: string;
  report: Record<string, unknown>;
}
