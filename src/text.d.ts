// Text files (the skill) are bundled as strings; see the loader in esbuild.config.mjs.
declare module "*.txt" {
	const text: string;
	export default text;
}
