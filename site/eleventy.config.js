import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

export default function (config) {
  config.addPassthroughCopy({ "src/assets": "assets", "src/_headers": "_headers" });
  for (const family of ["andika", "gentium-book-plus"]) {
    for (const subset of ["latin", "latin-ext"]) {
      for (const weight of ["400", "700"]) {
        const file = `${family}-${subset}-${weight}-normal.woff2`;
        config.addPassthroughCopy({
          [`node_modules/@fontsource/${family}/files/${file}`]: `assets/fonts/${file}`,
        });
      }
    }
  }
  // These pages need the Worker, so a read-only build leaves them out.
  if (process.env.READ_ONLY === "1") {
    for (const page of ["suggest", "suggestions", "review"]) config.ignores.add(`src/${page}.njk`);
  }
  // Hosts may cache assets for hours, so their address changes whenever their content does.
  const version = (name) =>
    createHash("sha256")
      .update(readFileSync(new URL(`src/assets/${name}`, import.meta.url)))
      .digest("hex")
      .slice(0, 8);
  config.addTransform("asset-version", (content, path) =>
    path?.endsWith(".html")
      ? content.replaceAll(
          /"\/assets\/([\w-]+\.(?:css|js|svg))"/g,
          (_, name) => `"/assets/${name}?v=${version(name)}"`,
        )
      : content,
  );
  // A project page on GitHub is served from a subfolder, so root links need its name in front.
  const base = (process.env.BASE_PATH ?? "").replace(/\/$/, "");
  if (base) {
    config.addTransform("base-path", (content, path) =>
      path?.endsWith(".html")
        ? content.replaceAll(/( (?:href|src|action)=")\/(?!\/)/g, `$1${base}/`)
        : content,
    );
  }
  config.addWatchTarget("../data/");
  config.addFilter("date", (iso) => {
    const [year, month, day] = iso.split("-").map(Number);
    const options = { year: "numeric", timeZone: "UTC" };
    if (month) options.month = "long";
    if (day) options.day = "numeric";
    return new Intl.DateTimeFormat("en-GB", options).format(
      Date.UTC(year, (month || 1) - 1, day || 1),
    );
  });

  return {
    dir: { input: "src", output: "_site" },
    htmlTemplateEngine: "njk",
    markdownTemplateEngine: "njk",
  };
}
