import sanitize from "sanitize-html";

/**
 * Rich-text fields (written with the vendor's Quill editor) are rendered as HTML on the
 * storefront, so strip scripts, event handlers and dangerous URLs before saving them.
 */
export const sanitizeRichText = (html: string) =>
  sanitize(html, {
    allowedTags: [
      ...sanitize.defaults.allowedTags,
      "img",
      "h1",
      "h2",
      "span",
      "u",
      "s",
    ],
    allowedAttributes: {
      a: ["href", "name", "target", "rel"],
      img: ["src", "alt", "width", "height"],
      "*": ["class"],
    },
    allowedSchemes: ["http", "https", "mailto"],
    transformTags: {
      a: sanitize.simpleTransform("a", { rel: "noopener noreferrer" }),
    },
  });

const ENTITIES: Record<string, string> = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&nbsp;": " " };

/** The text of an HTML fragment on one line, without tags, cut to `maxLength` characters. */
export const toPlainText = (html: string, maxLength: number) => {
  // A space before each tag keeps the words of neighbouring paragraphs apart.
  const text = sanitize(html.replace(/</g, " <"), { allowedTags: [], allowedAttributes: {} })
    .replace(/&(?:amp|lt|gt|quot|nbsp);/g, (entity) => ENTITIES[entity])
    .replace(/\s+/g, " ")
    .trim();
  return text.length > maxLength ? `${text.slice(0, maxLength - 1).trimEnd()}…` : text;
};
