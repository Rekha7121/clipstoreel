import {
  LayoutDashboard,
  PlusCircle,
  Video,
  CalendarDays,
  CheckCircle,
  Share2,
  Settings,
  Clapperboard,
  LogOut
} from "lucide-react";

interface Props {
  activePage: string;
  setActivePage: (page: string) => void;
  userEmail?: string;
  onLogout?: () => void;
}

const menu = [
  { name: "Social Accounts", icon: Share2 },
  { name: "Create Post", icon: PlusCircle },
  { name: "Dashboard", icon: LayoutDashboard },
  { name: "All Videos", icon: Video },
  { name: "Content Calendar", icon: CalendarDays },
  { name: "Scheduled Posts", icon: CalendarDays },
  { name: "Published Posts", icon: CheckCircle },
  { name: "Settings", icon: Settings }
];

export default function Sidebar({
  activePage,
  setActivePage,
  userEmail,
  onLogout
}: Props) {
  const initials = userEmail ? userEmail.slice(0, 2).toUpperCase() : "CS";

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
        {menu.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.name}
              className={`nav-item ${activePage === item.name ? "active" : ""}`}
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
          <div className="avatar">{initials}</div>
          <div style={{ overflow: "hidden" }}>
            <strong style={{ display: "block", fontSize: "12px", textOverflow: "ellipsis", overflow: "hidden" }}>
              {userEmail || "Account"}
            </strong>
            <span>Logged In</span>
          </div>
        </div>

        {onLogout && (
          <button
            className="secondary-button"
            onClick={onLogout}
            style={{ width: "100%", marginTop: "12px" }}
          >
            <LogOut size={15} />
            Log Out
          </button>
        )}
      </div>
    </aside>
  );
}