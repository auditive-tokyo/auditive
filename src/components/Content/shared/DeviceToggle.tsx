import React from "react";
import type { ImageDevice } from "./imageLayout";

const DEVICES: { device: ImageDevice; label: string; title: string }[] = [
  { device: "pc", label: "PC", title: "Edit the size on PC" },
  { device: "sp", label: "SP", title: "Edit the size on phones (under 640px)" },
];

interface DeviceToggleProps {
  device: ImageDevice;
  onChange: (device: ImageDevice) => void;
}

/** Preview を PC とスマホのどちらで見るかの切り替え。 */
const DeviceToggle: React.FC<DeviceToggleProps> = ({ device, onChange }) => (
  <span className="inline-flex overflow-hidden rounded text-xs text-white">
    {DEVICES.map(({ device: value, label, title }) => (
      <button
        key={value}
        type="button"
        title={title}
        aria-pressed={device === value}
        onClick={() => onChange(value)}
        className={`px-2 py-0.5 ${
          device === value ? "bg-cyan-500" : "bg-gray-700 hover:bg-gray-600"
        }`}
      >
        {label}
      </button>
    ))}
  </span>
);

export default DeviceToggle;
