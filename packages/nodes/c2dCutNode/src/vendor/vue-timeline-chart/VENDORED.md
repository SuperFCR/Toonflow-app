vue-timeline-chart 5.3.4 (MIT, see LICENSE), copied unchanged from the npm tarball's `dist/`.

- Source: https://github.com/laurens94/vue-timeline-chart , npm `vue-timeline-chart@5.3.4`
- Tarball sha1 3ff2870bb5a400a3d57984127c254b926b7882cc
- vue-timeline-chart.js sha256 e163fd374b5b7867023ae27ed7a22ef01dda202ce5b160e9497a9bea48e271a2
- style.css sha256 4db1e079fb83df7e4782be8aae3c2548d7ca09472782a4decc5f6a257bd8f730

Copied rather than installed because the node packages share one node_modules with the runtime checkout;
the copy also pins the version. Only `vue` is imported, which the node host provides.
`vue-timeline-chart.d.ts` is ours: it points the typings at `types/`.
To upgrade, replace the files from the new tarball and update the hashes above.
