// Lets the fixture scripts import `src/lib/*.ts` with plain Node (type stripping): maps the `@/*`
// alias to `src/*` and adds the `.ts` extension. Usage: node --import ./circuits/alias-hooks.mjs <script>
import { existsSync } from "node:fs";
import { registerHooks } from "node:module";

const SRC = new URL("../src/", import.meta.url);

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith("@/")) {
      const url = new URL(specifier.slice(2), SRC);
      const ts = new URL(`${url.href}.ts`);
      return nextResolve(existsSync(ts) ? ts.href : url.href, context);
    }
    return nextResolve(specifier, context);
  },
});
