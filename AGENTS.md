# AGENTS.md

Read `AgentImplementation.md` before modifying ScionJS core modules, CLI tools, or demo apps.

## Hard Rules

- **Zero HTML sinks:** Never introduce `innerHTML`, `outerHTML`, `insertAdjacentHTML`, `document.write`, or JSX anywhere in `src/`, `demo/`, or `examples/`.
- **Zero inline styles:** Never write `element.style.*` or `style="..."` in `src/`, `demo/`, or `examples/`. Styling belongs exclusively in `.sf.css` / CSS files driven by semantic attributes (`aria-*`, `data-state`, `data-theme`, `hidden`, `token.data-sf.*`).
- **Keep core readable in one sitting:** Keep `src/*.js` zero-dependency native ESM with paired strict declarations in `src/types.d.ts`.
- **Verify every change:** Run `npm test`, `npm run typecheck`, `npm run lint`, `npm run check:scion`, and `npm run check:starfall`.
