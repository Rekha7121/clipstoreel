import { Youtube, Instagram } from "lucide-react";
import type { Platform } from "../types/content";

interface Props {
  selected: Platform[];
  onChange: (platforms: Platform[]) => void;
}

const AVAILABLE_PLATFORMS: { id: Platform; label: string; icon: typeof Youtube; color: string }[] = [
  { id: "YouTube", label: "YouTube", icon: Youtube, color: "#ff0000" },
  { id: "Instagram", label: "Instagram", icon: Instagram, color: "#d62976" }
];

export default function PlatformSelector({ selected, onChange }: Props) {
  function togglePlatform(platform: Platform) {
    if (selected.includes(platform)) {
      onChange(selected.filter((item) => item !== platform));
    } else {
      onChange([...selected, platform]);
    }
  }

  return (
    <div style={{ display: "flex", gap: "12px", flexWrap: "wrap" }}>
      {AVAILABLE_PLATFORMS.map((item) => {
        const Icon = item.icon;
        const isSelected = selected.includes(item.id);

        return (
          <button
            key={item.id}
            type="button"
            className={isSelected ? "primary-button" : "secondary-button"}
            onClick={() => togglePlatform(item.id)}
          >
            <Icon size={18} color={isSelected ? "#ffffff" : item.color} />
            {item.label}
          </button>
        );
      })}
    </div>
  );
}