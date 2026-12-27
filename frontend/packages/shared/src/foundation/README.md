# Design module (copied source)

From https://github.com/platform-upstream/app-foundation, commit cf310d9 (v1.53.0), registry module `design`
and the modules it needs. Do not edit these files; FamilyAdmin's own look lives in `../design/`.

Only change: the `.js` ending is removed from relative imports, because Turbopack does not resolve
`./Design.js` to `Design.tsx`:

    sed -i '' -E "s#(from '|import\(')(\./[A-Za-z-]+)\.js'#\1\2'#g" *.ts *.tsx

The project is open source, but its repository had no licence file on 2026-12-27; `icons.LICENSE.txt` covers the icons.