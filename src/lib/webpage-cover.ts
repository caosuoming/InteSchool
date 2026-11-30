import sanitizeHtml from "sanitize-html";

const STATIC_TAGS = [...sanitizeHtml.defaults.allowedTags, "style", "img", "main", "section", "article", "header", "footer", "figure", "figcaption", "canvas"];
const MAX_SNAPSHOT_LENGTH = 5 * 1024 * 1024;
const POLICY = "default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:; base-uri 'none'; form-action 'none'";

function documentForCover(markup: string, runScripts: boolean, captureScript = ""): string {
  const body = sanitizeHtml(markup, {
    allowedTags: runScripts ? [...STATIC_TAGS, "script"] : STATIC_TAGS,
    allowedAttributes: { "*": ["id", "class", "style", "title", "dir", "lang"], img: ["src", "alt", "width", "height"], canvas: ["width", "height"], td: ["colspan", "rowspan"], th: ["colspan", "rowspan"], script: ["type"] },
    allowedSchemes: ["data"],
    allowProtocolRelative: false,
    allowVulnerableTags: true, // scripts run only in an opaque-origin sandbox, CSS is network-isolated.
    nonTextTags: runScripts ? ["textarea", "option", "noscript", "iframe", "object"] : ["script", "textarea", "option", "noscript", "iframe", "object"],
  });
  const policy = POLICY + (runScripts ? "; script-src 'unsafe-inline'" : "");
  return '<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="' + policy + '"><meta name="viewport" content="width=device-width, initial-scale=1"></head><body>' + body + captureScript + '</body></html>';
}

/** Snapshot markup never runs scripts and cannot request external resources. */
export function buildWebpageCoverDocument(markup: string): string {
  return documentForCover(markup.slice(0, MAX_SNAPSHOT_LENGTH), false);
}

export function hasWebpageScripts(markup: string): boolean {
  return /<script(?:\s|>)/i.test(markup);
}

/** Run inline initialization in an opaque-origin iframe, then send inert markup.
 * Canvas contents are serialized as images. The parent sanitizes again before rendering.
 */
export function buildDynamicWebpageCoverDocument(markup: string): string {
  return documentForCover(markup.slice(0, MAX_SNAPSHOT_LENGTH), true, `<script>
    window.addEventListener("load", function () {
      setTimeout(function () {
        try {
          var clone = document.body.cloneNode(true);
          var canvases = document.body.querySelectorAll("canvas");
          clone.querySelectorAll("canvas").forEach(function (node, index) {
            try {
              var image = document.createElement("img");
              image.src = canvases[index].toDataURL("image/png");
              image.style.cssText = node.style.cssText;
              image.width = node.width;
              image.height = node.height;
              image.className = node.className;
              image.id = node.id;
              node.replaceWith(image);
            } catch (_) {}
          });
          clone.querySelectorAll("script").forEach(function (node) { node.remove(); });
          var styles = Array.from(document.head.querySelectorAll("style")).map(function (node) { return node.outerHTML; }).join("");
          parent.postMessage({ kind: "inteschool-webpage-cover", markup: styles + clone.innerHTML }, "*");
        } catch (_) {}
      }, 450);
    }, { once: true });
  </script>`);
}

export function readWebpageCoverSnapshot(data: unknown): string | undefined {
  if (!data || typeof data !== "object") return undefined;
  const record = data as Record<string, unknown>;
  if (record.kind !== "inteschool-webpage-cover" || typeof record.markup !== "string" || record.markup.length > MAX_SNAPSHOT_LENGTH) return undefined;
  return record.markup;
}
