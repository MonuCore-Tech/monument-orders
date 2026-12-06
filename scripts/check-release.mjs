// Run before tagging a release or making the repository public:
// fails if version.json or the README still point at the placeholder "OWNER".
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = join(import.meta.dirname, "..");
const problems = [];
const v = JSON.parse(readFileSync(join(root, "version.json"), "utf8"));
if (!v.repo || v.repo.startsWith("OWNER/")) problems.push('version.json: set "repo" to the real "<github-owner>/monument-orders".');
if (readFileSync(join(root, "README.md"), "utf8").includes("github.com/OWNER/")) problems.push("README.md: the Deploy button URL still says OWNER.");
if (problems.length) {
  console.error(problems.join("\n"));
  process.exit(1);
}
console.log(`Ready to release version ${v.version} from ${v.repo}.`);
