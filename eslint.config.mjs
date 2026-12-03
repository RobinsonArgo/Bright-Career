import { defineConfig } from "eslint/config";
import obsidianmd from "eslint-plugin-obsidianmd";

export default defineConfig([
	{ ignores: ["main.js", "career-run.mjs", "node_modules/**", "test/**", "esbuild.config.mjs"] },
	...obsidianmd.configs.recommended,
	{
		languageOptions: {
			parserOptions: { projectService: { allowDefaultProject: ["eslint.config.*"] } },
		},
	},
	// The background search is a Node script, not plugin code: it logs to its own log file.
	{ files: ["src/cli.ts"], rules: { "obsidianmd/rule-custom-message": "off", "no-console": "off", "obsidianmd/no-nodejs-modules": "off", "obsidianmd/hardcoded-config-path": "off", "no-restricted-globals": "off" } },
]);
