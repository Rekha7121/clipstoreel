
import { Plus, Search } from "lucide-react";

interface Props {
  title: string;
  onCreate: () => void;
}

export default function Header({ title, onCreate }: Props) {
  return (
    <header className="header">
      <div>
        <h1>{title}</h1>
        <p>Manage your social media content in one place.</p>
      </div>

      <div className="header-actions">
        <div className="search-box">
          <Search size={17} />
          <input
            type="search"
            placeholder="Search content..."
            aria-label="Search content"
          />
        </div>

        <button className="primary-button" onClick={onCreate}>
          <Plus size={17} />
          Create Post
        </button>
      </div>
    </header>
  );
}
