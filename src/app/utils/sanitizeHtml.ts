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
