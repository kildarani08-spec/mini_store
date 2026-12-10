const MAX_CHARS = 800;

// Markdown → [{ title, content }]: one chunk per "## " section,
// long sections split by paragraph so no chunk is bigger than MAX_CHARS
export function chunkMarkdown(markdown: string) {
  const lines = markdown.split("\n");
  const sections: any[] = [];
  let pageTitle = "";
  let current: any = null;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.startsWith("# ")) {
      pageTitle = line.substring(2).trim();
    } else if (line.startsWith("## ")) {
      if (current !== null) {
        sections.push(current);
      }
      current = { title: pageTitle + " › " + line.substring(3).trim(), text: "" };
    } else if (current !== null) {
      current.text = current.text + line + "\n";
    }
  }
  if (current !== null) {
    sections.push(current);
  }

  const chunks: any[] = [];
  for (let s = 0; s < sections.length; s++) {
    const paragraphs = sections[s].text.split(/\n\s*\n/);
    let buffer = "";
    for (let p = 0; p < paragraphs.length; p++) {
      const paragraph = paragraphs[p].trim();
      if (paragraph === "") {
        continue;
      }
      if (buffer !== "" && buffer.length + paragraph.length > MAX_CHARS) {
        chunks.push({ title: sections[s].title, content: buffer });
        buffer = "";
      }
      if (buffer === "") {
        buffer = paragraph;
      } else {
        buffer = buffer + "\n\n" + paragraph;
      }
    }
    if (buffer !== "") {
      chunks.push({ title: sections[s].title, content: buffer });
    }
  }
  return chunks;
}