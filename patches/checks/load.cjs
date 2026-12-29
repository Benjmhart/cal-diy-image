// Bundles one cal.diy source file with esbuild, imports named in stubs (all @calcom/* it uses) replaced, and returns its exports.
// load(relPath, stubs, before): reads $REPO/relPath (the patched working tree), or with before=true the same path at
// git HEAD of $REPO (our patch chain, without the fix).
const esbuild = require("esbuild"), path = require("path"), { execFileSync } = require("child_process"), Module = require("module");
module.exports = async function load(rel, stubs, before) {
  const file = path.join(process.env.REPO, rel);
  const contents = before ? execFileSync("git", ["-C", process.env.REPO, "show", `HEAD:${rel}`], { encoding: "utf8" }) : undefined;
  const out = await esbuild.build({
    stdin: contents ? { contents, loader: "ts", resolveDir: path.dirname(file), sourcefile: file } : undefined,
    entryPoints: contents ? undefined : [file], bundle: true, platform: "node", format: "cjs", write: false, logLevel: "error",
    nodePaths: [path.join(__dirname, "node_modules")],
    plugins: [{ name: "stubs", setup(b) {
      b.onResolve({ filter: /.*/ }, (a) => stubs[a.path] !== undefined ? { path: a.path, namespace: "stub" } : undefined);
      b.onLoad({ filter: /.*/, namespace: "stub" }, (a) => ({ contents: stubs[a.path], loader: "ts", resolveDir: __dirname }));
    } }],
  });
  const mod = new Module(file); mod.paths = [path.join(__dirname, "node_modules")];
  mod._compile(out.outputFiles[0].text, file);
  return mod.exports;
};
