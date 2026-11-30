import sanitizeHtml from "sanitize-html";

/** Static snapshot in a script-disabled, network-isolated document. */
export function buildWebpageCoverDocument(markup: string): string {
  const body = sanitizeHtml(markup, {
    allowedTags: [...sanitizeHtml.defaults.allowedTags, "style", "img", "main", "section", "article", "header", "footer", "figure", "figcaption"],
    allowedAttributes: { "*": ["id", "class", "style", "title", "dir", "lang"], img: ["src", "alt", "width", "height"], td: ["colspan", "rowspan"], th: ["colspan", "rowspan"] },
    allowedSchemes: ["data"],
    allowProtocolRelative: false,
    allowVulnerableTags: true, // CSS is restricted by the iframe's CSP; scripts are never allowed.
    nonTextTags: ["script", "textarea", "option", "noscript", "iframe", "object"],
  });
  return '<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; img-src data:; font-src data:; base-uri \'none\'; form-action \'none\'"><meta name="viewport" content="width=device-width, initial-scale=1"></head><body>' + body + '</body></html>';
}
