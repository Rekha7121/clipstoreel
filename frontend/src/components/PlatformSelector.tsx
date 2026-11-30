
import {
  Youtube,
  Instagram,
  Facebook,
  Linkedin
} from "lucide-react";

import type { Platform } from "../types/content";

interface Props {
  selected: Platform[];
  onChange: (platforms: Platform[]) => void;
}

const platforms: {
  name: Platform;
  icon: typeof Youtube;
  color: string;
}[] = [
  { name: "YouTube", icon: Youtube, color: "#ff0000" },
  { name: "Instagram", icon: Instagram, color: "#d62976" },
  { name: "Facebook", icon: Facebook, color: "#1877f2" },
  { name: "LinkedIn", icon: Linkedin, color: "#0a66c2" }
];

export default function PlatformSelector({
  selected,
  onChange
}: Props) {
  function toggle(platform: Platform) {
    if (selected.includes(platform)) {
      onChange(selected.filter(item => item !== platform));
    } else {
      onChange([...selected, platform]);
    }
  }

  return (
    <div>
      <label className="field-label">Select Platforms *</label>

      <div className="platform-grid">
        {platforms.map(platform => {
          const Icon = platform.icon;
          const active = selected.includes(platform.name);

          return (
            <button
              type="button"
              key={platform.name}
              className={`platform-card ${active ? "selected" : ""}`}
              aria-pressed={active}
              onClick={() => toggle(platform.name)}
            >
              <div
                className="platform-icon"
                style={{ color: platform.color }}
              >
                <Icon size={22} />
              </div>

              <div className="platform-info">
                <strong>{platform.name}</strong>
                <span>
                  {active ? "Selected" : "Select platform"}
                </span>
              </div>

              {active && <span className="platform-check">✓</span>}
            </button>
          );
        })}
      </div>
    </div>
  );
}
