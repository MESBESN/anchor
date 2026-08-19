// Teaches plain node the "@/..." alias that Next resolves through tsconfig.
//
// Without it a check script can only exercise a module that imports nothing,
// which quietly rules out testing anything built on top of another rule --
// and the rules worth testing are exactly the ones built on other rules.
// Duplicating the constants instead would reintroduce the drift the shared
// ladder exists to prevent.
import { register } from "node:module";
import { pathToFileURL } from "node:url";

const webRoot = new URL("../", import.meta.url);

register(
  `data:text/javascript,
   const root = ${JSON.stringify(webRoot.href)};
   export async function resolve(specifier, context, nextResolve) {
     if (specifier.startsWith("@/")) {
       const url = new URL(specifier.slice(2), root).href;
       for (const suffix of ["", ".ts", ".tsx", "/index.ts"]) {
         try { return await nextResolve(url + suffix, context); } catch {}
       }
     }
     return nextResolve(specifier, context);
   }`,
  import.meta.url,
);
