
import {
  LayoutDashboard,
  PlusCircle,
  Video,
  CalendarDays,
  CheckCircle,
  Share2,
  Settings,
  Clapperboard
} from "lucide-react";

interface Props {
  activePage: string;
  setActivePage: (page: string) => void;
}

const menu = [
  { name: "Dashboard", icon: LayoutDashboard },
  { name: "Create Post", icon: PlusCircle },
  { name: "All Videos", icon: Video },
  { name: "Content Calendar", icon: CalendarDays },
  { name: "Scheduled Posts", icon: CalendarDays },
  { name: "Published Posts", icon: CheckCircle },
  { name: "Social Accounts", icon: Share2 },
  { name: "Settings", icon: Settings }
];

export default function Sidebar({
  activePage,
  setActivePage
}: Props) {
  return (
    <aside className="sidebar">
      <div className="brand">
        <div className="brand-icon">
          <Clapperboard size={24} />
        </div>
        <div>
          <h2>ClipStoreel</h2>
          <span>Social Media Publisher</span>
        </div>
      </div>

      <p className="menu-label">WORKSPACE</p>

      <nav>
        {menu.map(item => {
          const Icon = item.icon;

          return (
            <button
              key={item.name}
              className={`nav-item ${
                activePage === item.name ? "active" : ""
              }`}
              onClick={() => setActivePage(item.name)}
            >
              <Icon size={19} />
              <span>{item.name}</span>
            </button>
          );
        })}
      </nav>

      <div className="sidebar-bottom">
        <div className="profile">
          <div className="avatar">CS</div>
          <div>
            <strong>Content Manager</strong>
            <span>Workspace</span>
          </div>
        </div>
      </div>
    </aside>
  );
}
