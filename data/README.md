# Copied data

These files are made and checked in [lean-ghana-constitution](https://github.com/dotaziz/lean-ghana-constitution).
To update them, clone that repository beside this one, then run this from the top folder and build the site:

```sh
(cd data && find . -name '*.json') | while read -r file; do cp "../lean-ghana-constitution/data/$file" "data/$file"; done
```

The site's tests fail if a finding has no plain-language summary in `site/src/_data/findingSummaries.json`.
