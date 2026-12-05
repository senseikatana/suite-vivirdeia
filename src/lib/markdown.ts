import MarkdownIt from "markdown-it";

const md = new MarkdownIt({ html: false, linkify: true, breaks: false });

/** Renderiza Markdown a HTML seguro (HTML crudo desactivado). */
export function renderMarkdown(markdown: string): string {
  return md.render(markdown);
}
