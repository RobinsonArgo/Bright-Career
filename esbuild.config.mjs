import esbuild from "esbuild";
import builtins from "builtin-modules";
const prod = process.argv[2] === "production";
const ctx = await esbuild.context({
	entryPoints: ["src/main.ts"],
	bundle: true,
	external: ["obsidian", "electron", "@codemirror/*", "@lezer/*", ...builtins],
	format: "cjs",
	target: "es2021",
	logLevel: "info",
	sourcemap: prod ? false : "inline",
	minify: prod,
	treeShaking: true,
	outfile: "main.js",
	loader: { ".txt": "text" },
});
// The background search: the same finder, as a plain Node script.
const cli = { entryPoints: ["src/cli.ts"], bundle: true, platform: "node", format: "esm", target: "node18", outfile: "career-run.mjs", logLevel: "info" };
if (prod) { await ctx.rebuild(); await esbuild.build(cli); process.exit(0); } else { await esbuild.build(cli); await ctx.watch(); }
