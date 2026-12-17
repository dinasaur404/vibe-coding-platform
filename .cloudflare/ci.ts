// @ts-nocheck
/* eslint-disable */
import { WorkflowEntrypoint } from "cloudflare:workers";

export class CI extends WorkflowEntrypoint {
	async run(event: any, step: any) {
		const { checkout } = event.payload;

		const installStart = Date.now();
		const install = await step.runner(
			"install",
			{ timeout: "8 minutes", retries: { limit: 1, delay: "5 seconds" } },
			{
				command: "cd repo && corepack enable && pnpm install --frozen-lockfile",
				env: {"CI_REPO":"dinasaur404/vibe-coding-platform","COREPACK_ENABLE_DOWNLOAD_PROMPT":"0","npm_config_dangerously_allow_all_builds":"true","pnpm_config_dangerously_allow_all_builds":"true"},
				inputs: [checkout],
				outputs: { modules: "repo/node_modules" },
				instanceSize: "standard-3",
				cache: "auto",
			},
		);
		const installMs = Date.now() - installStart;

		const runStep = async (name: string, command: string) => {
			const t0 = Date.now();
			const res = await step.runner(
				name,
				{ timeout: "8 minutes" },
				{
					command,
					env: {"COREPACK_ENABLE_DOWNLOAD_PROMPT":"0","NEXT_TELEMETRY_DISABLED":"1"},
					inputs: [checkout, install.outputs.modules],
					instanceSize: "standard-3",
					allowFailure: true,
				},
			);
			return {
				name,
				passed: res.exitCode === 0,
				exitCode: res.exitCode,
				cached: res.cached === true,
				durationMs: Date.now() - t0,
				logs: res.logs?.data ?? "",
			};
		};

		const checks = [
			{ name: "typecheck", command: "cd repo && corepack enable && pnpm exec tsc --noEmit" },
			{ name: "build", command: "cd repo && corepack enable && pnpm run build" },
		];

		const checkResults = await Promise.all(
			checks.map((c) => runStep(c.name, c.command)),
		);

		const steps = [
			{
				name: "install",
				passed: install.exitCode === 0,
				exitCode: install.exitCode,
				cached: install.cached === true,
				durationMs: installMs,
				logs: install.logs?.data ?? "",
			},
			...checkResults,
		];

		const failed = steps.filter((s) => !s.passed);
		return {
			passed: failed.length === 0,
			steps,
			logs: failed.map((s) => `=== ${s.name} ===\n${s.logs}`).join("\n\n"),
		};
	}
}
