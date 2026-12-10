import { useState } from "react";
import { useNavigate } from "react-router-dom";

export default function SearchBox() {
  const navigate = useNavigate();
  const [text, setText] = useState("");

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    const query = text.trim();
    if (query.length < 2) {
      return;
    }
    navigate("/search?q=" + encodeURIComponent(query));
  }

  return (
    <form className="search-box" onSubmit={handleSubmit} role="search">
      <input
        type="search"
        placeholder="Search: try “something for the beach”"
        value={text}
        maxLength={100}
        onChange={function (e) { setText(e.target.value); }}
        aria-label="Search products"
      />
      <button type="submit" aria-label="Search">🔍</button>
    </form>
  );
}