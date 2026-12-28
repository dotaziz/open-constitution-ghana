<img src="site/src/assets/icon.svg" alt="" width="72" height="72">

# Open Constitution Ghana

A plain website for reading Ghana's 1992 Constitution: every article, what changed in 1996, bills to amend it, the 2026
review proposals beside the Government's position, and points found in the wording.

> **Disclaimer:** Independent computational law and formal verification research project, not legal advice.

The text is unofficial: no copy proven to be the official Gazette print was found. No lawyer has reviewed the findings.

The checking itself (Lean 4 proofs, tools, sources and review logs) is in
[lean-ghana-constitution](https://github.com/dotaziz/lean-ghana-constitution).

## Layout

| Folder | What it is |
|---|---|
| `site/` | Pages: [Eleventy](https://www.11ty.dev/) with Nunjucks templates, plain CSS and JavaScript |
| `data/` | A copy of the checked data the pages are built from. Do not edit it here; [data/README.md](data/README.md) says how to update it |
| `worker/` | Optional: a Cloudflare Worker for public suggestions and review ([worker/README.md](worker/README.md)). The published site does not use it |

## Run it

Needs [Bun](https://bun.sh) and Node 24 or later.

```sh
cd site
bun install
bun run dev      # http://localhost:8080
bun run build    # writes site/_site
node --test      # build first: one test checks every link
```

`READ_ONLY=1` leaves out the suggestion pages, `BASE_PATH=/folder` serves the site from a subfolder, and `REPORT_URL` sets
where "Report a mistake" goes. The workflow in `.github/workflows/site.yml` uses all three to publish to GitHub Pages.
The site's name is set in `site/src/_data/site.json`.

## Found a mistake?

Open an issue with the article number, what is wrong and a source. Corrections to the text are made in
`lean-ghana-constitution`, then copied here.

## Licence and credits

- **Code:** [MIT](LICENSE).
- **Text of the Constitution:** it began as the
  [Constitute Project](https://www.constituteproject.org/constitution/Ghana_1996) transcription, corrected against other
  copies. Constitute offers its content under [CC BY-NC 3.0](https://creativecommons.org/licenses/by-nc/3.0/), so reuse of
  this text must give credit and be non-commercial. The MIT licence does not cover it.
- **Fonts:** Andika and Gentium, by SIL, under the SIL Open Font License.
